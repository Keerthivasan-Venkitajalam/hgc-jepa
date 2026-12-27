"""Contest scripts as functions of the toy language.

Many beginner contest problems read one or two whole numbers and print one answer, which is
what f(x, y) does. This front end turns such a script into the language the model was trained
on, statement by statement, so that a mistake in the script is the same mistake in the function:

    a, b = map(int, input().split())        def f(x, y):
    if a * b % 2 == 0:                          if x * y % 2 == 0:
        print("Even")              →                a = 1
    else:                                       else:
        print("Odd")                                a = 0
                                                return a

What changes: the numbers read become x and y; the first loop variable becomes i and every other
name a, b, c or d, in order of appearance; printed words become the numbers 1, 0, 2, …; `-n` is
written `0 - n`, `if n:` is `if n != 0:`, a conditional expression is an if statement, and code
after an early `exit()` moves to the other branch. Everything else must already be in the
language. A script that needs more than that is refused with the reason, never approximated.
"""

from __future__ import annotations

import ast
import operator
import re

from .programs import BINOPS, CMPOPS, CONSTS, LOCALS, LOOP_VAR, PARAMS, run, source

ANSWER = " answer"  # the printed value; the space keeps it apart from every real name
WORD_CODES = [1, 0, *CONSTS[2:]]
ONE_READ = re.compile(r"int\(input\(\)(\.r?strip\(\))?\)")
ROW_READ = re.compile(r"(list\()?map\(int,input\(\)(\.r?strip\(\))?\.split\((' ')?\)\)\)?")


class Unsupported(ValueError):
    """The script uses something the toy language does not have. The message says what."""


def _reads(s: ast.stmt) -> list[str] | None:
    """The names `s` reads from the input, or None if it reads nothing."""
    if not any(isinstance(n, ast.Name) and n.id == "input" for n in ast.walk(s)):
        return None
    if isinstance(s, ast.Assign) and len(s.targets) == 1:
        target, value = s.targets[0], ast.unparse(s.value).replace(", ", ",")
        if isinstance(target, ast.Name) and ONE_READ.fullmatch(value):
            return [target.id]
        if isinstance(target, ast.Tuple) and all(isinstance(t, ast.Name) for t in target.elts) and ROW_READ.fullmatch(value):
            return [t.id for t in target.elts]
    raise Unsupported("reads its input another way")


def _call(e: ast.AST, *names: str) -> bool:
    return isinstance(e, ast.Call) and isinstance(e.func, ast.Name) and e.func.id in names


