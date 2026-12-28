"""Draws the README figures as SVG, in light and dark variants.

    python scripts/figures.py          # reads runs/summary.json, writes docs/*.svg

Standard library only. The numbers come from the saved run metrics, so the
figures cannot drift from the tables.
"""

from __future__ import annotations

import json
from html import escape
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DOCS = ROOT / "docs"
FONT = "system-ui, -apple-system, 'Segoe UI', Inter, Roboto, sans-serif"
MONO = "ui-monospace, 'SF Mono', 'JetBrains Mono', Menlo, Consolas, monospace"

THEMES = {
    "light": {
        "ink": "#1d1d1f",
        "ink2": "#6e6e73",
        "grid": "#e7e7e7",
        "axis": "#c2c2c2",
        "surface": "#ffffff",
        "series": "#257de0",
        "box": "#f5f5f7",
        "boxline": "#d9d9de",
        "module": "#eaf2fd",
        "moduleline": "#9cc3f2",
        "goal": "#fff1e8",
        "goalline": "#f7b48f",
        "arrow": "#8e8e93",
    },
    "dark": {
        "ink": "#f5f5f7",
        "ink2": "#9c9c9c",
        "grid": "#303030",
        "axis": "#474747",
        "surface": "#191919",
        "series": "#338ced",
        "box": "#1f1f22",
        "boxline": "#3a3a3f",
        "module": "#132539",
        "moduleline": "#2c5f96",
        "goal": "#33200f",
        "goalline": "#9c5426",
        "arrow": "#8e8e93",
    },
}


def text(x, y, s, *, size=13, fill="ink", weight=400, anchor="start", t=None, mono=False, opacity=None):
    color = t[fill] if t and fill in t else fill
    extra = f' opacity="{opacity}"' if opacity else ""
    return (
        f'<text x="{x:.1f}" y="{y:.1f}" font-family="{MONO if mono else FONT}" font-size="{size}" '
        f'font-weight="{weight}" fill="{color}" text-anchor="{anchor}"{extra}>{escape(s)}</text>'
    )


def svg(width, height, body, title, desc):
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width} {height}" width="{width}" height="{height}" '
        f'role="img" aria-labelledby="t d"><title id="t">{escape(title)}</title><desc id="d">{escape(desc)}</desc>{body}</svg>\n'
    )


def line(x1, y1, x2, y2, color, width=1.0, extra=""):
    return f'<line x1="{x1:.1f}" y1="{y1:.1f}" x2="{x2:.1f}" y2="{y2:.1f}" stroke="{color}" stroke-width="{width}"{extra}/>'


def circle(cx, cy, r, fill, stroke=None, width=2):
    ring = f' stroke="{stroke}" stroke-width="{width}"' if stroke else ""
    return f'<circle cx="{cx:.1f}" cy="{cy:.1f}" r="{r}" fill="{fill}"{ring}/>'


def bar(x0, y, x1, h, color):
    """Horizontal bar, square at the baseline (x0), 4px rounded data end."""
    r = min(4, (x1 - x0) / 2, h / 2)
    return (
        f'<path d="M{x0:.1f},{y:.1f} H{x1 - r:.1f} A{r},{r} 0 0 1 {x1:.1f},{y + r:.1f} V{y + h - r:.1f} '
        f'A{r},{r} 0 0 1 {x1 - r:.1f},{y + h:.1f} H{x0:.1f} Z" fill="{color}"/>'
    )


# --------------------------------------------------------------------------- results


ROWS = [
    ("Flags impossible executions", "voe_auc", 0.5, "AUC"),
    ("Predicts that an edit will crash", "crash_auc", 0.5, "AUC"),
    ("Predicts whether behaviour changes", "change_auc", 0.5, "AUC"),
    ("Fixes the bug within its top 10 edits", "repair_at_10", "repair_random_at_10", "rate"),
    ("Fixes the bug within its top 5 edits", "repair_at_5", "repair_random_at_5", "rate"),
    ("Picks the right execution first", "ranking_top1", "ranking_chance_top1", "rate"),
]


