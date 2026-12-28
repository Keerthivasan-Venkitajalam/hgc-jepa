"""Command line: try the trained model, train new ones, reproduce the results.

hgcjepa demo [--seed 7] [--k 5]           break a random program, let the model propose repairs
hgcjepa repair BUGGY.py --reference GOOD.py [--k 5]
hgcjepa live [--out page.html]            the model in a web page: break a program, watch it rank every repair
hgcjepa train [train options]             same as python -m hgcjepa.train
hgcjepa experiments                       main run, second seed and ablations
hgcjepa plan-eval [--model M] [--cases 200] [--beam 8] [--rollout] [--max-per-first N] [--hybrid N]
                                          two-edit repair planning in latent space vs random plans
hgcjepa search-eval [--model M] [--programs 1500] [--two-edit 400]
                                          the model against fault localisation and fitness search, equal budgets
"""

from __future__ import annotations

import argparse
import ast
import difflib
import json
import random
import sys
import webbrowser
from dataclasses import dataclass
from importlib import resources
from pathlib import Path

import torch

from .data import stack_traces
from .graph import batch_graphs, to_graph
from .model import LatentExecutionModel
from .programs import (
    ACTION_KINDS,
    PARAMS,
    SLOTS,
    TEST_INPUTS,
    Action,
    apply,
    enumerate_actions,
    generate,
    outputs,
    run,
    source,
)


def load_model(path: str | None = None) -> tuple[LatentExecutionModel, dict]:
    """The bundled main model, or a model.pt written by `hgcjepa train` (reads metrics.json next to it)."""
    if path:
        weights = Path(path)
        meta = json.loads((weights.parent / "metrics.json").read_text())
        args = meta["args"]
        state = torch.load(weights, map_location="cpu", weights_only=True)
    else:
        pkg = resources.files("hgcjepa") / "weights"
        meta = json.loads((pkg / "main.json").read_text())
        args = meta["args"]
        with resources.as_file(pkg / "main.pt") as p:
            state = torch.load(p, map_location="cpu", weights_only=True)
    model = LatentExecutionModel(args["dim"], hyperbolic=not args["euclidean"], observe=not args["code_only"])
    model.load_state_dict(state)
    model.eval()
    return model, meta


def read_function(path: str) -> ast.FunctionDef:
    """A function f(x, y) using the toy language the model was trained on."""
    tree = ast.parse(Path(path).read_text(encoding="utf-8"))
    fns = [n for n in tree.body if isinstance(n, ast.FunctionDef)]
    if not fns:
        raise SystemExit(f"{path}: no function found")
    fn = fns[0]
    if [a.arg for a in fn.args.args] != PARAMS:
        raise SystemExit(
            f"{path}: the model knows functions of exactly ({', '.join(PARAMS)}); got ({', '.join(a.arg for a in fn.args.args)})"
        )
    names = {n.id for n in ast.walk(fn) if isinstance(n, ast.Name)} - {"range"}
    unknown = names - set(SLOTS)
    if unknown:
        raise SystemExit(f"{path}: variables must be among {', '.join(SLOTS)} (the trained vocabulary); found {', '.join(sorted(unknown))}")
    fn.name = "f"
    return fn


def describe(before: ast.FunctionDef, a: Action) -> str:
    """The changed line, before → after."""
    old = source(before).splitlines()
    new = source(apply(before, a)).splitlines()
    for tag, i1, _i2, j1, _j2 in difflib.SequenceMatcher(None, old, new).get_opcodes():
        if tag == "replace":
            return f"{old[i1].strip()}  →  {new[j1].strip()}"
        if tag == "delete":
            return f"delete  {old[i1].strip()}"
    return f"{a.kind} edit (no visible change)"


@dataclass
class Candidate:
    action: Action
    energy: float
    fixes: bool | None = None


@torch.no_grad()
def rank_repairs(model: LatentExecutionModel, bug: ast.FunctionDef, goal_traces) -> list[Candidate]:
    """Scores every single edit of `bug` by how close its predicted execution is to the goal."""
    acts = enumerate_actions(bug)
    if not acts:
        return []
    gb = batch_graphs([to_graph(bug)])
    s_x, nodes, _ = model.encode_context(gb, stack_traces([run(bug)]))
    pred = model.predict(
        s_x,
        nodes,
        gb[5],
        torch.zeros(len(acts), dtype=torch.long),
        torch.tensor([ACTION_KINDS.index(a.kind) for a in acts]),
        torch.tensor([a.node for a in acts]),
        torch.tensor([a.new for a in acts]),
    )
    goal = model.target(*stack_traces([goal_traces]))
    energy = ((pred - goal) ** 2).sum(-1).tolist()
    return sorted((Candidate(a, e) for a, e in zip(acts, energy, strict=True)), key=lambda c: c.energy)


def show_outputs(label: str, traces) -> str:
    cells = []
    for (x, y), t in zip(TEST_INPUTS, traces, strict=True):
        cells.append(f"f({x},{y})={t.result}" if t.outcome == "return" else f"f({x},{y}) {t.outcome}:{t.result or ''}".rstrip(":"))
    return f"  {label:<10} " + "  ".join(cells)


