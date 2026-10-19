"""Evaluation of a trained latent execution model.

Each metric answers one question from the design document, at toy scale:
  ranking      Can the model tell which execution an edit leads to (state ranking)?
  change_auc   Can it tell whether an edit changes behaviour, without running it?
  crash_auc    Can it tell whether an edit will make the program fail?
  voe_auc      Does energy spike for impossible (mismatched) trajectories (violation of expectation)?
  eff_rank     Did the representation collapse?
  repair       Can it plan in latent space: pick the edit that repairs a bug, executing only its top-k picks?
  two_step     After two edits and no execution, does the predicted state match the real one? The second
               step is conditioned either on the first step's prediction (latent rollout) or, as before
               rollout training, on the unedited program's observed execution.
"""

from __future__ import annotations

import random

import torch

from .data import ProgramExample, collate, stack_traces
from .graph import batch_graphs, to_graph
from .model import LatentExecutionModel, effective_rank
from .programs import ACTION_KINDS, apply, enumerate_actions, outputs, run


def auroc(pos: torch.Tensor, neg: torch.Tensor) -> float:
    """P(score_pos > score_neg), ties count half."""
    if len(pos) == 0 or len(neg) == 0:
        return float("nan")
    diff = pos[:, None] - neg[None, :]
    return float((diff > 0).float().mean() + 0.5 * (diff == 0).float().mean())


@torch.no_grad()
def embed(model: LatentExecutionModel, examples: list[ProgramExample], bs: int = 32):
    """Predicted and actual target embeddings for every (program, edit), plus base-program embeddings."""
    preds, targets, bases = [], [], []
    for i in range(0, len(examples), bs):
        chunk = examples[i : i + bs]
        b = collate(chunk)
        s_x, nodes, _ = model.encode_context(b.graphs, b.base)
        preds.append(model.predict(s_x, nodes, b.graphs[5], b.prog_idx, b.kind, b.node, b.new))
        targets.append(model.target(*b.targets))
        bases.append(model.target(*b.base))
    return torch.cat(preds), torch.cat(targets), torch.cat(bases)


@torch.no_grad()
def evaluate(model: LatentExecutionModel, examples: list[ProgramExample], repair_cases: int = 150, seed: int = 0) -> dict:
    model.eval()
    A = len(examples[0].actions)
    pred, tgt, base = embed(model, examples)
    pred = pred.view(len(examples), A, -1)
    tgt = tgt.view(len(examples), A, -1)

    # --- state ranking among the program's own edits (hard negatives) -----------
    top1, rr, chance = [], [], []
    for p, ex in enumerate(examples):
        sigs = [ex.signature(i) for i in range(A)]
        groups = sorted(set(sigs), key=sigs.index)
        if len(groups) < 2:
            continue
        reps = torch.stack([tgt[p, sigs.index(g)] for g in groups])  # one embedding per distinct execution
        for i in range(A):
            energy = ((pred[p, i] - reps) ** 2).sum(-1)
            rank = int((energy < energy[groups.index(sigs[i])]).sum()) + 1
            top1.append(rank == 1)
            rr.append(1 / rank)
            chance.append(1 / len(groups))

    # --- behaviour change and crash prediction -----------------------------------
    changed = torch.tensor([[outputs(t) != outputs(ex.base) for t in ex.traces] for ex in examples])
    crashes = torch.tensor(
        [[any(x.outcome != "return" for x in t) and all(x.outcome == "return" for x in ex.base) for t in ex.traces] for ex in examples]
    )
    shift = ((pred - base[:, None, :]) ** 2).sum(-1)  # predicted distance from the unedited behaviour
    change_auc = auroc(shift[changed], shift[~changed])
    # Crash: nearest-centroid probe fitted on actual embeddings of the first half, applied to predictions of the second.
    half = len(examples) // 2
    crash_c = tgt[:half][crashes[:half]].mean(0)
    ok_c = tgt[:half][~crashes[:half]].mean(0)
    score = ((pred[half:] - ok_c) ** 2).sum(-1) - ((pred[half:] - crash_c) ** 2).sum(-1)
    crash_auc = auroc(score[crashes[half:]], score[~crashes[half:]])

    # --- violation of expectation: true vs another program's execution -----------
    flat_pred, flat_tgt = pred.reshape(-1, pred.shape[-1]), tgt.reshape(-1, tgt.shape[-1])
    perm = torch.roll(torch.arange(len(examples)), 1).repeat_interleave(A) * A + torch.arange(len(flat_tgt)) % A
    e_true = ((flat_pred - flat_tgt) ** 2).sum(-1)
    e_false = ((flat_pred - flat_tgt[perm]) ** 2).sum(-1)
    voe_auc = auroc(e_false, e_true)

    cos = torch.nn.functional.cosine_similarity(flat_pred, flat_tgt).mean()
    return {
        "ranking_top1": sum(top1) / max(1, len(top1)),
        "ranking_mrr": sum(rr) / max(1, len(rr)),
        "ranking_chance_top1": sum(chance) / max(1, len(chance)),
        "change_auc": change_auc,
        "crash_auc": crash_auc,
        "voe_auc": voe_auc,
        "pred_cosine": float(cos),
        "pred_mse": float(((flat_pred - flat_tgt) ** 2).mean()),
        "eff_rank_target": effective_rank(flat_tgt),
        "eff_rank_dim": flat_tgt.shape[1],
        **latent_repair(model, examples, repair_cases, seed),
        **two_step(model, examples),
    }


