"""Train and evaluate the latent execution model.

python -m hgcjepa.train                      # main run
python -m hgcjepa.train --lam 0 --name no-sigreg
python -m hgcjepa.train --euclidean --name euclidean
"""

from __future__ import annotations

import argparse
import json
import os
import random
import time
from pathlib import Path

import torch

from .data import build, collate
from .evaluate import evaluate
from .model import LatentExecutionModel, count_parameters, effective_rank, jepa_loss

# Datasets, weights and metrics go here: $HGCJEPA_RUNS, else ./runs in the current directory.
RUNS = Path(os.environ.get("HGCJEPA_RUNS", "runs")).resolve()


def dataset(n: int, actions: int, seed: int, rollouts: int = 0):
    RUNS.mkdir(exist_ok=True)
    path = RUNS / (f"data-{n}-{actions}-{seed}.pt" if rollouts == 0 else f"data-{n}-{actions}-{seed}-r{rollouts}.pt")
    if path.exists():
        return torch.load(path, weights_only=False)
    data = build(n, actions, seed, rollouts)
    torch.save(data, path)
    return data


def main(argv=None) -> dict:
    ap = argparse.ArgumentParser()
    ap.add_argument("--name", default="main")
    ap.add_argument("--programs", type=int, default=3000)
    ap.add_argument("--val-programs", type=int, default=400)
    ap.add_argument("--eval-seed", type=int, default=777_777, help="dataset seed for the reported metrics (999999 was used for tuning)")
    ap.add_argument("--actions", type=int, default=8)
    ap.add_argument("--epochs", type=int, default=10)
    ap.add_argument("--batch", type=int, default=32)
    ap.add_argument("--lr", type=float, default=1e-3)
    ap.add_argument("--lam", type=float, default=0.02, help="SIGReg weight (0 disables it)")
    ap.add_argument("--euclidean", action="store_true", help="flat instead of hyperbolic graph encoder")
    ap.add_argument("--code-only", action="store_true", help="context from the code graph only, no observed execution")
    ap.add_argument("--rollouts", type=int, default=0, help="two-edit chains per training program for the rollout loss")
    ap.add_argument("--rollout-weight", type=float, default=0.5, help="weight of the two-step latent rollout loss")
    ap.add_argument("--dim", type=int, default=64)
    ap.add_argument("--seed", type=int, default=0)
    args = ap.parse_args(argv)

    torch.manual_seed(args.seed)
    random.seed(args.seed)
    t0 = time.time()
    train = dataset(args.programs, args.actions, seed=1000 + args.seed, rollouts=args.rollouts)
    # Held-out chains are drawn from a separate random stream: the one-edit test data is unchanged.
    val = dataset(args.val_programs, args.actions, seed=args.eval_seed, rollouts=2)
    print(f"data: {len(train)} train / {len(val)} held-out programs x {args.actions} edits ({time.time() - t0:.1f}s)")

    model = LatentExecutionModel(args.dim, hyperbolic=not args.euclidean, observe=not args.code_only)
    print(
        f"model: {count_parameters(model):,} parameters, "
        f"{'Euclidean' if args.euclidean else 'hyperbolic'} context encoder, lambda={args.lam}"
    )
    opt = torch.optim.AdamW(model.parameters(), lr=args.lr, weight_decay=0.01)
    steps = args.epochs * ((len(train) + args.batch - 1) // args.batch)
    sched = torch.optim.lr_scheduler.OneCycleLR(opt, max_lr=args.lr, total_steps=steps, pct_start=0.1)

    history = []
    for epoch in range(args.epochs):
        model.train()
        order = list(range(len(train)))
        random.shuffle(order)
        tot = pred_tot = reg_tot = roll_tot = 0.0
        nb = 0
        last_tgt = None
        for i in range(0, len(order), args.batch):
            b = collate([train[j] for j in order[i : i + args.batch]])
            s_x, nodes, s_obs = model.encode_context(b.graphs, b.base)
            pred = model.predict(s_x, nodes, b.graphs[5], b.prog_idx, b.kind, b.node, b.new)
            tgt = model.target(*b.targets)
            loss, pl, reg = jepa_loss(pred, tgt, s_x, args.lam, s_obs)
            if b.chain is not None and args.rollout_weight > 0:
                # Two-step latent rollout: the second edit is predicted from the first step's
                # *prediction*, never from an execution, and trained end to end (TD-JEPA style).
                roll = torch.nn.functional.mse_loss(model.rollout(pred, b.chain), model.target(*b.chain[5]))
                loss = loss + args.rollout_weight * roll
                roll_tot += float(roll.detach())
            opt.zero_grad()
            loss.backward()
            torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
            opt.step()
            sched.step()
            tot += float(loss.detach())
            pred_tot += float(pl)
            reg_tot += float(reg)
            nb += 1
            last_tgt = tgt.detach()
        rank = effective_rank(last_tgt)
        history.append(
            {
                "epoch": epoch + 1,
                "loss": tot / nb,
                "pred": pred_tot / nb,
                "rollout": roll_tot / nb,
                "sigreg": reg_tot / nb,
                "eff_rank": rank,
            }
        )
        print(
            f"epoch {epoch + 1:2d}  loss {tot / nb:.4f}  pred {pred_tot / nb:.4f}  rollout {roll_tot / nb:.4f}  sigreg {reg_tot / nb:.3f}  "
            f"eff.rank {rank:.1f}/{args.dim}  ({time.time() - t0:.0f}s)"
        )

    metrics = evaluate(model, val)
    out_dir = RUNS / args.name
    out_dir.mkdir(parents=True, exist_ok=True)
    torch.save(model.state_dict(), out_dir / "model.pt")
    result = {"args": vars(args), "history": history, "metrics": metrics, "seconds": time.time() - t0}
    (out_dir / "metrics.json").write_text(json.dumps(result, indent=2))
    print(json.dumps(metrics, indent=2))
    return result


if __name__ == "__main__":
    main()