def report(model: LatentExecutionModel, bug: ast.FunctionDef, goal_traces, k: int) -> int:
    goal_out = outputs(goal_traces)
    ranked = rank_repairs(model, bug, goal_traces)
    print(show_outputs("expected", goal_traces))
    print(show_outputs("buggy", run(bug)))
    if not ranked:
        print("\nNo single edits to try.")
        return 1
    print(f"\nThe model scored {len(ranked)} possible one-node edits without running any of them.")
    print(f"Top {k}, then executed to check:\n")
    found = None
    for i, c in enumerate(ranked[:k], 1):
        c.fixes = outputs(run(apply(bug, c.action))) == goal_out
        mark = "✓ fixes it" if c.fixes else "·"
        print(f"  {i}. energy {c.energy:7.2f}  {describe(bug, c.action):<44} {mark}")
        if c.fixes and found is None:
            found = i
    total_fixes = sum(outputs(run(apply(bug, c.action))) == goal_out for c in ranked)
    print()
    if found:
        print(
            f"Repaired by suggestion #{found}. {total_fixes} of the {len(ranked)} edits would have worked; "
            f"{k} random picks would find one {chance(len(ranked), total_fixes, k):.0%} of the time."
        )
    elif total_fixes:
        best = next(i for i, c in enumerate(ranked, 1) if outputs(run(apply(bug, c.action))) == goal_out)
        print(
            f"No fix in the top {k}. The first working edit is ranked #{best} of {len(ranked)}. "
            "(Expected: at this scale, latent repair is only slightly better than chance; see the README.)"
        )
    else:
        print("No single edit restores the expected behaviour.")
    return 0


def chance(n: int, good: int, k: int) -> float:
    miss = 1.0
    for j in range(min(k, n)):
        miss *= max(0.0, (n - good - j) / (n - j))
    return 1 - miss


def cmd_demo(args) -> int:
    model, meta = load_model(args.model)
    seed = args.seed if args.seed is not None else random.randrange(10_000)
    rng = random.Random(seed)
    while True:
        fn = generate(rng)
        base = run(fn)
        if sum(t.outcome == "return" for t in base) < len(TEST_INPUTS):
            continue
        breaking = [a for a in enumerate_actions(fn) if outputs(run(apply(fn, a))) != outputs(base)]
        if breaking:
            break
    bug = apply(fn, rng.choice(breaking))
    print(f"A random program (seed {seed}, not used in training):\n")
    print("\n".join("    " + line for line in source(fn).splitlines()))
    print(f"\nOne edit breaks it:  {describe_change(fn, bug)}\n")
    code = report(model, bug, base, args.k)
    if args.html:
        write_html(args.html, model, meta, fn, bug, base, args.k, f"Latent repair, seed {seed}")
    return code


def write_html(path: str, model, meta: dict, original, bug, goal_traces, k: int, title: str) -> None:
    from .explain import explain_html
    from .model import count_parameters

    ranked = rank_repairs(model, bug, goal_traces)
    if not ranked:
        return
    a = meta.get("args", {})
    note = (
        f"Model: {count_parameters(model):,} parameters, {'Euclidean' if a.get('euclidean') else 'hyperbolic'} graph encoder, "
        f"trained on {a.get('programs', '?')} generated programs. At this scale, latent repair beats random picks only modestly "
        "(see the README's results), so expect misses."
    )
    page = explain_html(model, original, bug, goal_traces, ranked, describe=describe, k=k, title=title, model_note=note)
    Path(path).write_text(page, encoding="utf-8")
    print(f"\nWrote {path}")


def describe_change(a: ast.FunctionDef, b: ast.FunctionDef) -> str:
    old, new = source(a).splitlines(), source(b).splitlines()
    for tag, i1, _, j1, _ in difflib.SequenceMatcher(None, old, new).get_opcodes():
        if tag == "replace":
            return f"{old[i1].strip()}  →  {new[j1].strip()}"
        if tag == "delete":
            return f"deleted  {old[i1].strip()}"
    return "(no visible change)"


def cmd_repair(args) -> int:
    model, meta = load_model(args.model)
    bug = read_function(args.buggy)
    good = read_function(args.reference)
    code = report(model, bug, run(good), args.k)
    if args.html:
        write_html(args.html, model, meta, good, bug, run(good), args.k, f"Latent repair of {Path(args.buggy).name}")
    return code


def cmd_live(args) -> int:
    from .live import live_html

    out = Path(args.out)
    out.write_text(live_html(*load_model(args.model), film=args.film), encoding="utf-8", newline="\n")
    print(f"Wrote {out} ({out.stat().st_size / 1e6:.1f} MB, {'needs its film next to it' if args.film else 'works offline'})")
    if args.open:
        webbrowser.open(out.resolve().as_uri())
    return 0


