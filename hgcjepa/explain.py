"""A self-contained HTML page that shows one latent repair step by step.

    hgcjepa demo --html repair.html

The page has the program and the edit that broke it, the model's energy for
every candidate repair (with the edits that really fix the bug, found by
running all of them, marked), and the program's syntax tree as the graph
encoder places it on the Poincaré disk.

The disk keeps each node's hyperbolic distance from the origin exactly; only
the direction is a 2-D projection (principal components of the tangent
vectors). Parent-child edges are drawn as hyperbolic geodesics: arcs that meet
the boundary circle at right angles.
"""

from __future__ import annotations

import ast
import json
import math
from html import escape
from importlib import resources
from string import Template

import torch

from .data import stack_traces
from .graph import batch_graphs, to_graph
from .model import LatentExecutionModel
from .programs import TEST_INPUTS, apply, outputs, preorder, run, source

R = 210  # disk radius in px
DEPTH_CLASSES = 5


def _tree(fn: ast.FunctionDef):
    """Depth and parent of every node, in the encoder's pre-order."""
    nodes = preorder(fn)
    index = {id(n): i for i, n in enumerate(nodes)}
    depth = [0] * len(nodes)
    parent = [-1] * len(nodes)
    for i, n in enumerate(nodes):
        for c in ast.iter_child_nodes(n):
            j = index[id(c)]
            parent[j], depth[j] = i, depth[i] + 1
    return nodes, depth, parent


def _label(n: ast.AST) -> str:
    name = type(n).__name__
    if isinstance(n, ast.Name):
        return f"{name} {n.id}"
    if isinstance(n, ast.Constant):
        return f"{name} {n.value!r}"
    if isinstance(n, ast.arg):
        return f"arg {n.arg}"
    return name


def _snippet(n: ast.AST) -> str:
    try:
        text = ast.unparse(n) if isinstance(n, (ast.stmt, ast.expr)) else ""
    except Exception:  # an unprintable node just gets no snippet
        text = ""
    text = " ".join(text.split())
    return text if len(text) <= 60 else text[:57] + "…"


def _ranks(xs: list[float]) -> list[float]:
    order = sorted(range(len(xs)), key=xs.__getitem__)
    ranks = [0.0] * len(xs)
    i = 0
    while i < len(order):
        j = i
        while j + 1 < len(order) and xs[order[j + 1]] == xs[order[i]]:
            j += 1
        for k in range(i, j + 1):
            ranks[order[k]] = (i + j) / 2
        i = j + 1
    return ranks


def spearman(a: list[float], b: list[float]) -> float:
    ra, rb = _ranks(a), _ranks(b)
    n = len(a)
    ma, mb = sum(ra) / n, sum(rb) / n
    cov = sum((x - ma) * (y - mb) for x, y in zip(ra, rb, strict=True))
    va = math.sqrt(sum((x - ma) ** 2 for x in ra))
    vb = math.sqrt(sum((y - mb) ** 2 for y in rb))
    return cov / (va * vb) if va and vb else float("nan")


def disk_layout(tangent: torch.Tensor) -> tuple[list[tuple[float, float]], list[float]]:
    """2-D Poincaré-disk points with each node's exact hyperbolic distance from the origin."""
    norms = tangent.norm(dim=1)
    centred = tangent - tangent.mean(0, keepdim=True)
    _, _, v = torch.linalg.svd(centred, full_matrices=False)
    planar = tangent @ v[:2].T  # direction only
    points, dist = [], []
    for p, n in zip(planar.tolist(), norms.tolist(), strict=True):
        length = math.hypot(*p) or 1.0
        r = math.tanh(n)  # c = 1: ‖logmap0(y)‖ = artanh(‖y‖), so ‖y‖ = tanh(‖v‖)
        points.append((p[0] / length * r, p[1] / length * r))
        dist.append(2 * n)  # d(0, y) = 2·artanh(‖y‖)
    return points, dist


