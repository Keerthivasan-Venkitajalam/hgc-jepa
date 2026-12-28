"""The front end for contest scripts, the bugs it collected, and the exact tie arithmetic."""

import ast
import itertools
import random

import pytest
import torch

from hgcjepa.frontend import Unsupported, from_scripts, play, same_as_script
from hgcjepa.model import LatentExecutionModel
from hgcjepa.programs import SLOTS, enumerate_actions, outputs, run, source
from hgcjepa.realbugs import (
    GRID,
    INPUT_SETS,
    average_models,
    found_within,
    interval,
    load_bugs,
    make_case,
    one_edit,
    ordered,
    parse,
    random_bugs,
    summarise,
    two_edit,
)
from hgcjepa.search import search

EVEN = """a, b = map(int, input().split())
if a * b % 2 == 0:
    print("Even")
else:
    print("Odd")
"""


def body(fn) -> str:
    return "\n".join(line[4:] for line in source(fn).splitlines()[1:])


def translate(script: str) -> str:
    return body(from_scripts(script, script)[0])


def test_a_script_becomes_the_same_function():
    bug, good = from_scripts(EVEN.replace("*", "+"), EVEN)
    assert body(good) == "if x * y % 2 == 0:\n    a = 1\nelse:\n    a = 0\nreturn a"
    assert body(bug) == body(good).replace("x * y", "x + y")


def test_one_print_at_the_end_is_a_plain_return():
    assert translate("n = int(input())\nprint(n * (n - 1) // 2)") == "return x * (x - 1) // 2"


@pytest.mark.parametrize(
    ("script", "expected"),
    [
        ("a = int(input())\nb = int(input())\nprint(-a if a < b else 0)", "if x < y:\n    a = 0 - x\nelse:\n    a = 0\nreturn a"),
        (
            "n = int(input())\nif not n % 2:\n    print('-1')\n    exit()\nprint(int(n))",
            "if x % 2 == 0:\n    a = 0 - 1\nelse:\n    a = x\nreturn a",
        ),
        (
            "N,K = map(int,input().split())\ns = 0\nfor j in range(N):\n  if j % K:\n    s += j\nprint(s)",
            "a = 0\nfor i in range(x):\n    if i % y != 0:\n        a += i\nreturn a",
        ),
    ],
)
def test_rewrites(script, expected):
    assert translate(script) == expected


@pytest.mark.parametrize(
    ("script", "reason"),
    [
        ("a, b = map(int, input().split())\nif a > 1 and b > 1:\n  print(a)", "and / or"),
        ("a, b = map(int, input().split())\nprint(max(a, b))", "the function max"),
        ("a, b = map(int, input().split())\nprint(a ** b)", "the operator Pow"),
        ("a, b = map(int, input().split())\nif 1 < a < b:\n  print(a)", "a chained comparison"),
        ("a, b, c = map(int, input().split())\nprint(a)", "one or two numbers"),
        ("n = int(input())\nfor i in range(n):\n  print(i)", "printing in a loop"),
        ("n = int(input())\nprint(n)\nprint(n)", "prints more than once"),
        ("n = int(input())\nif n:\n  print('No')\nelse:\n  print(n)", "both words and numbers"),
        ("n = int(input())\nfor i in range(1, n):\n  n -= i\nprint(n)", "range with a start"),
        ("n = int(input())\nm = n + int(input())\nprint(m)", "another way"),
        ("n = int(input())\nn = n + 1", "prints nothing"),
        ("n = int(input())\nprint(n", "does not parse"),
        ("n = int(input())\na = b = c = 1\nprint(n)", "several variables"),
        ("n = int(input())\na = 1\nb = 1\nc = 1\nd = 1\ne = 1\nprint(n)", "more than four"),
    ],
)
def test_scripts_outside_the_language_are_refused_with_the_reason(script, reason):
    with pytest.raises(Unsupported, match=reason):
        from_scripts(script, script)


def test_a_word_only_the_wrong_script_prints_is_refused():
    with pytest.raises(Unsupported, match="does not print"):
        from_scripts(EVEN.replace("Even", "even"), EVEN)


def test_names_are_matched_between_the_two_scripts():
    wrong = "a, b = map(int, input().split())\nt = a\ns = t + b\nprint(t)"
    accepted = "a, b = map(int, input().split())\ns = a + b\nprint(s)"
    bug, good = from_scripts(wrong, accepted)
    assert body(bug) == "a = x\nb = a + y\nreturn a"
    assert body(good) == "b = x + y\nreturn b"  # s is b in both


def test_the_check_reads_the_script_on_its_own():
    assert play(EVEN, (3, 5)) == "Odd"
    assert play("n = int(input())\nprint(k)", (1,)) == "error"
    assert play("n = int(input())\nwhile n:\n  n += 1\nprint(n)", (1,)) == "timeout"
    assert play("n = int(input())\nif n > 2:\n  print(1)\n  exit()\nprint(0)", (3,)) == "1"
    fn = from_scripts(EVEN, EVEN)[0]
    assert same_as_script(fn, EVEN, EVEN, GRID)
    assert not same_as_script(fn, EVEN.replace("*", "+"), EVEN, GRID)