@torch.no_grad()
def two_step(model: LatentExecutionModel, examples: list[ProgramExample], bs: int = 64) -> dict:
    """Prediction after two unexecuted edits, on the held-out chains (empty if there are none).

    Retrieval: the true post-two-edit embedding must be the nearest among the `bs` chain targets
    of its batch (chance about 1/bs)."""
    if not any(getattr(ex, "chains", None) for ex in examples):
        return {}
    out: dict[str, list[float]] = {}
    for i in range(0, len(examples), bs // 2):
        b = collate(examples[i : i + bs // 2])
        if b.chain is None:
            continue
        s_x, nodes, _ = model.encode_context(b.graphs, b.base)
        pred1 = model.predict(s_x, nodes, b.graphs[5], b.prog_idx, b.kind, b.node, b.new)
        graphs, first, kind, node, new, traces = b.chain
        tgt = model.target(*traces)
        # The program each chain starts from, to reuse its observed (pre-edit) execution.
        prog = b.prog_idx[first]
        observed = model.target(*b.base)[prog]
        for name, ctx in (("rollout", pred1[first]), ("observed", observed)):
            s_x2, nodes2, _ = model.encode_context(graphs, s_obs=ctx)
            pred2 = model.predict(s_x2, nodes2, graphs[5], torch.arange(len(first)), kind, node, new)
            energy = ((pred2[:, None, :] - tgt[None, :, :]) ** 2).sum(-1)
            rank = (energy < energy.diagonal()[:, None]).sum(1) + 1
            out.setdefault(f"two_step_{name}_top1", []).extend((rank == 1).float().tolist())
            out.setdefault(f"two_step_{name}_mrr", []).extend((1 / rank.float()).tolist())
            out.setdefault(f"two_step_{name}_cosine", []).extend(torch.nn.functional.cosine_similarity(pred2, tgt).tolist())
        out.setdefault("two_step_chance_top1", []).extend([1 / len(first)] * len(first))
    return {k: sum(v) / len(v) for k, v in out.items()} | {"two_step_chains": len(out.get("two_step_chance_top1", []))}


@torch.no_grad()
def latent_repair(model: LatentExecutionModel, examples: list[ProgramExample], cases: int, seed: int, ks=(1, 5, 10)) -> dict:
    """Bug repair by planning in latent space.

    Take a program P and an edit that breaks it (P_bug). The goal state is the
    embedding of P's executions (in practice: the behaviour the tests expect).
    Score every single edit of P_bug by energy(predicted state, goal) and
    execute only the top k to verify. Compare with picking k edits at random.
    """
    rng = random.Random(seed)
    hits = dict.fromkeys(ks, 0)
    random_hits = dict.fromkeys(ks, 0.0)
    solvable = n = 0
    candidates_total = 0
    for ex in examples:
        if n >= cases:
            break
        breaking = [i for i, t in enumerate(ex.traces) if outputs(t) != outputs(ex.base)]
        if not breaking:
            continue
        import ast as _ast

        fn = _ast.parse(ex.src).body[0]
        bug = apply(fn, ex.actions[rng.choice(breaking)])
        acts = enumerate_actions(bug)
        if not acts:
            continue
        goal_out = outputs(ex.base)
        fixes = [outputs(run(apply(bug, a))) == goal_out for a in acts]  # ground truth, for scoring only
        n += 1
        candidates_total += len(acts)
        if not any(fixes):
            continue
        solvable += 1
        gb = batch_graphs([to_graph(bug)])
        s_x, nodes, _ = model.encode_context(gb, stack_traces([run(bug)]))  # observe the buggy program once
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
        goal = model.target(*stack_traces([ex.base]))
        order = torch.argsort(((pred - goal) ** 2).sum(-1)).tolist()
        good = sum(fixes)
        for k in ks:
            hits[k] += any(fixes[i] for i in order[:k])
            # P(at least one fix among k random picks without replacement)
            p_miss = 1.0
            for j in range(min(k, len(acts))):
                p_miss *= max(0.0, (len(acts) - good - j) / (len(acts) - j))
            random_hits[k] += 1 - p_miss
    out = {"repair_cases": n, "repair_solvable": solvable, "repair_mean_candidates": candidates_total / max(1, n)}
    for k in ks:
        out[f"repair_at_{k}"] = hits[k] / max(1, solvable)
        out[f"repair_random_at_{k}"] = random_hits[k] / max(1, solvable)
    return out
