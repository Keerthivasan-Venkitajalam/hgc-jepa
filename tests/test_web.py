"""The browser port must be the same model on the same language, not a lookalike.

Python (CPython's own tracer, ast and PyTorch) is the reference; Node runs the port on the same
programs. Skipped where Node is not installed.
"""

import ast
import json
import random
import re
import shutil
import subprocess
from pathlib import Path

import pytest
import torch

from hgcjepa.cli import load_model, rank_repairs
from hgcjepa.data import stack_traces
from hgcjepa.graph import batch_graphs, to_graph
from hgcjepa.live import live_html, pack_weights
from hgcjepa.programs import apply, enumerate_actions, generate, outputs, run, source
from hgcjepa.realbugs import Case, found_within, load_bugs, ordered
from hgcjepa.search import METHODS, node_lines, ochiai

ROOT = Path(__file__).resolve().parent.parent
NODE = shutil.which("node")
needs_node = pytest.mark.skipif(NODE is None, reason="Node.js is not installed")

# Shapes the generator never makes but a person at the keyboard will.
HANDWRITTEN = [
    """def f(x, y):
    for i in range(x):
        for i in range(2):
            a = i * (y - (x + 1)) % 3
        if i >= 1:
            while a < 4:
                a += 2
        elif x != y:
            b = 100000000000000000000 * x
        else:
            a -= b
    return a + b""",
    """def f(x, y):
    a = x // y - (x - y) - x * (y // 2) // 3
    for i in range(0 - 3):
        a = 0
    while x > 0:
        x -= 3
        y = y % 5 + x
    return a * y - i""",
    """def f(x, y):
    if x <= y:
        pass
    b = x
    for i in range(4):
        b = b * b + 7
    while b == b:
        b = b % 1000 - 5
    return b""",
    """def f(x, y):
    while y != 0:
        y = y * y
    return x""",
]


def parse(text: str) -> ast.FunctionDef:
    return ast.parse(text).body[0]


def as_text(trace) -> dict:
    result = None if trace.result is None else str(trace.result)
    return {"steps": [[line, *values] for line, values in trace.steps], "outcome": trace.outcome, "result": result}


@pytest.fixture(scope="module")
def port(tmp_path_factory):
    """(model in double precision, the program pairs, what the port computed for them)."""
    model, _ = load_model()
    layout, weights = pack_weights(model)
    path: Path = tmp_path_factory.mktemp("web") / "weights.bin"
    path.write_bytes(weights)
    rng = random.Random(20_26)
    pairs = []
    while len(pairs) < 30:
        good = generate(rng)
        pairs.append((source(apply(good, rng.choice(enumerate_actions(good)))), source(good)))
    pairs += [(bug, pairs[0][1]) for bug in HANDWRITTEN]
    pairs += [(b.bug, b.good) for b in rng.sample([b for b in load_bugs() if b.repairs], 30)]
    job = {"layout": layout, "weights": str(path), "generated": 300, "cases": [{"bug": b, "good": g} for b, g in pairs]}
    script = Path(__file__).with_name("web_parity.mjs")
    out = subprocess.run([NODE, str(script)], input=json.dumps(job), capture_output=True, text=True, encoding="utf-8", timeout=300)
    assert out.returncode == 0, out.stderr
    return model.double(), pairs, json.loads(out.stdout)


@needs_node
def test_port_has_every_weight(port):
    model, _, js = port
    assert js["parameters"] == sum(p.numel() for p in model.parameters())


@needs_node
def test_port_parses_prints_traces_and_edits_like_python(port):
    _, pairs, js = port
    for (bug, _), got in zip(pairs, js["results"], strict=True):
        fn = parse(bug)
        assert got["source"] == source(fn)
        assert got["traces"] == [as_text(t) for t in run(fn)], bug
        acts = enumerate_actions(fn)
        assert [tuple(a) for a in got["actions"]] == [(a.kind, a.node, a.new) for a in acts]
        edited = [apply(fn, a) for a in acts]
        assert got["edited"] == [source(e) for e in edited]
        assert got["outputs"] == ["|".join(f"{t.outcome}:{'null' if t.result is None else t.result}" for t in run(e)) for e in edited]


@needs_node
def test_port_builds_the_same_graph(port):
    _, pairs, js = port
    for (bug, _), got in zip(pairs, js["results"], strict=True):
        g = to_graph(parse(bug))
        assert got["graph"]["types"] == g.node_type.tolist()
        assert got["graph"]["tokens"] == g.token.tolist()
        edges = sorted(zip(g.edge_type.tolist(), *g.edges.tolist(), strict=True))
        assert sorted(tuple(e) for e in got["graph"]["edges"]) == edges


