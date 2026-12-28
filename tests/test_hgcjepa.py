import ast
import random

import torch

from hgcjepa.data import build, collate
from hgcjepa.graph import EDGE_TYPES, to_graph
from hgcjepa.hyperbolic import distance, expmap0, logmap0, mobius_add
from hgcjepa.model import LatentExecutionModel, SelectiveSSM, effective_rank, jepa_loss, sigreg
from hgcjepa.programs import Action, apply, enumerate_actions, generate, outputs, run, source, value_bucket


def parse(src: str) -> ast.FunctionDef:
    return ast.parse(src).body[0]


def test_tracing_records_lines_values_and_outcomes():
    fn = parse("def f(x, y):\n    a = x + 1\n    for i in range(2):\n        a = a * 2\n    return a // y\n")
    ok, _, div0, _ = run(fn, [(1, 1), (0, 1), (1, 0), (2, 2)])
    assert ok.outcome == "return"
    assert ok.result == 8
    assert [line for line, _ in ok.steps] == [1, 2, 3, 2, 3, 2, 4]
    assert div0.outcome == "error"
    assert div0.result == "ZeroDivisionError"


def test_runaway_loops_time_out():
    fn = parse("def f(x, y):\n    a = 0\n    while a < 10:\n        a -= 1\n    return a\n")
    assert all(t.outcome == "timeout" for t in run(fn))


def test_generation_is_deterministic_and_executable():
    a, b = generate(random.Random(7)), generate(random.Random(7))
    assert source(a) == source(b)
    assert len(run(a)) == 4


def test_actions_edit_exactly_one_thing():
    fn = parse("def f(x, y):\n    a = x + 3\n    if a < y:\n        a = 1\n    return a\n")
    acts = enumerate_actions(fn)
    kinds = {a.kind for a in acts}
    assert {"const", "binop", "cmpop", "var", "delete"} <= kinds
    for a in acts:
        edited = source(apply(fn, a))
        assert edited != source(fn)
    assert source(fn).count("+") == 1  # original untouched
    swap = next(a for a in acts if a.kind == "binop")
    assert "x + 3" not in source(apply(fn, swap))


def test_behaviour_is_compared_on_outputs():
    fn = parse("def f(x, y):\n    a = x\n    return y\n")
    delete_assign = next(a for a in enumerate_actions(fn) if a.kind == "delete")
    dead = apply(fn, delete_assign)
    assert "a = x" not in source(dead)
    assert outputs(run(dead)) == outputs(run(fn))  # deleting dead code changes nothing observable
    assert isinstance(delete_assign, Action)


def test_value_buckets():
    assert value_bucket(0) == 20
    assert value_bucket(1) == 21
    assert value_bucket(-1) == 19
    assert value_bucket(10**9) == 40
    assert value_bucket(None) == 41
    assert value_bucket("x") == 42


def test_graph_has_syntax_and_dataflow_edges():
    g = to_graph(parse("def f(x, y):\n    a = x\n    return a\n"))
    types = {EDGE_TYPES[t] for t in g.edge_type.tolist()}
    assert {"child", "parent", "flow", "flow_rev"} <= types
    assert g.edges.max() < g.num_nodes


def test_parsed_and_generated_programs_have_the_same_graph():
    # CPython's parser shares one Load object between all variable reads; looking nodes up by
    # identity gave every read in a parsed program an edge to the last Load in the program.
    for seed in range(20):
        fn = generate(random.Random(seed))
        a, b = to_graph(fn), to_graph(parse(source(fn)))
        assert a.node_type.tolist() == b.node_type.tolist()
        assert a.edges.tolist() == b.edges.tolist()
        assert a.edge_type.tolist() == b.edge_type.tolist()


def test_poincare_maps_are_inverse_and_stay_in_the_ball():
    v = torch.randn(100, 16)
    x = expmap0(v * 0.3, c=1.0)
    assert (x.norm(dim=-1) < 1).all()
    assert torch.allclose(logmap0(x, 1.0), v * 0.3, atol=1e-4)
    y = expmap0(torch.randn(100, 16) * 0.3, 1.0)
    assert torch.allclose(distance(x, y, 1.0), distance(y, x, 1.0), atol=1e-4)
    assert distance(x, x, 1.0).abs().max() < 1e-2
    assert (mobius_add(x, y, 1.0).norm(dim=-1) < 1).all()


