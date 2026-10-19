"""Multi-edit repair planning in latent space (the design notes' "plan thousands of edits").

A program P is broken by TWO successive edits. The planner must find a plan of
one or two edits that restores P's behaviour, executing only k candidate plans.

  latent beam   Score every first edit by the energy between its predicted
                execution and the goal; keep the best `beam`; for each, apply
                it (syntax only, no execution), enumerate second edits and
                score them the same way. Rank all one- and two-edit plans by
                energy and execute the top k.
  random        Execute k plans drawn uniformly from the same plan space.

How the second step sees the world after the first edit (nothing is executed):
  observed      the edited program's graph with the buggy program's observed
                execution (the original method; out of distribution for the model)
  rollout       the edited program's graph with the first step's *predicted*
                execution embedding: a latent rollout. Models trained with
                `--rollouts` have seen exactly this during training.

`max_per_first` caps how many of the executed plans share a first edit, so the
budget is not spent on one neighbourhood of the plan space.

  hybrid        execute the `probe` best first edits for real (each run counts
                against the budget k and is itself a one-edit plan), then rank
                second edits from each one's *real* execution; the remaining
                one-edit plans and these two-edit plans follow by energy.

Ground truth comes from executing plans, used only for scoring. The fix rate
of random plans is estimated from `samples` uniformly drawn plans per case.
"""

from __future__ import annotations

import ast
import random
from dataclasses import dataclass

import torch

from .data import ProgramExample, stack_traces
from .graph import batch_graphs, to_graph
from .model import LatentExecutionModel
from .programs import ACTION_KINDS, Action, apply, enumerate_actions, outputs, run


@dataclass
class Plan:
    edits: tuple[Action, ...]
    energy: float


@torch.no_grad()
def score_edits(
    model: LatentExecutionModel, fn: ast.FunctionDef, observed, goal: torch.Tensor, s_obs: torch.Tensor | None = None
) -> tuple[list[Action], torch.Tensor, torch.Tensor]:
    """Energy of every single edit of `fn` with respect to the goal embedding, and the predicted
    embeddings. The current execution is `observed` traces, or a latent `s_obs` [1, d]."""
    acts = enumerate_actions(fn)
    if not acts:
        return [], torch.empty(0), torch.empty(0)
    gb = batch_graphs([to_graph(fn)])
    s_x, nodes, _ = model.encode_context(gb, observed if s_obs is None else None, s_obs=s_obs)
    kind = torch.tensor([ACTION_KINDS.index(a.kind) for a in acts])
    pred = model.predict(
        s_x,
        nodes,
        gb[5],
        torch.zeros(len(acts), dtype=torch.long),
        kind,
        torch.tensor([a.node for a in acts]),
        torch.tensor([a.new for a in acts]),
    )
    return acts, ((pred - goal) ** 2).sum(-1), pred


def latent_beam(model: LatentExecutionModel, bug: ast.FunctionDef, goal: torch.Tensor, beam: int = 8, rollout: bool = False) -> list[Plan]:
    """All one-edit plans plus two-edit plans through the `beam` best first edits, best first."""
    observed = stack_traces([run(bug)])  # the one real execution: the buggy program
    first, e1, p1 = score_edits(model, bug, observed, goal)
    plans = [Plan((a,), float(e)) for a, e in zip(first, e1, strict=True)]
    for i in torch.argsort(e1)[:beam].tolist():
        mid = apply(bug, first[i])
        second, e2, _ = score_edits(model, mid, observed, goal, s_obs=p1[i : i + 1] if rollout else None)
        plans += [Plan((first[i], b), float(e)) for b, e in zip(second, e2, strict=True)]
    return sorted(plans, key=lambda p: p.energy)


