"""The trained model as one self-contained web page.

    hgcjepa live                 writes hgcjepa-live.html and opens it

The page runs the real network in the browser: `web/lang.js` is the toy language (programs.py and
graph.py), `web/model.js` the forward pass (model.py), `web/engine.js` the orders of repair (cli.py,
search.py, realbugs.py), `web/tasks.js` what the real programs were meant to do, and `web/app.js`
the page. This module only packs the weights and the real mistakes next to them. Nothing is loaded
from the network, so the file works offline.
"""

from __future__ import annotations

import base64
import json
import re
import sys
from array import array
from importlib import resources

from .model import LatentExecutionModel
from .realbugs import load_bugs

ENGINE = ["lang.js", "model.js", "engine.js"]  # also runs in background threads
FONTS = [
    ("Inter", 400, "inter-400"),
    ("Inter", 600, "inter-600"),
    ("Inter Tight", 700, "inter-tight-700"),
    ("JetBrains Mono", 400, "jetbrains-mono-400"),
]


def pack_weights(model: LatentExecutionModel) -> tuple[list[tuple[str, int]], bytes]:
    """[(name, length)…] and every weight as little-endian float32, in that order."""
    layout, parts = [], []
    for name, w in model.state_dict().items():
        layout.append((name, w.numel()))
        values = array("f", w.detach().flatten().tolist())
        if sys.byteorder == "big":
            values.byteswap()
        parts.append(values.tobytes())
    return layout, b"".join(parts)


def bundle(sources: list[str]) -> str:
    """Joins ES modules that only import from each other into one script."""
    joined = []
    for src in sources:
        src = re.sub(r"^import\s[^;]*?from '\./[\w.]+';\n", "", src, flags=re.M)
        joined.append(re.sub(r"^export (?=const|function|class)", "", src, flags=re.M))
    return "\n".join(joined)


def live_html(model: LatentExecutionModel, meta: dict) -> str:
    args = meta.get("args", {})
    if args.get("euclidean") or args.get("code_only"):
        raise ValueError("the page implements the main model only (hyperbolic, with observed execution)")
    web = resources.files("hgcjepa") / "web"
    read = lambda name: (web / name).read_text(encoding="utf-8")  # noqa: E731
    layout, weights = pack_weights(model)
    data = {"layout": layout, "weights": base64.b64encode(weights).decode("ascii"), "programs": args.get("programs")}
    # The real mistakes that one change repairs: [problem, submission, accepted program, wrong program].
    data["bugs"] = [[b.problem, b.wrong, b.good, b.bug] for b in load_bugs() if b.repairs]
    font_face = lambda family, weight, name: (  # noqa: E731
        f'@font-face{{font-family:"{family}";font-weight:{weight};font-display:block;src:url(data:font/woff2;base64,'
        f"{base64.b64encode((web / 'fonts' / f'{name}.woff2').read_bytes()).decode('ascii')})}}"
    )
    page = read("index.html")
    for slot, text in {
        "/*STYLE*/": read("style.css").replace("/*FONTS*/", "\n".join(font_face(*f) for f in FONTS)),
        "/*DATA*/": json.dumps(data, separators=(",", ":")),
        "/*ENGINE*/": bundle([read(m) for m in ENGINE]),
        "/*SCRIPT*/": bundle([read(m) for m in [*ENGINE, "tasks.js", "app.js"]]),
    }.items():
        assert page.count(slot) == 1, slot
        page = page.replace(slot, text)
    return page