def cmd_plan_eval(argv: list[str]) -> int:
    from .plan import plan_repair
    from .train import dataset

    ap = argparse.ArgumentParser(prog="hgcjepa plan-eval")
    ap.add_argument("--model", help="model.pt (default: the bundled main model)")
    ap.add_argument("--cases", type=int, default=200)
    ap.add_argument("--beam", type=int, default=8)
    ap.add_argument("--samples", type=int, default=300, help="random plans executed per case to estimate the random baseline")
    ap.add_argument("--eval-seed", type=int, default=777_777, help="held-out test set seed (the one in the README)")
    ap.add_argument(
        "--rollout", action="store_true", help="second step conditions on the first step's predicted execution (latent rollout)"
    )
    ap.add_argument("--max-per-first", type=int, help="at most this many executed plans may share a first edit")
    ap.add_argument(
        "--hybrid", type=int, metavar="N", help="run the N best first edits for real and plan second steps from their executions"
    )
    args = ap.parse_args(argv)
    model, _ = load_model(args.model)
    data = dataset(400, 8, args.eval_seed)
    result = plan_repair(
        model,
        data,
        cases=args.cases,
        beam=args.beam,
        samples=args.samples,
        rollout=args.rollout,
        max_per_first=args.max_per_first,
        hybrid=args.hybrid,
    )
    print(json.dumps(result, indent=2))
    return 0


def cmd_search_eval(argv: list[str]) -> int:
    from .search import one_edit_ranking, two_edit_search
    from .train import dataset

    ap = argparse.ArgumentParser(prog="hgcjepa search-eval")
    ap.add_argument("--model", help="model.pt (default: the bundled main model)")
    ap.add_argument("--programs", type=int, default=1500, help="fresh held-out programs (one single-edit bug each)")
    ap.add_argument("--two-edit", type=int, default=400, help="two-edit bugs for the search comparison (0 to skip)")
    ap.add_argument("--data-seed", type=int, default=424_242, help="the held-out set in the README")
    args = ap.parse_args(argv)
    model, _ = load_model(args.model)
    data = dataset(args.programs, 8, args.data_seed)
    result = {"one_edit": one_edit_ranking(model, data, ks=(1, 5, 10, 20))}
    if args.two_edit:
        result["two_edit"] = two_edit_search(model, data, cases=args.two_edit, budgets=(10, 25, 50, 100))
    print(json.dumps(result, indent=2))
    return 0


def main(argv: list[str] | None = None) -> int:
    argv = sys.argv[1:] if argv is None else argv
    if argv[:1] == ["train"]:
        from .train import main as train

        train(argv[1:])
        return 0
    if argv[:1] == ["experiments"]:
        from .experiments import main as experiments

        experiments()
        return 0
    if argv[:1] == ["plan-eval"]:
        return cmd_plan_eval(argv[1:])
    if argv[:1] == ["search-eval"]:
        return cmd_search_eval(argv[1:])
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser(prog="hgcjepa", description="Latent execution world model: plan code edits without running them.")
    sub = ap.add_subparsers(dest="cmd", required=True)
    d = sub.add_parser("demo", help="break a random program and let the model propose repairs")
    d.add_argument("--seed", type=int, help="pick the program (default: random; the seed is printed)")
    d.add_argument("--k", type=int, default=5)
    d.add_argument("--model", help="model.pt from `hgcjepa train` (default: the bundled main model)")
    d.add_argument("--html", metavar="PATH", help="also write an interactive page: ranking, energies and the Poincaré-disk view")
    r = sub.add_parser("repair", help=f"rank one-edit repairs of a function f({', '.join(PARAMS)}) toward a reference")
    r.add_argument("buggy")
    r.add_argument("--reference", required=True, help="a correct version; its behaviour on the test inputs is the goal")
    r.add_argument("--k", type=int, default=5)
    r.add_argument("--model")
    r.add_argument("--html", metavar="PATH", help="also write an interactive page (see demo --html)")
    v = sub.add_parser("live", help="write the model as a self-contained web page and open it")
    v.add_argument("--out", default="hgcjepa-live.html", metavar="PATH")
    v.add_argument("--model", help="model.pt from `hgcjepa train` (default: the bundled main model)")
    v.add_argument("--film", metavar="NAME", help="also show NAME.mp4, NAME.jpg and NAME.vtt, which must lie next to the page")
    v.add_argument("--no-open", dest="open", action="store_false", help="only write the file")
    sub.add_parser("train", help="train a model (see `hgcjepa train --help`)")
    sub.add_parser("experiments", help="main run, second seed and ablations")
    sub.add_parser("plan-eval", help="two-edit repair planning in latent space vs random plans (see `hgcjepa plan-eval --help`)")
    sub.add_parser("search-eval", help="the model against fault localisation and fitness search (see `hgcjepa search-eval --help`)")
    args = ap.parse_args(argv)
    return {"demo": cmd_demo, "repair": cmd_repair, "live": cmd_live}[args.cmd](args)


if __name__ == "__main__":
    raise SystemExit(main())
