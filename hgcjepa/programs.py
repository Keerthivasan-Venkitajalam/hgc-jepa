"""Synthetic programs, code edits ("actions") and execution tracing.

The world the model learns: small integer Python functions f(x, y). An action
is a single AST edit (change a constant, swap an operator, swap a variable,
delete a statement). The ground-truth future state is the program's execution
trace (lines visited and variable values) on fixed test inputs, recorded with
sys.settrace. This replaces the design document's "oracle LLM activations"
view with the real execution trace, which is cheaper and exact.
"""

from __future__ import annotations

import ast
import copy
import math
import random
import sys
from dataclasses import dataclass, field

PARAMS = ["x", "y"]
LOCALS = ["a", "b", "c", "d"]
LOOP_VAR = "i"
SLOTS = PARAMS + LOCALS + [LOOP_VAR]  # variable slots tracked in traces
TEST_INPUTS = [(3, 5), (-2, 7), (10, 0), (0, -4)]
MAX_STEPS = 160
MAX_BITS = 100_000  # a loop that keeps squaring a number would otherwise fill the memory within those steps
VALUE_BUCKETS = 43  # 41 log-buckets + "undefined" + "other"

BINOPS = [ast.Add, ast.Sub, ast.Mult, ast.FloorDiv, ast.Mod]
CMPOPS = [ast.Lt, ast.Gt, ast.Eq, ast.NotEq, ast.LtE, ast.GtE]
CONSTS = [0, 1, 2, 3, 5, 7, 10]


def value_bucket(v) -> int:
    """sign(v)·ceil(log2(|v|+1)) clipped to ±20 → 0..40; 41 = undefined, 42 = non-int."""
    if v is None:
        return 41
    if isinstance(v, bool) or not isinstance(v, int):
        return 42
    m = min(20, math.ceil(math.log2(abs(v) + 1))) if v else 0
    return 20 + (m if v > 0 else -m)


# ---------------------------------------------------------------- generation


class _Gen:
    def __init__(self, rng: random.Random):
        self.rng = rng
        self.defined = list(PARAMS)

    def operand(self) -> ast.expr:
        if self.rng.random() < 0.6:
            return ast.Name(self.rng.choice(self.defined), ast.Load())
        return ast.Constant(self.rng.choice(CONSTS))

    def rhs(self, op) -> ast.expr:
        # Mostly divide by a non-zero constant so errors stay the exception, not the rule.
        if op in (ast.FloorDiv, ast.Mod) and self.rng.random() < 0.75:
            return ast.Constant(self.rng.choice([2, 3, 5, 7]))
        return self.operand()

    def expr(self, depth=0) -> ast.expr:
        op = self.rng.choice(BINOPS)
        left = self.expr(depth + 1) if depth < 1 and self.rng.random() < 0.35 else self.operand()
        return ast.BinOp(left, op(), self.rhs(op))

    def cond(self) -> ast.expr:
        return ast.Compare(self.operand(), [self.rng.choice(CMPOPS)()], [self.operand()])

    def assign(self) -> ast.stmt:
        target = self.rng.choice(LOCALS)
        if target in self.defined and self.rng.random() < 0.4:
            return ast.AugAssign(ast.Name(target, ast.Store()), self.rng.choice([ast.Add, ast.Sub, ast.Mult])(), self.operand())
        node = ast.Assign([ast.Name(target, ast.Store())], self.expr())
        if target not in self.defined:
            self.defined.append(target)
        return node

    def stmt(self, depth=0) -> ast.stmt:
        r = self.rng.random()
        if depth == 0 and r < 0.2:
            before = list(self.defined)
            body = [self.stmt(1) for _ in range(self.rng.randint(1, 2))]
            self.defined = before  # names only defined in a branch are not reliably defined
            orelse = [self.stmt(1)]
            self.defined = before
            return ast.If(self.cond(), body, orelse)
        if depth == 0 and r < 0.38:
            k = self.rng.randint(2, 4)
            before = list(self.defined)
            self.defined.append(LOOP_VAR)
            body = [self.stmt(1) for _ in range(self.rng.randint(1, 2))]
            self.defined = before
            return ast.For(ast.Name(LOOP_VAR, ast.Store()), ast.Call(ast.Name("range", ast.Load()), [ast.Constant(k)], []), body, [])
        if depth == 0 and r < 0.43 and self.defined[2:]:
            # A while loop whose termination depends on the code: edits can make it run away.
            v = self.rng.choice([n for n in self.defined if n in LOCALS])
            return ast.While(
                ast.Compare(ast.Name(v, ast.Load()), [ast.Lt()], [ast.Constant(self.rng.choice([10, 20, 50]))]),
                [ast.AugAssign(ast.Name(v, ast.Store()), ast.Add(), ast.Constant(self.rng.choice([1, 2, 3])))],
                [],
            )
        return self.assign()


def generate(rng: random.Random) -> ast.FunctionDef:
    g = _Gen(rng)
    body = [g.assign()] + [g.stmt() for _ in range(rng.randint(3, 6))]
    body.append(ast.Return(g.expr()))
    fn = ast.FunctionDef("f", ast.arguments([], [ast.arg(p) for p in PARAMS], None, [], [], None, []), body, [], None, None)
    fn = ast.fix_missing_locations(ast.Module([fn], []))
    return fn.body[0]


def source(fn: ast.FunctionDef) -> str:
    return ast.unparse(ast.fix_missing_locations(ast.Module([copy.deepcopy(fn)], [])))


# ---------------------------------------------------------------- actions


@dataclass(frozen=True)
class Action:
    kind: str  # const | binop | cmpop | var | delete
    node: int  # pre-order index of the edited node
    new: int  # new constant bucket / operator index / variable slot; 0 for delete