def test_ssd_quadratic_form_equals_recurrence():
    torch.manual_seed(0)
    ssm = SelectiveSSM(32, heads=4, state=8)
    u = torch.randn(3, 17, 32)
    mask = torch.ones(3, 17, dtype=torch.bool)
    mask[1, 9:] = False
    assert torch.allclose(ssm(u, mask), ssm.forward_recurrent(u, mask), atol=1e-5)


def test_sigreg_detects_collapse():
    torch.manual_seed(0)
    gaussian = sigreg(torch.randn(512, 32))
    collapsed = sigreg(torch.ones(512, 32) * 0.5)
    low_rank = sigreg(torch.randn(512, 2) @ torch.randn(2, 32))
    assert gaussian < 0.2 * collapsed
    assert gaussian < 0.2 * low_rank
    assert effective_rank(torch.randn(512, 32)) > 25
    assert effective_rank(torch.randn(512, 2) @ torch.randn(2, 32)) < 3


def test_jepa_loss_disabled_sigreg_keeps_prediction_dtype_and_device():
    # With lam=0 the regulariser is a zero, but it must still carry the prediction's dtype and
    # device: a bare torch.zeros(()) is float32/CPU, which crashes the --lam 0 ablation on a GPU
    # and mis-types the logged sigreg value under autocast.
    pred = torch.randn(8, 16, dtype=torch.float64)
    target = torch.randn(8, 16, dtype=torch.float64)
    s_x = torch.randn(8, 16, dtype=torch.float64)
    loss, pred_loss, reg = jepa_loss(pred, target, s_x, lam=0.0)
    assert reg.dtype == pred_loss.dtype == pred.dtype == loss.dtype
    assert reg.device == pred.device == loss.device
    assert float(reg) == 0.0
    # The loss is just the prediction MSE when the regulariser is off.
    assert torch.allclose(loss, torch.nn.functional.mse_loss(pred, target))
    assert torch.allclose(pred_loss, torch.nn.functional.mse_loss(pred, target))


def test_model_trains_on_a_tiny_dataset():
    torch.manual_seed(0)
    data = build(24, 4, seed=3)
    model = LatentExecutionModel(32)
    opt = torch.optim.Adam(model.parameters(), lr=3e-3)
    b = collate(data)
    losses = []
    for _ in range(30):
        s_x, nodes, s_obs = model.encode_context(b.graphs, b.base)
        pred = model.predict(s_x, nodes, b.graphs[5], b.prog_idx, b.kind, b.node, b.new)
        loss, _, _ = jepa_loss(pred, model.target(*b.targets), s_x, 0.02, s_obs)
        opt.zero_grad()
        loss.backward()
        opt.step()
        losses.append(float(loss.detach()))
    assert pred.shape == (24 * 4, 32)
    assert losses[-1] < losses[0]


def test_two_edit_planning_ranks_one_and_two_edit_plans():
    from hgcjepa.data import stack_traces
    from hgcjepa.plan import execute, latent_beam, plan_repair

    torch.manual_seed(0)
    model = LatentExecutionModel(32).eval()
    fn = parse("def f(x, y):\n    a = x + 3\n    b = a * y\n    return b\n")
    e1 = next(a for a in enumerate_actions(fn) if a.kind == "const")
    bug = apply(fn, e1)
    goal = model.target(*stack_traces([run(fn)]))
    plans = latent_beam(model, bug, goal, beam=2)
    energies = [p.energy for p in plans]
    assert energies == sorted(energies)
    assert {len(p.edits) for p in plans} == {1, 2}
    # Every one-edit plan is there, so the inverse edit (if the action space has it) can be found.
    assert sum(len(p.edits) == 1 for p in plans) == len(enumerate_actions(bug))
    assert execute(fn, ()) == outputs(run(fn))

    ex = build(8, 8, seed=3)
    r = plan_repair(model, ex, cases=3, beam=2, ks=(1, 5), samples=20)
    assert r["plan_cases"] <= 3
    for k in (1, 5):
        assert 0 <= r[f"plan_at_{k}"] <= 1
        assert 0 <= r[f"plan_random_at_{k}"] <= 1