def results_chart(m: dict, t: dict) -> str:
    """Dumbbell: the main model (filled dot) against chance (ring), one shared 0–1 axis."""
    W, left, right, top, row = 880, 300, 56, 92, 46
    H = top + row * len(ROWS) + 58
    x = lambda v: left + v * (W - left - right)  # noqa: E731
    out = [
        text(0, 22, "The main model against chance", size=17, weight=650, t=t),
        text(0, 44, "Held-out test set: 400 programs × 8 edits, one seed. All six measures run from 0 to 1.", size=12.5, fill="ink2", t=t),
    ]
    # legend
    lx = 0
    out.append(f'<circle cx="{lx + 6}" cy="66" r="5" fill="{t["series"]}"/>')
    out.append(text(lx + 18, 70.5, "Model", size=12.5, fill="ink2", t=t))
    out.append(f'<circle cx="{lx + 80}" cy="66" r="4.5" fill="{t["surface"]}" stroke="{t["ink2"]}" stroke-width="2"/>')
    out.append(text(lx + 92, 70.5, "Chance, or random picks", size=12.5, fill="ink2", t=t))
    # grid and axis
    plot_bottom = top + row * len(ROWS) - 14
    for v in (0, 0.25, 0.5, 0.75, 1):
        gx = x(v)
        out.append(line(gx, top - 14, gx, plot_bottom, t["grid"] if v else t["axis"]))
        out.append(text(gx, plot_bottom + 18, f"{v:g}", size=11.5, fill="ink2", anchor="middle", t=t))
    for i, (label, key, base, _kind) in enumerate(ROWS):
        cy = top + i * row + 8
        model = m[key]
        chance = base if isinstance(base, float) else m[base]
        out.append(text(left - 16, cy + 4.5, label, size=13, anchor="end", t=t))
        out.append(line(x(chance), cy, x(model), cy, t["series"], 2, ' stroke-opacity="0.35" stroke-linecap="round"'))
        out.append(circle(x(chance), cy, 4.5, t["surface"], t["ink2"]))
        out.append(circle(x(model), cy, 7, t["surface"]))  # 2px surface ring
        out.append(circle(x(model), cy, 5, t["series"]))
        out.append(text(x(model) + 12, cy + 4.5, f"{model:.2f}", size=12.5, weight=600, t=t))
    desc = "; ".join(f"{label}: model {m[k]:.3f}, chance {(b if isinstance(b, float) else m[b]):.3f}" for label, k, b, _ in ROWS)
    return svg(W, H, "".join(out), "The main model against chance", desc)


# --------------------------------------------------------------------------- ablations

RUNS = [
    ("main", "Main (3,000 programs)"),
    ("small", "Small (1,500 programs)"),
    ("small-euclidean", "Small, Euclidean encoder"),
    ("small-code-only", "Small, code only"),
    ("small-no-sigreg", "Small, no SIGReg"),
]
FACETS = [
    ("voe_auc", "Flags impossible executions", 0.5),
    ("two_step_rollout_top1", "Two edits ahead, rank@1", "two_step_chance_top1"),
    ("ranking_top1", "Right execution first", "ranking_chance_top1"),
]


def ablation_chart(s: dict, t: dict) -> str:
    """Small multiples: one facet per measure, one bar per run, chance as a dashed reference line."""
    W, label_w, gap, top, row = 880, 168, 26, 86, 30
    facet_w = (W - label_w - gap * (len(FACETS) - 1)) / len(FACETS)
    H = top + row * len(RUNS) + 34
    out = [
        text(0, 22, "What each part contributes", size=17, weight=650, t=t),
        text(0, 44, "Each bar is one trained model on the same held-out set. Dashed line: chance.", size=12.5, fill="ink2", t=t),
    ]
    for i, (_, name) in enumerate(RUNS):
        out.append(text(label_w - 14, top + i * row + 15, name, size=12.5, anchor="end", t=t))
    for f, (key, title, base) in enumerate(FACETS):
        fx = label_w + f * (facet_w + gap)
        scale = lambda v, fx=fx: fx + v * (facet_w - 40)  # noqa: E731 - room for the tip label
        out.append(text(fx, top - 16, title, size=12.5, weight=600, t=t))
        bottom = top + row * len(RUNS) - 4
        out.append(f'<line x1="{fx:.1f}" y1="{top - 6}" x2="{fx:.1f}" y2="{bottom}" stroke="{t["axis"]}" stroke-width="1"/>')
        for i, (run, _) in enumerate(RUNS):
            v = s[run][key]
            y = top + i * row + 4
            out.append(bar(fx, y, max(fx + 2, scale(v)), 14, t["series"]))
            out.append(text(scale(v) + 6, y + 11.5, f"{v:.2f}", size=11.5, fill="ink2", t=t))
        chance = base if isinstance(base, float) else s["main"][base]
        cx = scale(chance)
        out.append(line(cx, top - 6, cx, bottom, t["ink2"], 1.5, ' stroke-dasharray="6 4"'))
        out.append(text(cx, bottom + 16, f"chance {chance:.2f}", size=11, fill="ink2", anchor="middle", t=t))
    desc = "; ".join(f"{name}: " + ", ".join(f"{title} {s[run][key]:.3f}" for key, title, _ in FACETS) for run, name in RUNS)
    return svg(W, H, "".join(out), "What each part contributes", desc)