def geodesic(p: tuple[float, float], q: tuple[float, float]) -> str:
    """SVG path for the hyperbolic geodesic between two points of the unit disk (screen coordinates)."""
    sx = lambda pt: (R + 10 + pt[0] * R, R + 10 - pt[1] * R)  # noqa: E731
    (x1, y1), (x2, y2) = sx(p), sx(q)
    det = 4 * (p[0] * q[1] - p[1] * q[0])
    if abs(det) < 1e-6:  # through the origin: a straight diameter segment
        return f"M{x1:.1f},{y1:.1f}L{x2:.1f},{y2:.1f}"
    # Centre c of the orthogonal circle: 2c·p = |p|²+1 and 2c·q = |q|²+1.
    a1, b1, c1 = 2 * p[0], 2 * p[1], p[0] ** 2 + p[1] ** 2 + 1
    a2, b2, c2 = 2 * q[0], 2 * q[1], q[0] ** 2 + q[1] ** 2 + 1
    cx = (c1 * b2 - c2 * b1) / (a1 * b2 - a2 * b1)
    cy = (a1 * c2 - a2 * c1) / (a1 * b2 - a2 * b1)
    radius = math.sqrt(max(cx * cx + cy * cy - 1, 1e-12)) * R
    if radius > 50 * R:
        return f"M{x1:.1f},{y1:.1f}L{x2:.1f},{y2:.1f}"
    ccx, ccy = sx((cx, cy))
    cross = (x1 - ccx) * (y2 - ccy) - (y1 - ccy) * (x2 - ccx)
    return f"M{x1:.1f},{y1:.1f}A{radius:.1f},{radius:.1f} 0 0 {1 if cross > 0 else 0} {x2:.1f},{y2:.1f}"


