"""The ablations over three seeds: mean and range per metric, from runs/<variant>[-seedN]/metrics.json.

python scripts/ablation_seeds.py      # prints the Markdown table used in the README
"""

import json
from pathlib import Path

RUNS = Path(__file__).resolve().parent.parent / "runs"
VARIANTS = [
    ("small", "full model"),
    ("small-no-sigreg", "no SIGReg"),
    ("small-euclidean", "Euclidean encoder"),
    ("small-code-only", "code only (no observed execution)"),
]
METRICS = [
    ("ranking_top1", "rank@1", 3),
    ("change_auc", "change AUC", 3),
    ("crash_auc", "crash AUC", 3),
    ("voe_auc", "VoE AUC", 3),
    ("eff_rank_target", "eff. rank", 1),
    ("repair_at_5", "repair@5", 3),
    ("two_step_rollout_top1", "2-step@1", 3),
]


def load(name: str) -> list[dict]:
    out = []
    for suffix in ("", "-seed1", "-seed2"):
        p = RUNS / f"{name}{suffix}" / "metrics.json"
        if p.exists():
            m = json.loads(p.read_text())
            out.append(m.get("metrics", m))
    return out


def main() -> None:
    print("| variant | seeds | " + " | ".join(label for _, label, _ in METRICS) + " |")
    print("|---|---|" + "---|" * len(METRICS))
    for name, label in VARIANTS:
        runs = load(name)
        cells = []
        for key, _, digits in METRICS:
            vals = [r[key] for r in runs]
            mean = sum(vals) / len(vals)
            cells.append(f"{mean:.{digits}f} ({min(vals):.{digits}f}–{max(vals):.{digits}f})")
        print(f"| {label} | {len(runs)} | " + " | ".join(cells) + " |")


if __name__ == "__main__":
    main()
