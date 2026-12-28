"""Repair of bugs people really made, instead of random edits of random programs.

`bugs/contest.json` holds small contest scripts that a judge rejected, each with the script the
same person got accepted afterwards, both translated to the toy language by `frontend.py`. The
question is the one `search.py` asks about random programs: how early does each order of tries
reach a repair?

  random          every edit equally likely
  ochiai          lines the failing inputs reach first, any order within a line
  model           by energy between the predicted and the goal execution
  ochiai+model    Ochiai's lines, the model's order within a line

The protocol (docs/real-bugs.md) was committed before any of these orders was computed.

Two things differ from `search.py`. Ties are not broken by a random number but averaged exactly:
if n edits tie and m of them are repairs, j tries among them find one with probability
1 − C(n−m, j) / C(n, j). And a repair is counted twice: as *plausible* when the program behaves
like the accepted script on the four test inputs, and as *correct* when it also does so on a
12 × 12 grid of positive inputs, since four inputs can be satisfied by accident.
"""

from __future__ import annotations

import ast
import json
import math
import random
from dataclasses import dataclass
from importlib import resources

import torch

from .data import stack_traces
from .model import LatentExecutionModel
from .plan import score_edits
from .programs import TEST_INPUTS, Action, apply, enumerate_actions, outputs, run, source
from .search import METHODS, node_lines, ochiai, search

# The four inputs the model was trained on, and four positive ones whose values fall into the same
# buckets. The model has never seen another value of x or y at the start of a run.
INPUT_SETS = {"trained": TEST_INPUTS, "positive": [(3, 5), (10, 7), (2, 4), (9, 6)]}
GRID = [(x, y) for x in range(1, 13) for y in range(1, 13)]
KS = (1, 5, 10, 20)


@dataclass(frozen=True)
class RealBug:
    problem: str  # the problem's id in Project CodeNet
    wrong: int  # the rejected submission
    accepted: int  # the same person's accepted one
    bug: str
    good: str
    repairs: int  # how many single edits repair it on the trained inputs; 0 also if it does not show there


def load_bugs() -> list[RealBug]:
    text = (resources.files("hgcjepa") / "bugs" / "contest.json").read_text(encoding="utf-8")
    return [RealBug(**b) for b in json.loads(text)["bugs"]]


def parse(src: str) -> ast.FunctionDef:
    return ast.parse(src).body[0]


@dataclass
class Case:
    """One bug on one set of inputs, with every one-edit repair of it."""

    problem: str
    bug: ast.FunctionDef
    good: ast.FunctionDef
    traces: list
    goal_traces: list
    goal_out: tuple
    actions: list[Action]
    plausible: set[int]  # indices into `actions`
    correct: set[int]


def make_case(problem: str, bug: ast.FunctionDef, good: ast.FunctionDef, inputs) -> Case | None:
    """None if the accepted script fails on an input, or the bug does not show on any."""
    traces, goal_traces = run(bug, inputs), run(good, inputs)
    goal_out = outputs(goal_traces)
    if any(t.outcome != "return" for t in goal_traces) or outputs(traces) == goal_out:
        return None
    grid = [(at, t.result) for at, t in zip(GRID, run(good, GRID), strict=True) if t.outcome == "return"]
    points, wanted = [at for at, _ in grid], tuple(("return", r) for _, r in grid)
    actions = enumerate_actions(bug)
    edited = [apply(bug, a) for a in actions]
    plausible = {i for i, fn in enumerate(edited) if outputs(run(fn, inputs)) == goal_out}
    correct = {i for i in plausible if outputs(run(edited[i], points)) == wanted}
    return Case(problem, bug, good, traces, goal_traces, goal_out, actions, plausible, correct)


@torch.no_grad()
def ordered(method: str, case: Case, model: LatentExecutionModel | None = None, goal_traces=None) -> list[list[int]]:
    """The edits in the order `method` tries them, as groups that tie. `goal_traces` gives the model
    another goal than the accepted program's execution, to see what the goal is worth."""
    n = len(case.actions)
    suspicion = [0.0] * n
    if method in ("ochiai", "ochiai+model"):
        by_line, lines = ochiai(case.traces, case.goal_out), node_lines(case.bug)
        suspicion = [by_line.get(lines[a.node], 0.0) for a in case.actions]
    energy = [0.0] * n
    if method in ("model", "ochiai+model"):
        goal = model.target(*stack_traces([goal_traces or case.goal_traces]))
        energy = score_edits(model, case.bug, stack_traces([case.traces]), goal)[1].tolist()
    groups: dict[tuple, list[int]] = {}
    for i, key in enumerate(zip((-s for s in suspicion), energy, strict=True)):
        groups.setdefault(key, []).append(i)
    return [groups[k] for k in sorted(groups)]


def found_within(groups: list[list[int]], repairs: set[int], k: int, among: set[int] | None = None) -> float:
    """The chance that k tries in this order reach a repair, over the random order inside each group.
    With `among`, the chance that the first repair reached is also in that set."""
    tried = 0
    for g in groups:
        hits = repairs.intersection(g)
        if hits:
            j = max(0, min(k - tried, len(g)))
            p = 1 - math.comb(len(g) - len(hits), j) / math.comb(len(g), j)
            return p if among is None else p * len(hits & among) / len(hits)
        tried += len(g)
    return 0.0


