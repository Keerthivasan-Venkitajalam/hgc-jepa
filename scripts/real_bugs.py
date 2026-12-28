"""Runs the plan of docs/real-bugs.md. One line per bug goes to runs/real/*.jsonl as soon as it is
known; a run stops by itself after 15 minutes, and the same command goes on where it stopped.

    python scripts/real_bugs.py one trained       # one-edit repair, and the control with random edits
    python scripts/real_bugs.py one positive
    python scripts/real_bugs.py two trained       # two-edit search on 200 bugs no single edit repairs
    python scripts/real_bugs.py goal trained      # added later: the model with the goal of an unrelated bug
    python scripts/real_bugs.py report            # writes runs/real/summary.json and prints it
"""

import json
import random
import sys
import time
from pathlib import Path

import torch

from hgcjepa.cli import load_model
from hgcjepa.programs import run
from hgcjepa.realbugs import INPUT_SETS, KS, load_bugs, make_case, one_edit, parse, random_bugs, summarise, two_edit

NAMES = ["main", "main-seed1", "main-rollout", "main-rollout-seed1"]
BUDGETS = (10, 25, 50, 100)
TWO_EDIT_BUGS, SEEDS = 200, 3
OUT = Path("runs/real")
MINUTES = 15


def lines(path: Path) -> list[dict]:
    return [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines()] if path.exists() else []


def pack(row: dict, ks, ends) -> dict:
    """One row with the rates of each order as a list, to keep the files small."""
    orders = {k.partition("@")[0] for k in row if "@" in k}
    plain = {k: v for k, v in row.items() if "@" not in k and k != "bug"}
    return plain | {m: [round(row[f"{m}@{k}{end}"], 4) for end in ends for k in ks] for m in sorted(orders)}


def unpack(row: dict, ks, ends) -> dict:
    out = {}
    for key, v in row.items():
        if isinstance(v, list):
            out |= dict(zip((f"{key}@{k}{end}" for end in ends for k in ks), v, strict=True))
        else:
            out[key] = v
    return out


def main() -> None:
    torch.set_num_threads(1)  # the tensors are tiny: more threads only wait for each other
    torch.set_grad_enabled(False)
    if sys.argv[1] == "report":
        return report()
    kind, which = sys.argv[1:3]
    models = {n: load_model(f"runs/{n}/model.pt")[0] for n in NAMES}
    inputs, bugs = INPUT_SETS[which], load_bugs()
    path = OUT / f"{kind}-{which}.jsonl"
    todo = list(range(len(bugs)))
    if kind == "two":
        one = lines(OUT / f"one-{which}.jsonl")
        assert len(one) == len(bugs), "finish the one-edit run first"
        hard = sorted(r["bug"] for r in one if r["shows"] and not r["plausible"])
        todo = random.Random(0).sample(hard, min(TWO_EDIT_BUGS, len(hard)))
    if kind == "goal":
        todo = [i for i in todo if bugs[i].repairs]
    done = {r["bug"] for r in lines(path)}
    OUT.mkdir(parents=True, exist_ok=True)
    start = time.time()
    with path.open("a", encoding="utf-8", newline="\n") as out:
        for i in todo:
            if i in done:
                continue
            if time.time() - start > MINUTES * 60:
                return print(f"stopped at {len(done)} of {len(todo)}; run again to go on")
            case = make_case(bugs[i].problem, parse(bugs[i].bug), parse(bugs[i].good), inputs)
            row: dict = {"bug": i, "shows": case is not None}
            if case and kind == "one":
                row |= {"problem": case.problem, "edits": len(case.actions), "plausible": len(case.plausible), "correct": len(case.correct)}
                if case.plausible:
                    row |= pack(one_edit([case], models)[0], KS, ("", " correct"))
                if control := random_bugs([case], inputs, seed=i):
                    row["control"] = pack(one_edit(control, models)[0], KS, ("", " correct"))
            elif case and kind == "goal":
                other = random.Random(i).choice([b for b in bugs if b.repairs and b.problem != case.problem])
                row |= pack(one_edit([case], models, goal_traces=run(parse(other.good), inputs))[0], KS, ("", " correct"))
            elif case:
                row |= pack(two_edit([case], models, inputs, BUDGETS, SEEDS)[0], BUDGETS, ("",))
            out.write(json.dumps(row) + "\n")
            out.flush()
            done.add(i)
            if len(done) % 100 == 0:
                print(f"{len(done)} of {len(todo)}, {time.time() - start:.0f} s", flush=True)
    print(f"done, {time.time() - start:.0f} s")


def report() -> None:
    out: dict = {}
    for which in INPUT_SETS:
        ends = ("", " correct")
        if one := [r for r in lines(OUT / f"one-{which}.jsonl") if r["shows"]]:
            repairable = [unpack(r, KS, ends) for r in one if r["plausible"]]
            out[f"one-{which}"] = {"shown": len(one)} | summarise(repairable, KS, NAMES, ends)
            out[f"control-{which}"] = summarise([unpack(r["control"], KS, ends) for r in one if "control" in r], KS, NAMES, ends)
        if goal := lines(OUT / f"goal-{which}.jsonl"):
            out[f"goal-{which}"] = summarise([unpack(r, KS, ends) for r in goal], KS, NAMES, ends)
        if two := lines(OUT / f"two-{which}.jsonl"):
            out[f"two-{which}"] = summarise([unpack(r, BUDGETS, ("",)) for r in two], BUDGETS, NAMES)
    (OUT / "summary.json").write_text(json.dumps(out, indent=1) + "\n", encoding="utf-8", newline="\n")
    for name, s in out.items():
        print(f"\n{name}: " + ", ".join(f"{k} {v}" for k, v in s.items() if not isinstance(v, list)))
        for key, v in s.items():
            if isinstance(v, list) and "/" not in key:
                print(f"  {key:36} {v[0]:7.3f}  ({v[1]:.3f} to {v[2]:.3f})")


if __name__ == "__main__":
    main()