@torch.no_grad()
def explain_html(
    model: LatentExecutionModel,
    original: ast.FunctionDef,
    bug: ast.FunctionDef,
    goal_traces,
    ranked,
    *,
    describe,
    k: int,
    title: str,
    model_note: str,
) -> str:
    goal = outputs(goal_traces)
    buggy_traces = run(bug)
    fixes = [outputs(run(apply(bug, c.action))) == goal for c in ranked]
    first_fix = next((i for i, f in enumerate(fixes) if f), None)
    good = sum(fixes)

    # Node states of the buggy program, as the context encoder sees them.
    gb = batch_graphs([to_graph(bug)])
    _, tangent, _ = model.encode_context(gb, stack_traces([buggy_traces]))
    nodes, depth, parent = _tree(bug)
    points, dist = disk_layout(tangent)
    rho = spearman([float(d) for d in depth], dist)

    # --- verdict
    if first_fix is not None and first_fix < k:
        verdict = f"Repaired by suggestion #{first_fix + 1}"
    elif first_fix is not None:
        verdict = f"No fix in the top {k}: the first one is ranked #{first_fix + 1}"
    else:
        verdict = "No single edit restores this program"
    p_random = 1.0
    for j in range(min(k, len(ranked))):
        p_random *= max(0.0, (len(ranked) - good - j) / (len(ranked) - j))
    lede = (
        f"The model scored all {len(ranked)} one-node edits of the broken program without running any of them. "
        f"Running them all shows {good} {'fixes' if good != 1 else 'fix'}; {k} random picks would find one "
        f"{1 - p_random:.0%} of the time."
    )

    # --- program with the broken line marked
    old, new = source(original).splitlines(), source(bug).splitlines()
    changed = next((i for i, (a, b) in enumerate(zip(old, new, strict=False)) if a != b), None)
    if changed is None and len(new) != len(old):
        changed = min(len(new), len(old)) - 1
    code_rows = []
    for i, line in enumerate(new):
        cls = ' class="hit"' if i == changed else ""
        code_rows.append(f'<div{cls}><span class="no">{i + 1}</span><code>{escape(line) or " "}</code></div>')
        if i == changed and i < len(old):
            code_rows.append(f'<div class="was"><span class="no"></span><code>{escape(old[i])}</code></div>')
    io_rows = "".join(
        f"<tr><td><code>f{escape(str(args))}</code></td><td>{escape(_out(g))}</td>"
        f'<td class="{"" if _out(g) == _out(b) else "bad"}">{escape(_out(b))}</td></tr>'
        for args, g, b in zip(TEST_INPUTS, goal_traces, buggy_traces, strict=True)
    )

    # --- strip chart of all candidate energies, on a log scale (they span orders of magnitude)
    energies = [c.energy for c in ranked]
    lo, hi = min(energies), max(energies)
    llo, lhi = math.log(max(lo, 1e-9)), math.log(max(hi, 1e-9))
    span = (lhi - llo) or 1.0
    W, H, pad = 640, 96, 14
    ex = lambda e: pad + (math.log(max(e, 1e-9)) - llo) / span * (W - 2 * pad)  # noqa: E731
    marks = []
    for i, (c, f) in enumerate(zip(ranked, fixes, strict=True)):
        jitter = ((i * 37) % 23 - 11) * 1.4
        tip = escape(f"#{i + 1} · energy {c.energy:.2f} · {describe(bug, c.action)}{' · fixes it' if f else ''}")
        cls = "fx" if f else "ot"
        r = 5 if f else 3.2
        marks.append(
            f'<circle class="{cls}" cx="{ex(c.energy):.1f}" cy="{H / 2 + jitter:.1f}" r="{r}" '
            f'data-node="{c.action.node}" data-tip="{tip}"/>'
        )
    k_edge = ex(ranked[min(k, len(ranked)) - 1].energy) + 4
    marks_svg = "".join(sorted(marks, key=lambda m: 'class="fx"' in m))  # fixes drawn on top
    strip = (
        f'<svg viewBox="0 0 {W} {H + 26}" class="strip" role="img" '
        'aria-label="Energy of every candidate edit; lower is a closer predicted match">'
        f'<rect x="{pad - 6}" y="6" width="{max(0.0, k_edge - pad + 6):.1f}" height="{H - 12}" rx="8" class="topk"/>'
        f'<line x1="{pad}" y1="{H}" x2="{W - pad}" y2="{H}" class="axis"/>'
        f"{marks_svg}"
        f'<text x="{pad}" y="{H + 18}" class="tick">{lo:.2f} · closer to the goal</text>'
        f'<text x="{W - pad}" y="{H + 18}" class="tick" text-anchor="end">{hi:.2f} · energy, log scale</text>'
        f'<text x="{pad}" y="20" class="tick">top {k}</text></svg>'
    )
    top_rows = "".join(
        f'<li data-node="{c.action.node}"><span class="rk">{i + 1}</span><code>{escape(describe(bug, c.action))}</code>'
        f'<span class="en">{c.energy:.2f}</span><span class="ok">{"✓ fixes it" if f else ""}</span></li>'
        for i, (c, f) in enumerate(zip(ranked[:k], fixes[:k], strict=True))
    )

    # --- Poincaré disk
    edges = "".join(f'<path d="{geodesic(points[parent[i]], points[i])}" class="edge"/>' for i in range(len(nodes)) if parent[i] >= 0)
    dots = []
    for i, n in enumerate(nodes):
        x, y = R + 10 + points[i][0] * R, R + 10 - points[i][1] * R
        tip = escape(f"{_label(n)} · depth {depth[i]} · distance {dist[i]:.2f}" + (f" · {_snippet(n)}" if _snippet(n) else ""))
        cls = f"d{min(max(depth[i] - 1, 0), DEPTH_CLASSES - 1)}"
        dots.append(
            f'<g class="node" id="n{i}" data-tip="{tip}"><circle r="11" cx="{x:.1f}" cy="{y:.1f}" class="hit"/>'
            f'<circle r="4.5" cx="{x:.1f}" cy="{y:.1f}" class="{cls}"/></g>'
        )
    disk = (
        f'<svg viewBox="0 0 {2 * R + 20} {2 * R + 20}" class="disk" role="img" aria-label="Syntax tree nodes on the Poincaré disk">'
        f'<circle cx="{R + 10}" cy="{R + 10}" r="{R}" class="ball"/>'
        f'<circle cx="{R + 10}" cy="{R + 10}" r="{R * math.tanh(1):.1f}" class="ring"/>'
        f'<circle cx="{R + 10}" cy="{R + 10}" r="{R * math.tanh(2):.1f}" class="ring"/>'
        f"{edges}{''.join(dots)}</svg>"
    )
    legend = "".join(f'<span><i class="d{i}"></i>{label}</span>' for i, label in enumerate(["depth ≤ 1", "2", "3", "4", "≥ 5"]))
    stats = json.dumps({"nodes": len(nodes), "spearman_depth_distance": round(rho, 3)})

    page = Template(resources.files("hgcjepa").joinpath("explain.html").read_text(encoding="utf-8"))
    return page.substitute(
        title=escape(title),
        verdict=escape(verdict),
        lede=escape(lede),
        code="".join(code_rows),
        io=io_rows,
        strip=strip,
        top=top_rows,
        k=k,
        disk=disk,
        legend=legend,
        rho=f"{rho:+.2f}",
        n=len(nodes),
        note=escape(model_note),
        stats=stats,
    )


def _out(t) -> str:
    return str(t.result) if t.outcome == "return" else f"{t.outcome}: {t.result}"