def one_edit(cases: list[Case], models: dict[str, LatentExecutionModel], ks=KS, goal_traces=None) -> list[dict]:
    """For every case that one edit can repair: how likely each order is to reach a repair in k tries."""
    rows = []
    for c in cases:
        if not c.plausible:
            continue
        row = {
            "problem": c.problem,
            "bug": source(c.bug),
            "edits": len(c.actions),
            "plausible": len(c.plausible),
            "correct": len(c.correct),
        }
        orders = {m: ordered(m, c) for m in ("random", "ochiai")}
        for name, model in models.items():
            orders |= {f"{m}/{name}": ordered(m, c, model, goal_traces) for m in ("model", "ochiai+model")}
        for m, groups in orders.items():
            for k in ks:
                row[f"{m}@{k}"] = found_within(groups, c.plausible, k)
                row[f"{m}@{k} correct"] = found_within(groups, c.plausible, k, among=c.correct)
        rows.append(row)
    return rows


def two_edit(cases: list[Case], models: dict[str, LatentExecutionModel], inputs, budgets, seeds: int) -> list[dict]:
    """Best-first search with two edits for bugs that one edit cannot repair, averaged over tie-breaking seeds."""
    rows = []
    for c in cases:
        row: dict = {"problem": c.problem, "bug": source(c.bug)}
        jobs = [("random", None, None), ("ochiai", None, None)]
        for name, model in models.items():
            with torch.no_grad():
                goal = model.target(*stack_traces([c.goal_traces]))
            jobs += [("model", name, goal), ("ochiai+model", name, goal)]
        for method, name, goal in jobs:
            label = method if name is None else f"{method}/{name}"
            # The model's orders have no ties, so one seed is enough for them.
            tries = seeds if name is None else 1
            used = [search(method, c.bug, c.goal_out, max(budgets), models.get(name), goal, seed=s, inputs=inputs) for s in range(tries)]
            for b in budgets:
                row[f"{label}@{b}"] = sum(u is not None and u <= b for u in used) / tries
        rows.append(row)
    return rows


# ---------------------------------------------------------------- summaries


def average_models(rows: list[dict], names: list[str]) -> list[dict]:
    """Adds `model@k` and `ochiai+model@k`, each the mean over the trained models."""
    out = []
    for r in rows:
        extra = {}
        for key in r:
            method, _, rest = key.partition(f"/{names[0]}@")
            if rest:
                extra[f"{method}@{rest}"] = sum(r[f"{method}/{n}@{rest}"] for n in names) / len(names)
        out.append(r | extra)
    return out


def interval(rows: list[dict], value, draws: int = 10_000, seed: int = 0) -> tuple[float, float, float]:
    """Mean of `value(row)` and its 95% interval from a bootstrap over problems: bugs in one
    problem resemble each other, so whole problems are drawn, not single bugs."""
    sums: dict[str, list[float]] = {}
    for r in rows:
        s = sums.setdefault(r["problem"], [0.0, 0])
        s[0] += value(r)
        s[1] += 1
    total = torch.tensor([s[0] for s in sums.values()], dtype=torch.double)
    count = torch.tensor([s[1] for s in sums.values()], dtype=torch.double)
    g = torch.Generator().manual_seed(seed)
    drawn = torch.randint(len(sums), (draws, len(sums)), generator=g)
    means = total[drawn].sum(1) / count[drawn].sum(1)
    lo, hi = torch.quantile(means, torch.tensor([0.025, 0.975], dtype=torch.double)).tolist()
    return float(total.sum() / count.sum()), lo, hi


PAIRS = (("ochiai+model", "ochiai"), ("model", "random"), ("ochiai", "random"), ("model", "ochiai"))


def summarise(rows: list[dict], ks, names: list[str], suffixes=("",)) -> dict:
    """Rates and paired differences, each with a 95% interval, for the mean over models and for each model."""
    rows = average_models(rows, names)
    per_model = [f"{m}/{n}" for n in names for m in ("model", "ochiai+model")]
    out: dict = {"bugs": len(rows), "problems": len({r["problem"] for r in rows})}
    for key in ("edits", "plausible", "correct"):
        if rows and key in rows[0]:
            out[f"mean {key}"] = round(sum(r[key] for r in rows) / len(rows), 2)
    for end in suffixes:
        for k in ks:
            for m in [*METHODS, *per_model]:
                key = f"{m}@{k}{end}"
                out[key] = [round(v, 4) for v in interval(rows, lambda r, key=key: r[key])]
            pairs = [*PAIRS, *((f"ochiai+model/{n}", "ochiai") for n in names), *((f"model/{n}", "random") for n in names)]
            for a, b in pairs:
                diff = interval(rows, lambda r, a=a, b=b, k=k, end=end: r[f"{a}@{k}{end}"] - r[f"{b}@{k}{end}"])
                out[f"{a} - {b}@{k}{end}"] = [round(v, 4) for v in diff]
    return out


def random_bugs(cases: list[Case], inputs, seed: int = 0) -> list[Case]:
    """The control: the same accepted scripts, each broken by one random edit instead of its author."""
    rng = random.Random(seed)
    out = []
    for c in cases:
        acts = enumerate_actions(c.good)
        rng.shuffle(acts)
        for a in acts:
            broken = make_case(c.problem, apply(c.good, a), c.good, inputs)
            if broken and broken.plausible:
                out.append(broken)
                break
    return out