def test_every_collected_bug_is_in_the_language_and_shows():
    bugs = load_bugs()
    assert len(bugs) > 1000
    assert len({(b.problem, b.bug) for b in bugs}) == len(bugs)
    for b in bugs:
        for src in (b.bug, b.good):
            fn = parse(src)
            assert source(fn) == src
            assert {n.id for n in ast.walk(fn) if isinstance(n, ast.Name)} <= {*SLOTS, "range"}
            assert sum(isinstance(n, ast.Return) for n in ast.walk(fn)) == 1
    for b in random.Random(0).sample(bugs, 20):
        shows = [make_case(b.problem, parse(b.bug), parse(b.good), inputs) for inputs in INPUT_SETS.values()]
        assert any(shows)


def small_case():
    good = parse("def f(x, y):\n    a = x * 3\n    if a > y:\n        a = a - y\n    return a // 2")
    bug = parse("def f(x, y):\n    a = x * 3\n    if a > y:\n        a = a + y\n    return a // 2")
    return make_case("p", bug, good, INPUT_SETS["trained"])


def test_plausible_and_correct_repairs():
    case = small_case()
    acts = enumerate_actions(case.bug)
    assert case.correct <= case.plausible
    assert any(acts[i].kind == "binop" for i in case.correct)
    assert make_case("p", case.good, case.good, INPUT_SETS["trained"]) is None  # nothing is broken
    fails = parse("def f(x, y):\n    return x // y")
    assert make_case("p", case.bug, fails, INPUT_SETS["trained"]) is None  # (10, 0) has no right answer


def test_ties_are_averaged_exactly():
    groups, repairs = [[4], [0, 1, 2, 3], [5, 6]], {1, 3, 6}
    for k in range(1, 8):
        hits = correct = n = 0
        for order in itertools.permutations(groups[1]):
            for last in itertools.permutations(groups[2]):
                first = next((i for i in [4, *order, *last][:k] if i in repairs), None)
                n += 1
                hits += first is not None
                correct += first == 3
        assert found_within(groups, repairs, k) == pytest.approx(hits / n)
        assert found_within(groups, repairs, k, among={3}) == pytest.approx(correct / n)
    assert found_within(groups, set(), 7) == 0


def test_orders_cover_every_edit_and_the_tables_add_up():
    torch.manual_seed(0)
    models = {"m": LatentExecutionModel(32).eval(), "m-2": LatentExecutionModel(32).eval()}
    case = small_case()
    for method, model in (("random", None), ("ochiai", None), ("model", models["m"]), ("ochiai+model", models["m"])):
        assert sorted(itertools.chain(*ordered(method, case, model))) == list(range(len(case.actions)))
    assert len(ordered("random", case)) == 1
    rows = one_edit([case], models, ks=(1, len(case.actions)))
    assert rows[0][f"ochiai+model/m-2@{len(case.actions)}"] == 1
    mean = average_models(rows, ["m", "m-2"])[0]
    assert mean["model@1"] == (rows[0]["model/m@1"] + rows[0]["model/m-2@1"]) / 2
    table = summarise(rows, (1,), ["m", "m-2"], ("", " correct"))
    assert table["bugs"] == 1
    assert table["ochiai+model - ochiai@1"][0] == pytest.approx(table["ochiai+model@1"][0] - table["ochiai@1"][0], abs=1e-4)
    broken = random_bugs([case], INPUT_SETS["trained"])
    assert outputs(broken[0].traces) != outputs(run(case.good))
    found = two_edit([case], {"m": models["m"]}, INPUT_SETS["trained"], (5, 60), seeds=2)[0]
    assert 0 <= found["random@5"] <= found["random@60"] <= 1


def test_the_interval_draws_problems_not_bugs():
    # One problem with many identical bugs says little, however many there are.
    rows = [{"problem": "a", "v": 1.0}] * 50 + [{"problem": "b", "v": 0.0}] * 50
    mean, lo, hi = interval(rows, lambda r: r["v"])
    assert mean == 0.5
    assert (lo, hi) == (0.0, 1.0)


def test_two_edit_search_uses_the_same_number_of_runs_as_when_first_measured():
    """The counts are from the version that ordered every node's edits at once (runs/classical)."""
    bugs = {b.wrong: b for b in load_bugs()}
    for wrong, used in ((559676, (44, 30)), (560242, (44, 63))):
        bug, good = parse(bugs[wrong].bug), parse(bugs[wrong].good)
        assert tuple(search(m, bug, outputs(run(good)), 100, seed=3) for m in ("random", "ochiai")) == used
