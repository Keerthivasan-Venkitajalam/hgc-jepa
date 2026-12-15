"""Markdown tables from runs/classical/*.json (written by scripts/classical.py)."""

import json
from pathlib import Path

ORDER = ["main", "main-seed1", "main-rollout", "main-rollout-seed1"]
LABEL = {
    "main": "main",
    "main-seed1": "main, second seed",
    "main-rollout": "main + rollout loss",
    "main-rollout-seed1": "main + rollout loss, second seed",
}
runs = {p.stem: json.loads(p.read_text()) for p in Path("runs/classical").glob("*.json")}
names = [n for n in ORDER if n in runs]


def cell(r: dict, key: str) -> str:
    v = r[key]
    return f"{v['rate']:.3f}"


def p(r: dict, key: str) -> str:
    v = r[key]
    s = f"{v['p']:.0e}" if v["p"] < 0.001 else f"{v['p']:.2f}" if v["p"] >= 0.01 else f"{v['p']:.3f}"
    return f"+{v['wins']} / −{v['losses']} (p {s})"


for part, ks in (("one_edit", (1, 5, 10, 20)), ("two_edit", (10, 25, 50, 100))):
    first = runs[names[0]][part]
    print(f"\n### {part} ({first['cases']} bugs)\n")
    print("| order | " + " | ".join(f"@{k}" for k in ks) + " |")
    print("|---|" + "---|" * len(ks))
    for m in ("random", "ochiai"):
        print(f"| {m} (no model) | " + " | ".join(f"{first[f'{m}@{k}']['rate']:.3f}" for k in ks) + " |")
    for n in names:
        r = runs[n][part]
        for m in ("model", "ochiai+model"):
            print(f"| {m}: {LABEL[n]} | " + " | ".join(cell(r, f"{m}@{k}") for k in ks) + " |")
    print()
    for n in names:
        r = runs[n][part]
        print(
            f"- {LABEL[n]}: "
            + "; ".join(
                f"{a} vs {b} @{k}: {p(r, f'{a} vs {b}@{k}')}"
                for a, b in (("model", "random"), ("model", "ochiai"), ("ochiai+model", "ochiai"))
                for k in (ks[0], ks[2])
            )
        )
    margin = max(v["hi"] - v["rate"] for k, v in first.items() if isinstance(v, dict) and "hi" in v)
    print(f"\n(largest 95% margin: ±{margin:.3f})")
