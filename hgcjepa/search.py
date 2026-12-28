"""Repair with execution in the loop, against classical program-repair baselines.

The latent planner (`plan.py`) is only compared with random plans. That is a weak
bar: program-repair tools have long used two cheap signals that need no learning.

  fault localisation  Rank lines by how strongly failing tests cover them
                      (Ochiai: ef / sqrt(F * (ef + ep))), and try edits on the most
                      suspicious lines first. A line no test reaches cannot matter.
  fitness search      Execute candidates and expand the ones that pass the most
                      tests (GenProg's fitness), best first.

This module asks whether the model adds anything on top of them. Every method
gets the same execution budget: a candidate counts against it when it is run.
The buggy program's own execution is given, as it is to the latent planner.

Search over plans of at most two edits. A node is an executed program; its
fitness is the number of test inputs whose outcome matches the goal. The search
repeatedly takes the fittest node that still has untried edits (the shallower
one on ties, so a node no better than its parent does not crowd out siblings),
runs its next edit, and stops at a program whose behaviour equals the goal. The
methods differ only in the order a node's edits are tried, computed from that
node's *real* execution, so every level is re-observed:

  random          uniform order (blind fitness search)
  ochiai          by the suspiciousness of the edited line, random within a line
  model           by energy between the predicted and the goal execution
  ochiai+model    by suspiciousness, then by energy within a line

`one_edit_ranking` is the same comparison for single-edit bugs, where search
reduces to ranking: the k-th try is the k-th edit in the order.
"""

from __future__ import annotations

import ast
import math
import random
from dataclasses import dataclass, field

import torch

from .data import ProgramExample, stack_traces
from .model import LatentExecutionModel
from .plan import score_edits
from .programs import TEST_INPUTS, Action, apply, enumerate_actions, outputs, run, source, tree

METHODS = ("random", "ochiai", "model", "ochiai+model")


def node_lines(fn: ast.FunctionDef) -> list[int]:
    """The source line of every node of `fn` (pre-order, the indexing `Action.node` uses), counted
    from the `def` line the way traces count them. Operators have no position and take their parent's."""
    re = ast.parse(source(fn)).body[0]
    mine, theirs = tree(fn), tree(re)
    if len(mine) != len(theirs) or any(type(a) is not type(b) for (a, _), (b, _) in zip(mine, theirs, strict=True)):
        raise ValueError("the program does not round-trip through its source")
    lines = [0] * len(theirs)
    for i, (n, kids) in enumerate(theirs):
        if hasattr(n, "lineno"):
            lines[i] = n.lineno - re.lineno
        for k in kids:
            lines[k] = lines[i]  # provisional; a child with its own position overwrites it when visited
    return lines


def ochiai(traces, goal_out: tuple) -> dict[int, float]:
    """Ochiai suspiciousness of each line, from which tests fail (their outcome differs from the goal)."""
    failing = [o != g for o, g in zip(outputs(traces), goal_out, strict=True)]
    total_failed = sum(failing)
    if total_failed == 0:
        return {}
    ef: dict[int, int] = {}
    ep: dict[int, int] = {}
    for t, bad in zip(traces, failing, strict=True):
        for line in {s[0] for s in t.steps}:
            (ef if bad else ep)[line] = (ef if bad else ep).get(line, 0) + 1
    return {line: ef.get(line, 0) / math.sqrt(total_failed * (ef.get(line, 0) + ep.get(line, 0))) for line in set(ef) | set(ep)}


def fitness(traces, goal_out: tuple) -> int:
    return sum(o == g for o, g in zip(outputs(traces), goal_out, strict=True))


def tie_breakers(acts: list[Action], rng: random.Random) -> list[float]:
    """Random tie-breaking, drawn for every method so that they all see the same stream."""
    return [rng.random() for _ in acts]