# --------------------------------------------------------------------------- architecture


def architecture(t: dict) -> str:
    W, H = 960, 470
    out = []
    defs = (
        f'<defs><marker id="a" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">'
        f'<path d="M0,0 L10,5 L0,10 z" fill="{t["arrow"]}"/></marker></defs>'
    )
    out.append(defs)

    def box(x, y, w, h, title, sub, kind):
        fill, line = {"in": (t["box"], t["boxline"]), "mod": (t["module"], t["moduleline"]), "goal": (t["goal"], t["goalline"])}[kind]
        out.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="12" fill="{fill}" stroke="{line}" stroke-width="1"/>')
        out.append(text(x + 14, y + 25, title, size=13.5, weight=650, t=t))
        for j, line_text in enumerate(sub):
            out.append(text(x + 14, y + 44 + j * 16, line_text, size=11.5, fill="ink2", t=t))

    def pill(cx, cy, label):
        w = 14 + 8.2 * len(label)
        ring = f'fill="{t["surface"]}" stroke="{t["ink2"]}" stroke-width="1.2"'
        out.append(f'<rect x="{cx - w / 2:.1f}" y="{cy - 13}" width="{w:.1f}" height="26" rx="13" {ring}/>')
        out.append(text(cx, cy + 4.5, label, size=12.5, weight=600, anchor="middle", mono=True, t=t))
        return w

    def arrow(d):
        out.append(f'<path d="{d}" fill="none" stroke="{t["arrow"]}" stroke-width="1.5" marker-end="url(#a)"/>')

    # inputs
    box(20, 30, 210, 76, "Program f(x, y)", ["AST as a typed graph:", "syntax + data-flow edges"], "in")
    box(20, 130, 210, 76, "Observed execution", ["lines and variable values", "on four test inputs"], "in")
    box(20, 250, 210, 76, "Edit", ["kind · node · new token", "e.g.  +  →  −"], "in")
    box(20, 360, 210, 76, "Execution after the edit", ["the training target,", "run for real"], "in")
    # encoders
    box(272, 30, 200, 76, "Graph encoder", ["HGCN on the Poincaré ball", "(hyperbolic)"], "mod")
    box(272, 130, 200, 76, "Trace encoder", ["selective state-space model", "(Mamba-2 SSD form)"], "mod")
    box(272, 250, 200, 76, "Action encoder", ["edit kind + the edited", "node's state"], "mod")
    box(272, 360, 200, 76, "Trace encoder", ["the same weights", "as above"], "mod")
    for y in (68, 168, 288, 398):
        arrow(f"M230,{y} H268")
    # latents
    pill(530, 68, "s_code")
    pill(530, 168, "s_obs")
    pill(530, 288, "a")
    pill(530, 398, "s_y")
    for y in (68, 168, 288, 398):
        arrow(f"M472,{y} H{503 if y != 288 else 516}")
    # fuse -> s_x
    out.append(f'<circle cx="632" cy="118" r="15" fill="{t["module"]}" stroke="{t["moduleline"]}" stroke-width="1"/>')
    out.append(text(632, 122.5, "+", size=15, weight=600, anchor="middle", t=t))
    arrow("M558,68 H600 Q616,68 620,96")
    arrow("M558,168 H600 Q616,168 620,140")
    pill(712, 118, "s_x")
    arrow("M647,118 H688")
    out.append(text(667, 108, "fuse", size=11, fill="ink2", anchor="middle", t=t))
    # predictor
    box(752, 200, 188, 64, "Predictor", ["MLP: (s_x, a) → ŝ_y"], "mod")
    arrow("M736,118 H820 Q846,118 846,140 V196")
    arrow("M544,288 H620 Q640,288 640,268 V246 Q640,232 660,232 H748")
    pill(846, 306, "ŝ_y")
    arrow("M846,264 V291")
    # energy
    box(752, 352, 188, 84, "Energy", ["‖ŝ_y − s_y‖²", "low = compatible future"], "goal")
    arrow("M846,320 V348")
    arrow("M548,398 H748")
    # loss caption
    caption = "Training: MSE(ŝ_y, s_y) + λ·SIGReg on every embedding. No EMA target network, no stop-gradient."
    out.append(text(20, 462, caption, size=12, fill="ink2", t=t))
    desc = (
        "A program's typed AST graph goes through a hyperbolic graph encoder (s_code) and its observed execution through a selective "
        "state-space trace encoder (s_obs); they are fused into the context state s_x. An edit goes through an action encoder (a). "
        "The predictor maps (s_x, a) to a predicted next state, compared with the real post-edit execution encoded by the same trace "
        "encoder (s_y); the energy is their squared distance."
    )
    return svg(W, H, "".join(out), "H-GC-JEPA architecture", desc)