def hybrid_plans(model: LatentExecutionModel, bug: ast.FunctionDef, goal: torch.Tensor, probe: int = 5) -> list[Plan]:
    """Execution order for the hybrid planner: the `probe` best first edits (run for real), then
    everything else by energy, with second steps scored from the probed programs' real executions."""
    observed = stack_traces([run(bug)])
    first, e1, _ = score_edits(model, bug, observed, goal)
    order = torch.argsort(e1).tolist()
    probed = [Plan((first[i],), float(e1[i])) for i in order[:probe]]
    rest = [Plan((first[i],), float(e1[i])) for i in order[probe:]]
    for p in probed:
        mid = apply(bug, p.edits[0])
        second, e2, _ = score_edits(model, mid, stack_traces([run(mid)]), goal)  # re-observed, not predicted
        rest += [Plan((p.edits[0], b), float(e)) for b, e in zip(second, e2, strict=True)]
    return probed + sorted(rest, key=lambda p: p.energy)


def diversify(plans: list[Plan], k: int, max_per_first: int | None) -> list[Plan]:
    """The best k plans, with at most `max_per_first` sharing a first edit (None: no cap)."""
    if max_per_first is None:
        return plans[:k]
    out, used = [], {}
    for p in plans:
        n = used.get(p.edits[0], 0)
        if n < max_per_first:
            out.append(p)
            used[p.edits[0]] = n + 1
            if len(out) == k:
                break
    return out


def execute(bug: ast.FunctionDef, plan: tuple[Action, ...]) -> tuple:
    fn = bug
    for a in plan:
        fn = apply(fn, a)
    return outputs(run(fn))


def random_plan(bug: ast.FunctionDef, rng: random.Random) -> tuple[Action, ...]:
    """A uniform draw from the same plan space: one edit, or two successive edits."""
    first = rng.choice(enumerate_actions(bug))
    if rng.random() < 0.5:
        return (first,)
    nxt = enumerate_actions(apply(bug, first))
    return (first, rng.choice(nxt)) if nxt else (first,)


@torch.no_grad()
def plan_repair(
    model: LatentExecutionModel,
    examples: list[ProgramExample],
    cases: int = 100,
    beam: int = 8,
    ks=(1, 10, 50),
    samples: int = 300,
    seed: int = 0,
    rollout: bool = False,
    max_per_first: int | None = None,
    hybrid: int | None = None,
) -> dict:
    model.eval()
    rng = random.Random(seed)
    hits = dict.fromkeys(ks, 0)
    rand = dict.fromkeys(ks, 0.0)
    n = with_fix = 0
    plans_scored = 0
    for ex in examples:
        if n >= cases:
            break
        fn = ast.parse(ex.src).body[0]
        goal_out = outputs(ex.base)
        # Two successive edits that leave the program broken.
        breaking = [i for i, t in enumerate(ex.traces) if outputs(t) != goal_out]
        if not breaking:
            continue
        bug1 = apply(fn, ex.actions[rng.choice(breaking)])
        second = list(enumerate_actions(bug1))
        rng.shuffle(second)
        bug = next((b for b in (apply(bug1, a) for a in second[:20]) if outputs(run(b)) not in (goal_out, outputs(run(bug1)))), None)
        if bug is None:
            continue
        n += 1
        goal = model.target(*stack_traces([ex.base]))
        ranked = hybrid_plans(model, bug, goal, hybrid) if hybrid else latent_beam(model, bug, goal, beam, rollout)
        plans_scored += len(ranked)
        found = [execute(bug, p.edits) == goal_out for p in diversify(ranked, max(ks), max_per_first)]
        # Fix rate of random plans, from executed samples.
        p_fix = sum(execute(bug, random_plan(bug, rng)) == goal_out for _ in range(samples)) / samples
        if any(found) or p_fix > 0:
            with_fix += 1
        for k in ks:
            hits[k] += any(found[:k])
            rand[k] += 1 - (1 - p_fix) ** k
    out = {
        "plan_cases": n,
        "plan_cases_with_known_fix": with_fix,
        "plan_mean_scored": plans_scored / max(1, n),
        "plan_beam": beam,
        "plan_second_step": f"hybrid ({hybrid} executed first edits)" if hybrid else "rollout" if rollout else "observed",
        "plan_max_per_first": max_per_first,
    }
    for k in ks:
        out[f"plan_at_{k}"] = hits[k] / max(1, n)
        out[f"plan_random_at_{k}"] = rand[k] / max(1, n)
    return out
