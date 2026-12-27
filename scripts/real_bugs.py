"""Runs the plan of docs/real-bugs.md and writes runs/real/*.json.

python scripts/real_bugs.py one trained         # one-edit repair and the random-edit control, a few minutes
python scripts/real_bugs.py one positive
python scripts/real_bugs.py two trained 0 50    # two-edit search on bugs 0 to 49 of the 200, then 50 100, …
python scripts/real_bugs.py report              # the summary, from the files above
"""

import json
import random
import sys
import time
from pathlib import Path

import torch

from hgcjepa.cli import load_model
from hgcjepa.realbugs import INPUT_SETS, KS, load_bugs, make_case, one_edit, parse, random_bugs, summarise, two_edit

NAMES = ["main", "main-seed1", "main-rollout", "main-rollout-seed1"]
BUDGETS = (10, 25, 50, 100)
TWO_EDIT_BUGS, SEEDS = 200, 3
OUT = Path("runs/real")


def cases(which: str):
    made = [make_case(b.problem, parse(b.bug), parse(b.good), INPUT_SETS[which]) for b in load_bugs()]
    return [c for c in made if c]


def write(name: str, data) -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / name).write_text(json.dumps(data, indent=1) + "\n", encoding="utf-8", newline="\n")


def rounded(rows: list[dict]) -> list[dict]:
    return [{k: round(v, 4) if isinstance(v, float) else v for k, v in r.items()} for r in rows]


def main() -> None:
    torch.set_num_threads(1)
    torch.set_grad_enabled(False)
    start = time.time()
    if sys.argv[1] == "report":
        return report()
    models = {n: load_model(f"runs/{n}/model.pt")[0] for n in NAMES}
    which, inputs = sys.argv[2], INPUT_SETS[sys.argv[2]]
    all_cases = cases(which)
    print(
        f"{len(all_cases)} bugs show on the {which} inputs, {sum(bool(c.plausible) for c in all_cases)} have a one-edit repair", flush=True
    )
    if sys.argv[1] == "one":
        write(f"one-{which}.json", {"shown": len(all_cases), "rows": rounded(one_edit(all_cases, models))})
        write(f"one-{which}-control.json", {"rows": rounded(one_edit(random_bugs(all_cases, inputs), models))})
    else:
        lo, hi = int(sys.argv[3]), int(sys.argv[4])
        hard = [c for c in all_cases if not c.plausible]
        chosen = random.Random(0).sample(hard, min(TWO_EDIT_BUGS, len(hard)))[lo:hi]
        write(
            f"two-{which}-{lo:03}.json",
            {"without_one_edit_repair": len(hard), "rows": rounded(two_edit(chosen, models, inputs, BUDGETS, SEEDS))},
        )
    print(f"done in {time.time() - start:.0f} s")


def report() -> None:
    out = {}
    for path in sorted(OUT.glob("one-*.json")):
        out[path.stem] = summarise(json.loads(path.read_text())["rows"], KS, NAMES, ("", " correct"))
    for which in INPUT_SETS:
        if parts := sorted(OUT.glob(f"two-{which}-*.json")):
            out[f"two-{which}"] = summarise([r for p in parts for r in json.loads(p.read_text())["rows"]], BUDGETS, NAMES)
    write("summary.json", out)
    for name, s in out.items():
        print(f"\n{name}: {s['bugs']} bugs in {s['problems']} problems")
        for key, v in s.items():
            if isinstance(v, list) and "/" not in key:
                print(f"  {key:36} {v[0]:7.3f}  ({v[1]:.3f} to {v[2]:.3f})")


if __name__ == "__main__":
    main()
