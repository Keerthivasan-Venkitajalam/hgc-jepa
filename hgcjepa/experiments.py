"""Runs the main model and the ablations, then writes runs/summary.md.

python -m hgcjepa.experiments                # train what is missing, then summarise
python -m hgcjepa.experiments --reevaluate   # re-score every saved model with the current evaluation
"""

from __future__ import annotations

import json
import sys

import torch

from .evaluate import evaluate
from .model import LatentExecutionModel
from .train import RUNS, dataset
from .train import main as train

SMALL = ["--programs", "1500", "--epochs", "6"]
RUNS_TO_DO = [
    ("main", ["--programs", "3000", "--epochs", "10"]),
    ("main-seed1", ["--programs", "3000", "--epochs", "10", "--seed", "1"]),
    ("small", SMALL),
    ("small-no-sigreg", [*SMALL, "--lam", "0"]),
    ("small-euclidean", [*SMALL, "--euclidean"]),
    ("small-code-only", [*SMALL, "--code-only"]),
    # Two-step latent rollout loss (weight 0.5) on two chains per training program.
    ("main-rollout", ["--programs", "3000", "--epochs", "10", "--rollouts", "2"]),
    ("main-rollout-seed1", ["--programs", "3000", "--epochs", "10", "--rollouts", "2", "--seed", "1"]),
]
COLUMNS = [
    ("ranking_top1", "rank@1"),
    ("ranking_chance_top1", "chance"),
    ("ranking_mrr", "MRR"),
    ("change_auc", "change AUC"),
    ("crash_auc", "crash AUC"),
    ("voe_auc", "VoE AUC"),
    ("eff_rank_target", "eff. rank"),
    ("repair_at_5", "repair@5"),
    ("repair_random_at_5", "random@5"),
    ("repair_at_10", "repair@10"),
    ("repair_random_at_10", "random@10"),
    ("two_step_rollout_top1", "2-step@1 (rollout)"),
    ("two_step_observed_top1", "2-step@1 (observed)"),
]


def reevaluate() -> None:
    """Re-scores every saved model on the held-out set, keeping its training history."""
    for name, _ in RUNS_TO_DO:
        path = RUNS / name / "metrics.json"
        if not path.exists():
            continue
        r = json.loads(path.read_text())
        a = r["args"]
        model = LatentExecutionModel(a["dim"], hyperbolic=not a["euclidean"], observe=not a["code_only"])
        model.load_state_dict(torch.load(RUNS / name / "model.pt", map_location="cpu", weights_only=True))
        r["metrics"] = evaluate(model, dataset(a["val_programs"], a["actions"], a["eval_seed"], rollouts=2))
        path.write_text(json.dumps(r, indent=2))
        print(name, json.dumps(r["metrics"]), flush=True)


def main() -> None:
    if "--reevaluate" in sys.argv[1:]:
        reevaluate()
    rows = []
    for name, argv in RUNS_TO_DO:
        done = RUNS / name / "metrics.json"
        if done.exists():  # resume: reuse runs that already finished
            r = json.loads(done.read_text())
            print(f"\n=== {name} (already done) ===", flush=True)
        else:
            print(f"\n=== {name} ===", flush=True)
            r = train(["--name", name, *argv])
        rows.append((name, r["metrics"], r["seconds"]))
    lines = ["| run | " + " | ".join(c[1] for c in COLUMNS) + " | time |", "|---" * (len(COLUMNS) + 2) + "|"]
    for name, m, sec in rows:
        lines.append(
            f"| {name} | "
            + " | ".join("–" if k not in m else f"{m[k]:.1f}" if k == "eff_rank_target" else f"{m[k]:.3f}" for k, _ in COLUMNS)
            + f" | {sec / 60:.1f} min |"
        )
    (RUNS / "summary.md").write_text("\n".join(lines) + "\n")
    print("\n".join(lines))
    (RUNS / "summary.json").write_text(json.dumps({n: m for n, m, _ in rows}, indent=2))


if __name__ == "__main__":
    main()