@needs_node
@torch.no_grad()
def test_port_computes_the_same_numbers_as_pytorch(port):
    model, pairs, js = port
    for (bug, good), got in zip(pairs, js["results"], strict=True):
        fn = parse(bug)
        state, nodes, _ = model.encode_context(batch_graphs([to_graph(fn)]), stack_traces([run(fn)]))
        torch.testing.assert_close(torch.tensor(got["nodes"], dtype=torch.double), nodes, rtol=1e-8, atol=1e-8)
        torch.testing.assert_close(torch.tensor(got["state"], dtype=torch.double), state[0], rtol=1e-8, atol=1e-8)
        ranked = {(c.action.kind, c.action.node, c.action.new): c.energy for c in rank_repairs(model, fn, run(parse(good)))}
        energies = torch.tensor([ranked[tuple(a)] for a in got["actions"]], dtype=torch.double)
        torch.testing.assert_close(torch.tensor(got["energies"], dtype=torch.double), energies, rtol=1e-7, atol=1e-7)


@needs_node
def test_port_orders_the_changes_as_the_study_does(port):
    model, pairs, js = port
    for (bug, good), got in zip(pairs, js["results"], strict=True):
        fn, traces, goal = parse(bug), run(parse(bug)), run(parse(good))
        lines, actions = node_lines(fn), enumerate_actions(fn)
        assert got["lines"] == lines
        suspicion, wanted = ochiai(traces, outputs(goal)), outputs(goal)
        right = [sum(a == b for a, b in zip(outputs(run(apply(fn, a))), wanted, strict=True)) for a in actions]
        ranked = {tuple(a): (s, r) for a, s, r in got["ranked"]}
        for a, r in zip(actions, right, strict=True):
            assert ranked[a.kind, a.node, a.new] == (pytest.approx(suspicion.get(lines[a.node], 0.0)), r)
        fixes = {i for i, r in enumerate(right) if r == len(wanted)}
        case = Case("", fn, parse(good), traces, goal, wanted, actions, fixes, fixes)
        for method, found in zip(METHODS, sorted_like(METHODS, got["found"]), strict=True):
            groups = ordered(method, case, model)
            assert found == pytest.approx([found_within(groups, fixes, k) for k in (1, 5, 10, 20)], abs=1e-9), (method, bug)
        assert got["tries"] == (pytest.approx((len(actions) + 1) / (len(fixes) + 1)) if fixes else None)


def sorted_like(methods, found):
    """The port lists its orders as blind, network, lines, both."""
    port = dict(zip(("random", "model", "ochiai", "ochiai+model"), found, strict=True))
    return [port[m] for m in methods]


def test_every_task_text_belongs_to_a_real_bug():
    tasks = re.findall(r"^  (p\d{5}):", (ROOT / "hgcjepa" / "web" / "tasks.js").read_text(encoding="utf-8"), re.M)
    assert len(tasks) == len(set(tasks)) >= 30
    assert set(tasks) <= {b.problem for b in load_bugs() if b.repairs}


@needs_node
def test_programs_made_in_the_browser_run_the_same_in_python(port):
    _, _, js = port
    for p in js["generated"]:
        fn = parse(p["source"])
        assert source(fn) == p["source"] == p["roundTrip"]
        assert p["traces"] == [as_text(t) for t in run(fn)], p["source"]


@pytest.fixture(scope="module")
def page() -> str:
    return live_html(*load_model())


def test_live_page_is_self_contained(page):
    assert not re.search(r"/\*(STYLE|FONTS|DATA|ENGINE|SCRIPT)\*/", page)
    assert not re.search(r"^(import|export) ", page, flags=re.M)
    # The policy lets it load nothing from the network, and it refers to nothing there.
    assert "default-src 'none'" in page
    assert not re.search(r"""src=["']|url\((?!data:)|@import|fetch\(|XMLHttpRequest""", page)
    links = re.findall(r"""<(\w+)[^>]*\shref=["']([^"']+)""", page)
    assert all(tag == "a" or to.startswith("data:") for tag, to in links)  # nothing loads by itself
    assert page.count("@font-face") == 4


def test_live_page_shows_the_film_only_when_asked(page):
    assert not re.search(r"<video|FILM|media-src", page)
    with_film = live_html(*load_model(), film="film")
    assert re.findall(r'(?:src|poster)="([^"]+)"', with_film) == ["film.mp4", "film.jpg", "film.vtt"]
    assert "media-src 'self'" in with_film


@needs_node
def test_live_page_scripts_parse(page, tmp_path):
    # The modules are joined into one scope, so two of them using one name would break the page.
    engine = re.search(r'id="engine">(.*?)</script>', page, re.S)[1]
    script = re.search(r'<script type="module">(.*?)</script>', page, re.S)[1]
    for name, code in {"engine.mjs": engine, "script.mjs": script}.items():
        (tmp_path / name).write_text(code, encoding="utf-8")
        out = subprocess.run([NODE, "--check", str(tmp_path / name)], capture_output=True, text=True, encoding="utf-8")
        assert out.returncode == 0, out.stderr


def test_live_page_refuses_models_it_does_not_implement():
    with pytest.raises(ValueError, match="main model only"):
        live_html(None, {"args": {"euclidean": True}})