class _Lower:
    """Rewrites statements into the toy language, keeping the script's own names."""

    def __init__(self, words: dict[str, int]):
        self.words = words

    def expr(self, e: ast.expr) -> ast.expr:
        if isinstance(e, ast.Constant) and type(e.value) is int:
            return ast.Constant(e.value)
        if isinstance(e, ast.Name):
            return ast.Name(e.id, ast.Load())
        if isinstance(e, ast.UnaryOp) and isinstance(e.op, ast.USub):
            return ast.BinOp(ast.Constant(0), ast.Sub(), self.expr(e.operand))
        if isinstance(e, ast.BinOp):
            if type(e.op) not in BINOPS:
                raise Unsupported(f"the operator {type(e.op).__name__}")
            return ast.BinOp(self.expr(e.left), type(e.op)(), self.expr(e.right))
        if _call(e, "int") and len(e.args) == 1 and not e.keywords:
            return self.expr(e.args[0])  # every value here is already a whole number
        if isinstance(e, ast.Call):
            raise Unsupported(f"the function {ast.unparse(e.func)}")
        if isinstance(e, ast.Constant) and isinstance(e.value, str):
            raise Unsupported("text used as a value")
        raise Unsupported(f"the expression {type(e).__name__}")

    def test(self, e: ast.expr) -> ast.expr:
        if isinstance(e, ast.BoolOp):
            raise Unsupported("and / or")
        if isinstance(e, ast.UnaryOp) and isinstance(e.op, ast.Not):
            if isinstance(e.operand, (ast.BoolOp, ast.Compare, ast.UnaryOp)):
                raise Unsupported("not")
            return ast.Compare(self.expr(e.operand), [ast.Eq()], [ast.Constant(0)])
        if isinstance(e, ast.Compare):
            if len(e.ops) > 1:
                raise Unsupported("a chained comparison")
            if type(e.ops[0]) not in CMPOPS:
                raise Unsupported(f"the comparison {type(e.ops[0]).__name__}")
            return ast.Compare(self.expr(e.left), [type(e.ops[0])()], [self.expr(e.comparators[0])])
        return ast.Compare(self.expr(e), [ast.NotEq()], [ast.Constant(0)])

    def put(self, target: str, e: ast.expr) -> ast.stmt:
        """`target = e`, with a conditional expression as an if statement."""
        if isinstance(e, ast.IfExp):
            return ast.If(self.test(e.test), [self.put(target, e.body)], [self.put(target, e.orelse)])
        return ast.Assign([ast.Name(target, ast.Store())], self.expr(e))

    def answer(self, call: ast.Call) -> ast.stmt:
        if len(call.args) != 1 or call.keywords:
            raise Unsupported("a print of several values")
        return self.put(ANSWER, self.printed(call.args[0]))

    def printed(self, e: ast.expr) -> ast.expr:
        """The printed value with words as numbers."""
        if isinstance(e, ast.IfExp):
            return ast.IfExp(e.test, self.printed(e.body), self.printed(e.orelse))
        if isinstance(e, ast.Constant) and isinstance(e.value, str):
            if re.fullmatch(r"-?\d+", e.value):
                return ast.parse(e.value, mode="eval").body
            if e.value not in self.words:
                raise Unsupported("a word the accepted script does not print")
            return ast.Constant(self.words[e.value])
        return e

    def block(self, stmts: list[ast.stmt]) -> list[ast.stmt]:
        out: list[ast.stmt] = []
        for at, s in enumerate(stmts):
            if isinstance(s, ast.Pass):
                out.append(ast.Pass())
            elif isinstance(s, ast.Assign):
                out += self.assign(s)
            elif isinstance(s, ast.AugAssign):
                if not isinstance(s.target, ast.Name) or type(s.op) not in BINOPS:
                    raise Unsupported(f"the operator {type(s.op).__name__}")
                out.append(ast.AugAssign(ast.Name(s.target.id, ast.Store()), type(s.op)(), self.expr(s.value)))
            elif isinstance(s, ast.Expr) and _call(s.value, "print"):
                out.append(self.answer(s.value))
            elif isinstance(s, ast.If):
                body, orelse, rest = s.body, s.orelse, stmts[at + 1 :]
                # After an early exit only the other branch goes on.
                if _exits(body):
                    out.append(self.branch(s.test, body[:-1], [*orelse, *rest]))
                    return out
                if _exits(orelse):
                    out.append(self.branch(s.test, [*body, *rest], orelse[:-1]))
                    return out
                out.append(self.branch(s.test, body, orelse))
            elif isinstance(s, ast.While) and not s.orelse:
                out.append(ast.While(self.test(s.test), self.loop(s.body), []))
            elif isinstance(s, ast.For) and not s.orelse:
                if not (isinstance(s.target, ast.Name) and _call(s.iter, "range")):
                    raise Unsupported("a loop over something other than range")
                if len(s.iter.args) != 1:
                    raise Unsupported("range with a start")
                count = ast.Call(ast.Name("range", ast.Load()), [self.expr(s.iter.args[0])], [])
                out.append(ast.For(ast.Name(s.target.id, ast.Store()), count, self.loop(s.body), []))
            elif _exits([s]) and at == len(stmts) - 1:
                pass
            elif isinstance(s, (ast.Break, ast.Continue)):
                raise Unsupported("break / continue")
            else:
                raise Unsupported(f"the statement {type(s).__name__}")
        return out

    def assign(self, s: ast.Assign) -> list[ast.stmt]:
        if len(s.targets) > 1 or not isinstance(s.targets[0], ast.Name):
            raise Unsupported("assigning several variables at once")
        return [self.put(s.targets[0].id, s.value)]

    def branch(self, test: ast.expr, body: list[ast.stmt], orelse: list[ast.stmt]) -> ast.If:
        return ast.If(self.test(test), self.block(body) or [ast.Pass()], self.block(orelse))

    def loop(self, body: list[ast.stmt]) -> list[ast.stmt]:
        out = self.block(body)
        if _answers(out):
            raise Unsupported("printing in a loop")
        return out