# --------------------------------------------------------------------------- classical repair


CLASSICAL = (
    ("one_edit", (1, 5, 10, 20), "One-edit bugs: fixed within k tries", "k"),
    ("two_edit", (10, 25, 50, 100), "Two-edit bugs: fixed within B runs", "B"),
)


def tries_chart(runs: list[dict], t: dict, parts, title: str, below: str, ymax: float) -> str:
    """Two small multiples: share of bugs fixed against the number of tries or executions allowed.
    Learned orders are bands over the trained models (min to max)."""
    W, H, top, bottom, gap = 880, 420, 128, 60, 70
    pw = (W - gap - 40 - 36) / 2
    colors = {"random": t["ink2"], "ochiai": t["ink"], "model": t["goalline"], "ochiai+model": t["series"]}
    names = {"random": "random", "ochiai": "Ochiai", "model": "model alone", "ochiai+model": "Ochiai + model"}
    out = [
        text(0, 22, title, size=17, weight=650, t=t),
        text(
            0,
            44,
            below,
            size=12.5,
            fill="ink2",
            t=t,
        ),
    ]
    lx = 0
    for m in ("ochiai+model", "ochiai", "model", "random"):
        out.append(line(lx, 66, lx + 18, 66, colors[m], 2.5, ' stroke-dasharray="4 3"' if m == "random" else ""))
        out.append(text(lx + 24, 70.5, names[m], size=12.5, fill="ink2", t=t))
        lx += 34 + 7.2 * len(names[m])
    for pi, (part, ks, heading, unit) in enumerate(parts):
        x0 = 40 + pi * (pw + gap)
        x = lambda i: x0 + i * pw / (len(ks) - 1)  # noqa: E731,B023
        y = lambda v: top + (1 - v / ymax) * (H - top - bottom)  # noqa: E731
        out.append(text(x0, top - 18, heading, size=13, weight=600, t=t))
        for v in (v / 10 for v in range(0, int(10 * ymax) + 1, 2)):
            out.append(line(x0, y(v), x0 + pw, y(v), t["grid"] if v else t["axis"]))
            out.append(text(x0 - 8, y(v) + 4, f"{v:.1f}", size=11, fill="ink2", anchor="end", t=t))
        for i, k in enumerate(ks):
            label = f"{unit} = {k}" if i == 0 else str(k)
            out.append(text(x(i), H - bottom + 18, label, size=11, fill="ink2", anchor="middle", t=t))
        for m in ("random", "ochiai", "model", "ochiai+model"):
            vals = [[r[part][f"{m}@{k}"]["rate"] for k in ks] for r in runs]
            lo = [min(v[i] for v in vals) for i in range(len(ks))]
            hi = [max(v[i] for v in vals) for i in range(len(ks))]
            mid = [sum(v[i] for v in vals) / len(vals) for i in range(len(ks))]
            if m in ("model", "ochiai+model"):
                upper = " ".join(f"{x(i):.1f},{y(hi[i]):.1f}" for i in range(len(ks)))
                lower = " ".join(f"{x(i):.1f},{y(lo[i]):.1f}" for i in reversed(range(len(ks))))
                band = f"{upper} {lower}"
                out.append(f'<polygon points="{band}" fill="{colors[m]}" fill-opacity="0.18"/>')
            pts = " ".join(f"{x(i):.1f},{y(mid[i]):.1f}" for i in range(len(ks)))
            dash = ' stroke-dasharray="4 3"' if m == "random" else ""
            out.append(f'<polyline points="{pts}" fill="none" stroke="{colors[m]}" stroke-width="2.5" stroke-linejoin="round"{dash}/>')
            out.extend(circle(x(i), y(mid[i]), 3, colors[m]) for i in range(len(ks)))
        last = len(ks) - 1
        best = sum(r[part][f"ochiai+model@{ks[last]}"]["rate"] for r in runs) / len(runs)
        out.append(text(x(last) - 4, y(best) - 10, f"{best:.2f}", size=12, weight=650, anchor="end", t=t, fill=colors["ochiai+model"]))
    desc = "; ".join(
        f"{part} {m} at {k}: " + ", ".join(f"{r[part][f'{m}@{k}']['rate']:.3f}" for r in runs)
        for part, ks, _, _ in parts
        for m in ("random", "ochiai", "model", "ochiai+model")
        for k in (ks[0], ks[-1])
    )
    return svg(W, H, "".join(out), title, desc)