ACTION_KINDS = ["const", "binop", "cmpop", "var", "delete"]


def tree(fn: ast.AST) -> list[tuple[ast.AST, list[int]]]:
    """Every node in pre-order with the positions of its children. Positions, not identities: CPython's
    parser puts one shared Load object under every variable read, so `id(node)` does not tell nodes apart."""
    out: list[tuple[ast.AST, list[int]]] = []

    def walk(n) -> int:
        at, kids = len(out), []
        out.append((n, kids))
        kids += [walk(c) for c in ast.iter_child_nodes(n)]
        return at

    walk(fn)
    return out


def preorder(fn: ast.AST) -> list[ast.AST]:
    return [n for n, _ in tree(fn)]


def enumerate_actions(fn: ast.FunctionDef) -> list[Action]:
    """Every single-node edit, a few alternatives each."""
    acts = []
    nodes = preorder(fn)
    for i, n in enumerate(nodes):
        if isinstance(n, ast.Constant) and isinstance(n.value, int) and not isinstance(n.value, bool):
            acts += [Action("const", i, c) for c in CONSTS if c != n.value]
        elif type(n) in BINOPS:
            acts += [Action("binop", i, j) for j, op in enumerate(BINOPS) if op is not type(n)]
        elif type(n) in CMPOPS:
            acts += [Action("cmpop", i, j) for j, op in enumerate(CMPOPS) if op is not type(n)]
        elif isinstance(n, ast.Name) and isinstance(n.ctx, ast.Load) and n.id in SLOTS:
            acts += [Action("var", i, SLOTS.index(v)) for v in PARAMS + LOCALS if v != n.id]
        elif isinstance(n, (ast.Assign, ast.AugAssign, ast.If, ast.For)) and i > 0:
            acts.append(Action("delete", i, 0))
    return acts


_SHARED = (ast.operator, ast.cmpop, ast.unaryop, ast.boolop, ast.expr_context)


def _unshare(tree: ast.AST) -> None:
    """Gives every operator its own node. CPython's parser reuses one instance per operator type
    (every `+` in a parsed tree is the same ast.Add object), so editing one would edit them all."""
    for parent in ast.walk(tree):
        for fld, val in ast.iter_fields(parent):
            if isinstance(val, _SHARED):
                setattr(parent, fld, type(val)())
            elif isinstance(val, list) and any(isinstance(v, _SHARED) for v in val):
                setattr(parent, fld, [type(v)() if isinstance(v, _SHARED) else v for v in val])


def apply(fn: ast.FunctionDef, a: Action) -> ast.FunctionDef:
    new = copy.deepcopy(fn)
    _unshare(new)
    nodes = preorder(new)
    target = nodes[a.node]
    if a.kind == "const":
        target.value = a.new
    elif a.kind in ("binop", "cmpop"):
        ops = BINOPS if a.kind == "binop" else CMPOPS
        for parent in nodes:
            for fld, val in ast.iter_fields(parent):
                if val is target:
                    setattr(parent, fld, ops[a.new]())
                elif isinstance(val, list) and any(v is target for v in val):
                    setattr(parent, fld, [ops[a.new]() if v is target else v for v in val])
    elif a.kind == "var":
        target.id = SLOTS[a.new]
    elif a.kind == "delete":
        for parent in nodes:
            for fld, val in ast.iter_fields(parent):
                if isinstance(val, list) and any(v is target for v in val):
                    rest = [v for v in val if v is not target]
                    setattr(parent, fld, rest or [ast.Pass()])
    return ast.fix_missing_locations(new)


# ---------------------------------------------------------------- tracing


class _StepLimit(Exception):
    pass


class _TooLarge(Exception):
    pass


def _check_size(values) -> None:
    if any(isinstance(v, int) and v.bit_length() > MAX_BITS for v in values):
        raise _TooLarge


@dataclass
class Trace:
    steps: list[tuple[int, tuple[int, ...]]] = field(default_factory=list)  # (line, value buckets per slot)
    outcome: str = "return"  # return | error | timeout
    result: object = None

    def signature(self) -> tuple:
        return (tuple(self.steps), self.outcome, self.result if self.outcome == "return" else None)


def run(fn: ast.FunctionDef, inputs=TEST_INPUTS) -> list[Trace]:
    """Executes f on each test input and records its line-level trace."""
    # Compile from source so every statement has its own line number.
    code = compile(source(fn), "<prog>", "exec")
    ns: dict = {}
    exec(code, {"range": range}, ns)
    f = ns["f"]
    first = f.__code__.co_firstlineno
    traces = []
    for args in inputs:
        tr = Trace()

        def tracer(frame, event, arg, tr=tr):  # bind this input's trace explicitly
            if frame.f_code is not f.__code__:
                return None
            if event == "line":
                if len(tr.steps) >= MAX_STEPS:
                    raise _StepLimit()
                loc = frame.f_locals
                _check_size(loc.values())
                tr.steps.append((frame.f_lineno - first, tuple(value_bucket(loc.get(s)) for s in SLOTS)))
            return tracer

        old = sys.gettrace()
        sys.settrace(tracer)
        try:
            tr.result = f(*args)
            _check_size([tr.result])
        except _StepLimit:
            tr.outcome = "timeout"
        except _TooLarge:
            tr.outcome = "error"
            tr.result = "a number too large to show"  # as in the browser port
        except Exception as e:  # ZeroDivisionError, UnboundLocalError, …
            tr.outcome = "error"
            tr.result = type(e).__name__
        finally:
            sys.settrace(old)
        traces.append(tr)
    return traces


def outputs(traces: list[Trace]) -> tuple:
    """Observable behaviour: what a test suite would check."""
    return tuple((t.outcome, t.result) for t in traces)