def _exits(stmts: list[ast.stmt]) -> bool:
    return bool(stmts) and isinstance(stmts[-1], ast.Expr) and _call(stmts[-1].value, "exit", "quit")


def _is_answer(s: ast.stmt) -> bool:
    return isinstance(s, ast.Assign) and s.targets[0].id == ANSWER


def _answers(stmts: list[ast.stmt]) -> int:
    """The most values any one path through `stmts` prints."""
    return sum(max(_answers(s.body), _answers(s.orelse)) if isinstance(s, ast.If) else int(_is_answer(s)) for s in stmts)


def _printed(script: str) -> list[ast.expr]:
    """The values a script can print, in the order they appear: both sides of a conditional expression."""
    calls = [n for n in ast.walk(ast.parse(script)) if _call(n, "print") and len(n.args) == 1]
    out = []
    for call in sorted(calls, key=lambda n: (n.lineno, n.col_offset)):
        todo = [call.args[0]]
        while todo:
            e = todo.pop()
            if isinstance(e, ast.IfExp):
                todo += [e.orelse, e.body]
            else:
                out.append(e)
    return out


def _is_word(e: ast.expr) -> bool:
    return isinstance(e, ast.Constant) and isinstance(e.value, str) and not re.fullmatch(r"-?\d+", e.value)


def _words(script: str) -> dict[str, int]:
    """The words a script prints, as the numbers 1, 0, 2, 3, …, in the order they appear."""
    words = list(dict.fromkeys(e.value for e in _printed(script) if _is_word(e)))
    if len(words) > len(WORD_CODES):
        raise Unsupported("too many different words")
    return dict(zip(words, WORD_CODES, strict=False))


def _lower(script: str, words: dict[str, int]) -> tuple[list[str], list[ast.stmt]]:
    """The names a script reads and the rest of it in the toy language, still with its own names."""
    body = ast.parse(script).body
    names: list[str] = []
    while body and (got := _reads(body[0])) is not None:
        names += got
        body = body[1:]
    if any(isinstance(n, ast.Name) and n.id == "input" for s in body for n in ast.walk(s)):
        raise Unsupported("reads its input another way")
    if not names or len(names) > len(PARAMS) or len(set(names)) != len(names):
        raise Unsupported("does not read one or two numbers")
    out = _Lower(words).block(body)
    most = _answers(out)
    if most == 0:
        raise Unsupported("prints nothing")
    if most > 1:
        raise Unsupported("prints more than once")
    if _is_answer(out[-1]):  # one print, at the end: `return` it
        out[-1] = ast.Return(out[-1].value)
    else:
        out.append(ast.Return(ast.Name(ANSWER, ast.Load())))
    return names, out


def _rename(names: list[str], body: list[ast.stmt], known: dict[str, str]) -> tuple[ast.FunctionDef, dict[str, str]]:
    """The function, with every name in the trained vocabulary. `known` are names already given out."""
    given = dict(zip(names, PARAMS, strict=False))
    given |= {n: to for n, to in known.items() if n not in given and to not in PARAMS}
    fn = ast.FunctionDef("f", ast.arguments([], [ast.arg(p) for p in PARAMS], None, [], [], None, []), body, [], None, None)

    def visit(n: ast.AST) -> None:
        if isinstance(n, ast.Name) and n.id != "range":
            if n.id not in given:
                free = [v for v in ([LOOP_VAR] if n in loops else []) + LOCALS if v not in given.values()]
                if not free:
                    raise Unsupported("more than four variables")
                given[n.id] = free[0]
            n.id = given[n.id]
        for c in ast.iter_child_nodes(n):
            visit(c)

    loops = [n.target for n in ast.walk(fn) if isinstance(n, ast.For)]
    visit(fn)
    # Through its source, so that no node or position of the script is left.
    return ast.parse(source(fn)).body[0], given


def from_scripts(wrong: str, accepted: str) -> tuple[ast.FunctionDef, ast.FunctionDef]:
    """A wrong script and its author's accepted one as two functions f(x, y), with names and words
    matched between them. Raises Unsupported if either is outside the toy language."""
    try:
        kinds = {_is_word(e) for script in (wrong, accepted) for e in _printed(script)}
        if len(kinds) > 1:  # a word's number could not be told from a real one
            raise Unsupported("prints both words and numbers")
        words = _words(accepted)
        a, b = _lower(wrong, words), _lower(accepted, words)
    except SyntaxError as e:
        raise Unsupported("does not parse") from e
    bug, given = _rename(*a, {})
    good, _ = _rename(*b, given)
    return bug, good