def classical_chart(runs: list[dict], t: dict) -> str:
    below = f"Equal execution budgets on 1,500 fresh held-out programs. Bands span {len(runs)} trained models."
    return tries_chart(runs, t, CLASSICAL, "The model against classical fault localisation", below, 0.7)


def real_chart(s: dict, t: dict) -> str:
    """The same picture for bugs people made and for random edits of the same programs."""
    real, control = s["one-trained"], s["control-trained"]
    models = sorted({k.split("/")[1].split("@")[0] for k in real if k.startswith("model/") and " " not in k})
    ks = (1, 5, 10, 20)
    rate = lambda d, m, n, k: {"rate": d[f"{m}@{k}" if m in ("random", "ochiai") else f"{m}/{n}@{k}"][0]}  # noqa: E731
    runs = [
        {
            name: {f"{m}@{k}": rate(d, m, n, k) for m in ("random", "ochiai", "model", "ochiai+model") for k in ks}
            for name, d in (("real", real), ("control", control))
        }
        for n in models
    ]
    parts = (
        ("real", ks, f"{real['bugs']:,} mistakes people made: fixed within k tries", "k"),
        ("control", ks, f"The same programs, {control['bugs']:,} random edits", "k"),
    )
    below = f"Small contest programs from {real['problems']} problems, one edit to repair. Bands span {len(models)} trained models."
    return tries_chart(runs, t, parts, "Real bugs", below, 0.85)


def main() -> None:
    summary = json.loads((ROOT / "runs" / "summary.json").read_text())
    DOCS.mkdir(exist_ok=True)
    classical = [json.loads(p.read_text()) for p in sorted((ROOT / "runs" / "classical").glob("*.json"))]
    real = json.loads((ROOT / "runs" / "real" / "summary.json").read_text())
    for mode, t in THEMES.items():
        (DOCS / f"real-{mode}.svg").write_text(real_chart(real, t), encoding="utf-8")
        (DOCS / f"results-{mode}.svg").write_text(results_chart(summary["main"], t), encoding="utf-8")
        (DOCS / f"ablations-{mode}.svg").write_text(ablation_chart(summary, t), encoding="utf-8")
        (DOCS / f"architecture-{mode}.svg").write_text(architecture(t), encoding="utf-8")
        if classical:
            (DOCS / f"classical-{mode}.svg").write_text(classical_chart(classical, t), encoding="utf-8")
    print(f"wrote {len(THEMES) * (4 + bool(classical))} figures to {DOCS}")


if __name__ == "__main__":
    main()
