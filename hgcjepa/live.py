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


FILM_LINK = '<p><a href="#film">Watch the film</a>: what JEPA means, with pies.</p>'
FILM = """<section class="unit film" id="film" aria-labelledby="h-film">
    <div>
      <h2 id="h-film">A film about guessing</h2>
      <p>Three apples, five slices, and a program that cannot count pies. What JEPA stands for, why it works,
      and where it does not. Under three minutes, best with sound.</p>
      <p><a href="#837814" id="pie">Try the program from the film</a></p>
    </div>
    <div class="glass screen">
      <video id="reel" controls playsinline preload="none" width="1440" height="1080" src="{film}.mp4" poster="{film}.jpg"
        aria-label="A film about guessing, with sound"><track kind="captions" src="{film}.vtt" srclang="en" label="English"></video>
      <button id="play" class="key go" hidden>Play with sound</button>
    </div>
  </section>
"""


def live_html(model: LatentExecutionModel, meta: dict, film: str | None = None) -> str:
    """The page. With `film`, it also shows `film`.mp4, .jpg and .vtt from next to it, and is no longer one file."""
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
    page = page.replace("<!--FILM-LINK-->", FILM_LINK if film else "").replace("<!--FILM-->", FILM.format(film=film) if film else "")
    if film:
        page = page.replace("img-src data:;", "img-src data: 'self'; media-src 'self';", 1)
    return page