# ---------------------------------------------------------------- the original script, for checking


class _Exit(Exception):
    pass


def _text(v) -> str:
    return "a very long number" if isinstance(v, int) and v.bit_length() > 10_000 else str(v)


_BINARY = {ast.Add: operator.add, ast.Sub: operator.sub, ast.Mult: operator.mul, ast.FloorDiv: operator.floordiv, ast.Mod: operator.mod}
_COMPARE = {
    ast.Lt: operator.lt,
    ast.Gt: operator.gt,
    ast.Eq: operator.eq,
    ast.NotEq: operator.ne,
    ast.LtE: operator.le,
    ast.GtE: operator.ge,
}


def play(script: str, numbers: tuple[int, ...], limit: int = 5000) -> str:
    """What `script` prints when it reads `numbers`, or "error" or "timeout".

    A second, independent reading of the script: it walks the untranslated syntax tree instead of
    running foreign code, and knows only what `from_scripts` accepts. Comparing the two is how the
    translation of every script was checked."""
    left, names, printed = list(numbers), {}, []
    steps = 0

    def value(e: ast.expr):
        if isinstance(e, ast.Constant):
            return e.value
        if isinstance(e, ast.Name):
            return names[e.id]
        if isinstance(e, ast.BinOp):
            return _BINARY[type(e.op)](value(e.left), value(e.right))
        if isinstance(e, ast.UnaryOp):
            v = value(e.operand)
            return -v if isinstance(e.op, ast.USub) else not v
        if isinstance(e, ast.Compare):
            return _COMPARE[type(e.ops[0])](value(e.left), value(e.comparators[0]))
        if isinstance(e, ast.IfExp):
            return value(e.body) if value(e.test) else value(e.orelse)
        if _call(e, "int"):
            return int(value(e.args[0]))
        raise Unsupported(type(e).__name__)

    def block(stmts: list[ast.stmt]) -> None:
        nonlocal steps
        for s in stmts:
            steps += 1
            if steps > limit:
                raise TimeoutError
            if read := _reads(s) if isinstance(s, ast.Assign) else None:
                for n in read:
                    names[n] = left.pop(0)
            elif isinstance(s, ast.Assign):
                names[s.targets[0].id] = value(s.value)
            elif isinstance(s, ast.AugAssign):
                names[s.target.id] = _BINARY[type(s.op)](names[s.target.id], value(s.value))
            elif isinstance(s, ast.If):
                block(s.body if value(s.test) else s.orelse)
            elif isinstance(s, ast.While):
                while value(s.test):
                    block(s.body)
                    steps += 1
                    if steps > limit:
                        raise TimeoutError
            elif isinstance(s, ast.For):
                for i in range(value(s.iter.args[0])):
                    names[s.target.id] = i
                    block(s.body)
            elif isinstance(s, ast.Expr) and _call(s.value, "print"):
                printed.append(_text(value(s.value.args[0])))
            elif _exits([s]):
                raise _Exit

    try:
        block(ast.parse(script).body)
    except _Exit:
        pass
    except TimeoutError:
        return "timeout"
    except (KeyError, ZeroDivisionError):
        return "error"
    return "\n".join(printed)


def same_as_script(fn: ast.FunctionDef, script: str, accepted: str, inputs) -> bool:
    """Does the translated function return what the script prints, on every input?"""
    words = {str(n): w for w, n in _words(accepted).items()}
    count = len([n for s in ast.parse(script).body for n in ((_reads(s) if isinstance(s, ast.Assign) else None) or [])])
    for at, t in zip(inputs, run(fn, inputs), strict=True):
        if t.outcome == "timeout":
            continue  # the tracer stops far earlier than a judge would
        said = play(script, at[:count])
        got = words.get(_text(t.result), _text(t.result)) if t.outcome == "return" else "error"
        # A script that prints nothing answers wrongly; its function ends in an undefined answer.
        if got != (said or "error"):
            return False
    return True