def test_rollout_chains_leave_one_edit_data_unchanged_and_train():
    plain = build(12, 4, seed=5)
    chained = build(12, 4, seed=5, rollouts=2)
    assert [(e.src, e.actions) for e in plain] == [(e.src, e.actions) for e in chained]
    assert all(len(e.chains) == 2 for e in chained)
    i, _graph, a2, traces = chained[0].chains[0]
    # The chain's traces are those of the program after both edits.
    fn = apply(parse(chained[0].src), chained[0].actions[i])
    assert [t.signature() for t in traces] == [t.signature() for t in run(apply(fn, a2))]

    torch.manual_seed(0)
    model = LatentExecutionModel(32)
    opt = torch.optim.Adam(model.parameters(), lr=3e-3)
    b = collate(chained)
    assert collate(plain).chain is None
    assert b.chain is not None
    losses = []
    for _ in range(30):
        s_x, nodes, _ = model.encode_context(b.graphs, b.base)
        pred = model.predict(s_x, nodes, b.graphs[5], b.prog_idx, b.kind, b.node, b.new)
        roll = torch.nn.functional.mse_loss(model.rollout(pred, b.chain), model.target(*b.chain[5]))
        opt.zero_grad()
        roll.backward()
        opt.step()
        losses.append(float(roll.detach()))
    assert model.rollout(pred, b.chain).shape == (24, 32)
    assert losses[-1] < losses[0]


def test_latent_rollout_planning_and_diversity_cap():
    from hgcjepa.data import stack_traces
    from hgcjepa.plan import Plan, diversify, latent_beam

    torch.manual_seed(0)
    model = LatentExecutionModel(32).eval()
    fn = parse("def f(x, y):\n    a = x + 3\n    b = a * y\n    return b\n")
    bug = apply(fn, next(a for a in enumerate_actions(fn) if a.kind == "const"))
    goal = model.target(*stack_traces([run(fn)]))
    observed = latent_beam(model, bug, goal, beam=2)
    rolled = latent_beam(model, bug, goal, beam=2, rollout=True)
    # Same plan space; only the two-edit energies change.
    assert sorted(map(str, (p.edits for p in observed))) == sorted(map(str, (p.edits for p in rolled)))
    one = {p.edits: p.energy for p in observed if len(p.edits) == 1}
    assert all(abs(one[p.edits] - p.energy) < 1e-5 for p in rolled if len(p.edits) == 1)
    a, b, c = (Action("const", i, 0) for i in range(3))
    plans = [Plan((a,), 0), Plan((a, b), 1), Plan((a, c), 2), Plan((b,), 3), Plan((c, a), 4)]
    assert [p.energy for p in diversify(plans, 3, max_per_first=1)] == [0, 3, 4]
    assert [p.energy for p in diversify(plans, 3, None)] == [0, 1, 2]


def test_edits_on_parsed_code_touch_one_operator():
    # CPython's parser shares one ast.Add instance between every `+`; an edit must still change only one.
    fn = parse("def f(x, y):\n    a = x + 1\n    b = a + y\n    return b\n")
    first_add = next(a for a in enumerate_actions(fn) if a.kind == "binop")
    edited = source(apply(fn, first_add))
    assert edited.count("+") == 1, edited


def test_hybrid_planner_runs_its_probes_first():
    from hgcjepa.data import stack_traces
    from hgcjepa.plan import hybrid_plans

    torch.manual_seed(0)
    model = LatentExecutionModel(32).eval()
    fn = parse("def f(x, y):\n    a = x + 3\n    b = a * y\n    return b\n")
    bug = apply(fn, next(a for a in enumerate_actions(fn) if a.kind == "const"))
    plans = hybrid_plans(model, bug, model.target(*stack_traces([run(fn)])), probe=3)
    assert all(len(p.edits) == 1 for p in plans[:3])
    rest = [p.energy for p in plans[3:]]
    assert rest == sorted(rest)
    assert {p.edits[0] for p in plans if len(p.edits) == 2} == {p.edits[0] for p in plans[:3]}
    assert sum(len(p.edits) == 1 for p in plans) == len(enumerate_actions(bug))


def test_explainer_geometry_is_faithful():
    import math

    from hgcjepa.explain import R, disk_layout, geodesic, spearman

    assert math.isclose(spearman([1, 2, 3, 4], [10, 20, 30, 45]), 1.0)
    assert math.isclose(spearman([1, 2, 3, 4], [4, 3, 2, 1]), -1.0)
    # Each point keeps its exact distance from the origin: |y| = tanh(|logmap0(y)|).
    tangent = torch.randn(30, 16) * 1.5
    points, dist = disk_layout(tangent)
    for (x, y), v, d in zip(points, tangent.norm(dim=1).tolist(), dist, strict=True):
        assert math.isclose(math.hypot(x, y), math.tanh(v), rel_tol=1e-6)
        assert math.isclose(d, 2 * v, rel_tol=1e-6)
        assert math.hypot(x, y) < 1
    # Geodesics through the origin are straight; others are arcs orthogonal to the boundary.
    assert "A" not in geodesic((0.5, 0.0), (-0.3, 0.0))
    arc = geodesic((0.5, 0.1), (-0.2, 0.6))
    assert arc.startswith(f"M{R + 10 + 0.5 * R:.1f},{R + 10 - 0.1 * R:.1f}A")