def order_edits(
    method: str,
    fn: ast.FunctionDef,
    traces,
    goal_out: tuple,
    model: LatentExecutionModel | None,
    goal: torch.Tensor | None,
    rng: random.Random | None = None,
    noise: list[float] | None = None,
) -> list[Action]:
    """The order in which `method` tries the single edits of `fn`, given fn's real execution.
    `noise` breaks ties, one number per edit; without it, it is drawn from `rng`."""
    acts = enumerate_actions(fn)
    if not acts:
        return []
    if noise is None:
        noise = tie_breakers(acts, rng)
    if method == "random":
        return [a for _, a in sorted(zip(noise, acts, strict=True), key=lambda p: p[0])]
    susp = [0.0] * len(acts)
    if method in ("ochiai", "ochiai+model"):
        s, lines = ochiai(traces, goal_out), node_lines(fn)
        susp = [s.get(lines[a.node], 0.0) for a in acts]
    energy = [0.0] * len(acts)
    if method in ("model", "ochiai+model"):
        _, e, _ = score_edits(model, fn, stack_traces([traces]), goal)
        energy = e.tolist()
    if method == "ochiai":
        key = [(-s, r) for s, r in zip(susp, noise, strict=True)]
    else:  # model: susp is all zero, so this is energy alone
        key = [(-s, e) for s, e in zip(susp, energy, strict=True)]
    return [acts[i] for i in sorted(range(len(acts)), key=key.__getitem__)]


@dataclass
class _Node:
    fn: ast.FunctionDef
    depth: int
    fit: int
    traces: list = field(repr=False)
    noise: list[float] = field(repr=False)
    todo: list[Action] | None = None  # in order; found only when the search gets here, which it mostly does not


@torch.no_grad()
def search(
    method: str,
    bug: ast.FunctionDef,
    goal_out: tuple,
    budget: int,
    model: LatentExecutionModel | None = None,
    goal: torch.Tensor | None = None,
    max_depth: int = 2,
    seed: int = 0,
    inputs=TEST_INPUTS,
) -> int | None:
    """Best-first repair search. Returns the number of executions used to find a fix, or None."""
    rng = random.Random(seed)
    traces = run(bug, inputs)
    open_nodes = [_Node(bug, 0, fitness(traces, goal_out), traces, tie_breakers(enumerate_actions(bug), rng))]
    for used in range(1, budget + 1):
        live = [n for n in open_nodes if (n.noise if n.todo is None else n.todo)]
        if not live:
            return None
        node = max(live, key=lambda n: (n.fit, -n.depth))
        if node.todo is None:
            node.todo = order_edits(method, node.fn, node.traces, goal_out, model, goal, noise=node.noise)
        child_fn = apply(node.fn, node.todo.pop(0))
        child = run(child_fn, inputs)
        if outputs(child) == goal_out:
            return used
        if node.depth + 1 < max_depth:
            noise = tie_breakers(enumerate_actions(child_fn), rng)
            open_nodes.append(_Node(child_fn, node.depth + 1, fitness(child, goal_out), child, noise))
    return None


def two_edit_bugs(examples: list[ProgramExample], cases: int, seed: int):
    """Programs broken by two successive edits, the second changing behaviour again (as in `plan.py`)."""
    rng = random.Random(seed)
    n = 0
    for ex in examples:
        if n >= cases:
            return
        fn = ast.parse(ex.src).body[0]
        goal_out = outputs(ex.base)
        breaking = [i for i, t in enumerate(ex.traces) if outputs(t) != goal_out]
        if not breaking:
            continue
        bug1 = apply(fn, ex.actions[rng.choice(breaking)])
        second = list(enumerate_actions(bug1))
        rng.shuffle(second)
        out1 = outputs(run(bug1))
        bug = next((b for b in (apply(bug1, a) for a in second[:20]) if outputs(run(b)) not in (goal_out, out1)), None)
        if bug is None:
            continue
        n += 1
        yield ex, bug, goal_out


