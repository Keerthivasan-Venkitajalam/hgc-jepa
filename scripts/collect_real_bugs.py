"""Collects the real bugs of docs/real-bugs.md into hgcjepa/bugs/contest.json.

    python scripts/collect_real_bugs.py            # about half an hour, 510 small requests

Reads RunBugRun's pairs of a rejected and an accepted submission (built from Project CodeNet,
CDLA-Permissive-2.0) through the Hugging Face dataset viewer's query API, keeps the ones
`frontend.py` can translate, checks every translation against the script it came from, and
stores the translated programs. No submitted code is run: the check interprets it.
"""

import ast
import collections
import json
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import warnings
from pathlib import Path

from hgcjepa.frontend import Unsupported, from_scripts, same_as_script
from hgcjepa.programs import outputs, run, source
from hgcjepa.realbugs import GRID, INPUT_SETS, make_case

API = "https://datasets-server.huggingface.co/filter"
ROW = [
    "_,_=map(int%input().split())%",
    "_, _ = map(int%input().split())%",
    "_,_ = map(int%input().split())%",
    "_, _=map(int%input().split())%",
]
LINES = ["_=int(input())%print%", "_ = int(input())%print%"]
# Python scripts that start by reading two integers from a line, or one integer.
QUERIES = [" OR ".join(f"\"buggy_code\" LIKE '{p}'" for p in patterns) for patterns in (ROW, LINES)]
LONGEST = 1500
KNOWN_CALLS = {"int", "input", "map", "print", "range", "max", "min", "abs", "exit", "quit", "split", "strip"}
BEYOND = (ast.Subscript, ast.List, ast.ListComp, ast.GeneratorExp, ast.Import, ast.ImportFrom, ast.FunctionDef, ast.Lambda)
BEYOND += (ast.Dict, ast.Set, ast.Try, ast.JoinedStr, ast.Starred, ast.Div)


def page(where: str, offset: int) -> dict:
    query = {
        "dataset": "ASSERT-KTH/RunBugRun-Final",
        "config": "default",
        "split": "train",
        "where": where,
        "offset": offset,
        "length": 100,
    }
    for attempt in range(12):
        try:
            with urllib.request.urlopen(f"{API}?{urllib.parse.urlencode(query)}", timeout=90) as r:
                return json.load(r)
        except (urllib.error.URLError, TimeoutError):  # noqa: PERF203
            time.sleep(10 * (attempt + 1))
    raise SystemExit("the query API does not answer")


def rows():
    seen = set()
    for condition in QUERIES:
        offset, total = 0, 1
        while offset < total:
            got = page(f"\"language\"='python' AND ({condition})", offset)
            total = got["num_rows_total"]
            offset += 100
            for row in (r["row"] for r in got["rows"]):
                ids = row["buggy_submission_id"], row["fixed_submission_id"]
                if ids not in seen:
                    seen.add(ids)
                    yield {
                        "problem": row["problem_id"],
                        "wrong": ids[0],
                        "accepted": ids[1],
                        "buggy": row["buggy_code"],
                        "fixed": row["fixed_code"],
                    }
            time.sleep(0.3)


def only_integers(code: str) -> bool:
    """A first look: no lists, text operations, fractions, functions or imports."""
    try:
        tree = ast.parse(code)
    except (SyntaxError, ValueError):
        return False
    for n in ast.walk(tree):
        if isinstance(n, BEYOND) or (isinstance(n, ast.Constant) and isinstance(n.value, (float, bytes, complex))):
            return False
        if isinstance(n, ast.Call) and getattr(n.func, "id", getattr(n.func, "attr", "")) not in KNOWN_CALLS:
            return False
    return len(code) <= LONGEST


def collect(found) -> dict:
    warnings.simplefilter("ignore", SyntaxWarning)
    refused = collections.Counter()
    bugs: dict[tuple[str, str], dict] = {}
    for r in sorted(found, key=lambda r: (r["problem"], r["wrong"], r["accepted"])):
        if not (only_integers(r["buggy"]) and only_integers(r["fixed"])):
            refused["uses lists, text, fractions, functions or imports, or is long"] += 1
            continue
        try:
            bug, good = from_scripts(r["buggy"], r["fixed"])
        except Unsupported as e:
            refused[str(e)] += 1
            continue
        shows = {}
        for name, inputs in INPUT_SETS.items():
            goal = run(good, inputs)
            shows[name] = all(t.outcome == "return" for t in goal) and outputs(run(bug, inputs)) != outputs(goal)
        if not any(shows.values()):
            refused["the bug does not show, or the accepted script fails, on both sets of inputs"] += 1
        elif (r["problem"], source(bug)) in bugs:
            refused["the same mistake in the same program as another person's"] += 1
        else:
            tried = [*INPUT_SETS["trained"], *INPUT_SETS["positive"], *GRID]
            for fn, script in ((bug, r["buggy"]), (good, r["fixed"])):
                assert same_as_script(fn, script, r["fixed"], tried), (r, source(fn))
            ids = {k: r[k] for k in ("problem", "wrong", "accepted")}
            case = make_case(r["problem"], bug, good, INPUT_SETS["trained"])
            repairs = len(case.plausible) if case else 0
            bugs[r["problem"], source(bug)] = {**ids, "bug": source(bug), "good": source(good), "repairs": repairs}
    return {"refused": dict(refused.most_common()), "bugs": list(bugs.values())}


def as_text(data: dict) -> str:
    """JSON with one bug per line."""
    head = json.dumps({k: v for k, v in data.items() if k != "bugs"}, indent=1, ensure_ascii=False).removesuffix("\n}")
    return f'{head},\n "bugs": [\n' + ",\n".join(f"  {json.dumps(b)}" for b in data["bugs"]) + "\n ]\n}\n"


if __name__ == "__main__":
    # A file of rows saved earlier can stand in for the API.
    found = [json.loads(line) for line in Path(sys.argv[1]).read_text(encoding="utf-8").splitlines()] if len(sys.argv) > 1 else list(rows())
    out = collect(found)
    header = {
        "source": "Project CodeNet through RunBugRun (huggingface.co/datasets/ASSERT-KTH/RunBugRun-Final)",
        "licence": "CDLA-Permissive-2.0, see CDLA-Permissive-2.0.txt; translated to the toy language by hgcjepa/frontend.py",
        "read": len(found),
    }
    path = Path("hgcjepa/bugs/contest.json")
    path.write_text(as_text(header | out), encoding="utf-8", newline="\n")
    print(f"{len(found)} pairs read, {len(out['bugs'])} bugs in {len({b['problem'] for b in out['bugs']})} problems")
    for reason, n in out["refused"].items():
        print(f"{n:7}  {reason}")