def test_explainer_page_is_self_contained():
    from hgcjepa.cli import describe, load_model, rank_repairs
    from hgcjepa.explain import explain_html
    from hgcjepa.programs import preorder

    model, _ = load_model()
    fn = parse("def f(x, y):\n    a = x + y\n    if a > 5:\n        b = a * 2\n    else:\n        b = a - 1\n    return b\n")
    bug = apply(fn, next(a for a in enumerate_actions(fn) if a.kind == "binop"))
    goal = run(fn)
    ranked = rank_repairs(model, bug, goal)
    page = explain_html(model, fn, bug, goal, ranked, describe=describe, k=5, title="t", model_note="n")
    assert page.count('class="node"') == len(preorder(bug))
    assert page.count('<circle class="fx"') + page.count('<circle class="ot"') == len(ranked)
    assert "<script src" not in page
    assert "<link" not in page
    assert "http" not in page.split("<body>")[1]


def test_node_lines_match_the_lines_traces_record():
    from hgcjepa.programs import preorder
    from hgcjepa.search import node_lines

    fn = parse("def f(x, y):\n    a = x + 1\n    if a > y:\n        a = a * 2\n    for i in range(2):\n        a -= i\n    return a\n")
    lines = node_lines(fn)
    nodes = preorder(fn)
    assert len(lines) == len(nodes)
    # Every statement sits on the line a trace reports for it, and an operator on its expression's line.
    stmt_lines = [lines[i] for i, n in enumerate(nodes) if isinstance(n, ast.stmt) and i > 0]
    assert stmt_lines == [1, 2, 3, 4, 5, 6]
    mult = next(i for i, n in enumerate(nodes) if isinstance(n, ast.Mult))
    assert lines[mult] == 3
    executed = {s[0] for t in run(fn) for s in t.steps}
    assert executed <= set(stmt_lines)


def test_ochiai_blames_lines_only_failing_tests_reach():
    from hgcjepa.search import ochiai

    # Line 3 runs only for x > 0: the inputs (3, 5) and (10, 0). Break that branch.
    fn = parse("def f(x, y):\n    a = y\n    if x > 0:\n        a = a + 100\n    return a\n")
    good = parse("def f(x, y):\n    a = y\n    if x > 0:\n        a = a + 1\n    return a\n")
    s = ochiai(run(fn), outputs(run(good)))
    assert s[3] == 1.0  # covered by exactly the failing tests
    assert s[1] < 1.0  # covered by passing tests too
    assert s[4] < 1.0
    assert ochiai(run(good), outputs(run(good))) == {}


def test_repair_search_respects_its_budget_and_finds_a_one_edit_fix():
    from hgcjepa.search import METHODS, search

    torch.manual_seed(0)
    model = LatentExecutionModel(32).eval()
    fn = parse("def f(x, y):\n    a = x + 3\n    b = a * y\n    return b\n")
    from hgcjepa.data import stack_traces

    goal = model.target(*stack_traces([run(fn)]))
    bug = apply(fn, next(a for a in enumerate_actions(fn) if a.kind == "binop"))
    n = len(enumerate_actions(bug))
    for m in METHODS:
        used = search(m, bug, outputs(run(fn)), budget=n, model=model, goal=goal, max_depth=1)
        assert used is not None, m  # exhaustive at depth 1: the fix is found
        assert 1 <= used <= n, m
        assert search(m, bug, outputs(run(fn)), budget=0, model=model, goal=goal) is None


def test_sign_test_and_wilson_interval():
    from hgcjepa.search import sign_test, wilson

    assert sign_test(0, 0) == 1.0
    assert abs(sign_test(10, 0) - 2 / 1024) < 1e-12
    assert abs(sign_test(3, 3) - 1.0) < 1e-12
    lo, hi = wilson(50, 100)
    assert 0.40 < lo < 0.41
    assert 0.59 < hi < 0.60


def test_a_loop_that_keeps_squaring_stops():
    # Without a cap on the size of numbers this fills the memory long before the step limit.
    fn = parse("def f(x, y):\n    a = 3\n    while a != 0:\n        a = a * a\n    return a\n")
    traces = run(fn)
    assert [(t.outcome, t.result) for t in traces] == [("error", "a number too large to show")] * 4
    assert len(traces[0].steps) < 60