def wilson(hits: int, n: int, z: float = 1.96) -> tuple[float, float]:
    """95% Wilson interval for a proportion."""
    if n == 0:
        return (0.0, 0.0)
    p = hits / n
    mid = (p + z * z / (2 * n)) / (1 + z * z / n)
    half = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / (1 + z * z / n)
    return (max(0.0, mid - half), min(1.0, mid + half))


def sign_test(wins: int, losses: int) -> float:
    """Two-sided exact sign test on discordant pairs (McNemar's exact test)."""
    m = wins + losses
    if m == 0:
        return 1.0
    tail = sum(math.comb(m, i) for i in range(min(wins, losses) + 1)) / 2**m
    return min(1.0, 2 * tail)


def compare(found: dict[str, list[int | None]], budgets, pairs) -> dict:
    """Success rate at each budget with Wilson intervals, and paired sign tests between methods."""
    out: dict = {}
    n = len(next(iter(found.values())))
    for m, used in found.items():
        for b in budgets:
            h = sum(u is not None and u <= b for u in used)
            lo, hi = wilson(h, n)
            out[f"{m}@{b}"] = {"rate": h / n, "lo": lo, "hi": hi}
    for a, b in pairs:
        for k in budgets:
            wa = [u is not None and u <= k for u in found[a]]
            wb = [u is not None and u <= k for u in found[b]]
            wins = sum(x and not y for x, y in zip(wa, wb, strict=True))
            losses = sum(y and not x for x, y in zip(wa, wb, strict=True))
            out[f"{a} vs {b}@{k}"] = {"wins": wins, "losses": losses, "p": sign_test(wins, losses)}
    out["cases"] = n
    return out


PAIRS = (("model", "random"), ("ochiai", "random"), ("model", "ochiai"), ("ochiai+model", "ochiai"))


@torch.no_grad()
def two_edit_search(
    model: LatentExecutionModel,
    examples: list[ProgramExample],
    cases: int = 200,
    budgets=(10, 50, 100),
    seed: int = 0,
    methods=METHODS,
) -> dict:
    model.eval()
    found: dict[str, list[int | None]] = {m: [] for m in methods}
    for i, (ex, bug, goal_out) in enumerate(two_edit_bugs(examples, cases, seed)):
        goal = model.target(*stack_traces([ex.base]))
        for m in methods:
            found[m].append(search(m, bug, goal_out, max(budgets), model, goal, seed=seed * 100_003 + i))
    return compare(found, budgets, [p for p in PAIRS if p[0] in methods and p[1] in methods])


@torch.no_grad()
def one_edit_ranking(
    model: LatentExecutionModel,
    examples: list[ProgramExample],
    ks=(1, 5, 10),
    seed: int = 0,
    bugs_per_program: int = 1,
    methods=METHODS,
) -> dict:
    """Single-edit bugs that one edit can fix: the try at which each method first hits a fix."""
    model.eval()
    rng = random.Random(seed)
    found: dict[str, list[int | None]] = {m: [] for m in methods}
    for ex in examples:
        fn = ast.parse(ex.src).body[0]
        goal_out = outputs(ex.base)
        breaking = [i for i, t in enumerate(ex.traces) if outputs(t) != goal_out]
        for j in rng.sample(breaking, min(bugs_per_program, len(breaking))):
            bug = apply(fn, ex.actions[j])
            acts = enumerate_actions(bug)
            fixes = {a for a in acts if outputs(run(apply(bug, a))) == goal_out}
            if not fixes:
                continue
            traces = run(bug)
            goal = model.target(*stack_traces([ex.base]))
            case_seed = rng.randrange(1 << 30)
            for m in methods:
                order = order_edits(m, bug, traces, goal_out, model, goal, random.Random(case_seed))
                found[m].append(next((t + 1 for t, a in enumerate(order) if a in fixes), None))
    return compare(found, ks, [p for p in PAIRS if p[0] in methods and p[1] in methods])
