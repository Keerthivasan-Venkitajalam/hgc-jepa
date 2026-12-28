# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog 1.1.0](https://keepachangelog.com/en/1.1.0/), and versions follow
[Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added
- A film about what the project does and why it works, in the README and on the live page, with everything that makes it in `promo/film`. `hgcjepa live --film NAME` puts a film next to the page; without it the page is still one offline file.
- A link to one real mistake now also works while the page is open.

## [0.5.0] - 2026-12-28

### Added
- Bugs people really made: 1,850 pairs of a wrong and an accepted contest program from Project CodeNet (through RunBugRun), translated into the toy language and checked against an independent interpreter (`hgcjepa/bugs/contest.json`, `hgcjepa/frontend.py`, `scripts/collect_real_bugs.py`). `scripts/real_bugs.py` measures repair on them, with the plan written down before any result, a control with random edits of the same programs, and a second control with an unrelated goal. `docs/real-bugs.md` has the plan, the changes to it and all results.
- `hgcjepa search-eval` and `hgcjepa/search.py`: repair against classical baselines at equal execution budgets. Ochiai fault localisation, GenProg-style best-first fitness search with every level re-observed, the model, and the model inside Ochiai's line order, on 1,500 fresh held-out programs, with Wilson intervals and paired sign tests. Results for four models in `runs/classical/` (`scripts/classical.py`, `scripts/classical_table.py`).
- The four small ablations retrained with two more seeds each (`scripts/ablation_seeds.py`), reported as mean and range.

### Changed
- The live page is new. It opens on a real mistake and asks what you would change first, runs the network's order one change at a time until something works, and counts your tries, the network's and blind luck's. The order can also come from fault localisation, or from both. All 833 real mistakes that one change repairs can be run on the page, and each has its own link.
- A node of the two-edit search puts its edits in order only when the search reaches it. The results are the same, and the model's searches take about a third of the time.
- Over three seeds the Euclidean encoder is better than the hyperbolic one on ranking and behaviour change, with non-overlapping ranges; the README now says the hyperbolic claim is contradicted at this scale, not merely unsupported. Code-only models predict crashes better than full models (0.86 vs 0.74).
- The README now says plainly that the model on its own loses to Ochiai fault localisation (0.26 vs 0.42 within ten tries), and shows what it does add: inside Ochiai's ordering, the first guess is right 50–80% more often.

### Fixed
- A program that keeps squaring a number no longer fills the memory: `run` stops it once a number passes 100,000 bits, as the browser version did. No published result changes.

## [0.4.0] - 2026-12-13

### Added
- `hgcjepa live`: the trained model as one offline web page. Change or write a program, and it ranks every one-edit repair as you go, then runs them all to mark the real fixes. It can also break 200 programs and compare the model with luck. The page runs a JavaScript port of the interpreter, graph builder and network, tested against CPython and PyTorch.
- One-edit repair measured on 6,000 fresh programs for four models (`runs/repair-6000.json`, `scripts/repair_many.mjs`), where the published test used 143.
- `hgcjepa demo --html` and `hgcjepa repair --html`: a self-contained page with the broken program, the model's energy for every candidate edit (real fixes marked), and the syntax tree on the Poincaré disk (exact distances, geodesic edges, depth–distance rank correlation).
- README figures: an architecture diagram, the main model against chance on all six measures, and the ablations as small multiples, each in light and dark. `python scripts/figures.py` redraws them from `runs/summary.json` (standard library only), so they cannot drift from the tables.

### Changed
- The README no longer calls the second seed's repair "barely above random". Over 6,000 programs both seeds beat random picks by far more than the margin of error (0.18 and 0.15 vs 0.12 at k = 5).
- `hgcjepa demo` picks a random program by default and prints its seed. The old default (7) happened to be a success, which overstated how often repair works.

### Fixed
- `hgcjepa repair` gave the model a distorted graph of the program it read from a file. CPython's parser puts one shared `Load` object under every variable read, and the graph builder told nodes apart by identity, so every read was linked to the program's last `Load`. Nodes are now tracked by position. The published results are unaffected (both evaluations build graphs from edited copies, which never share nodes); the one-edit repair metric was re-measured and is identical.

## [0.3.0] - 2026-10-16

### Added
- Two-step latent rollout training (`--rollouts N`, `--rollout-weight`): the second edit of a chain is predicted from the first step's prediction, end to end. Chains come from a separate random stream, so the one-edit data and the published test set are unchanged.
- Latent-rollout planning (`plan-eval --rollout`) and a cap on plans sharing a first edit (`--max-per-first`).
- Hybrid planning (`plan-eval --hybrid N`): the N best first edits are run for real (within the same budget) and second edits are scored from their real executions. The only planner above random plans at k = 50 on every model (0.175–0.195 vs 0.141).
- Two-step prediction metrics (`two_step_*`) on 800 held-out chains; `python -m hgcjepa.experiments --reevaluate` re-scores saved models.
- Results for two rollout-trained seeds and the planning ablations (README, `runs/plan.json`).

### Fixed
- `apply()` edited every occurrence of an operator in parsed programs (CPython shares operator nodes), which corrupted the repair and planning evaluations and the `repair` command. All reported numbers were re-measured; the old planning numbers are kept in `runs/plan-v1-before-apply-fix.json`.

## [0.2.0] - 2026-10-15

### Added
- Two-edit repair planning in latent space (`hgcjepa/plan.py`, `hgcjepa plan-eval`) with a budget-matched random baseline; results on 200 held-out bugs and two seeds are in the README (a negative result).
- Packaging: hatchling build, `hgcjepa` command, typed marker, bundled weights in the wheel.
- Ruff lint and format, CI on Python 3.10 to 3.13 (Linux) and 3.12 (Windows, macOS), CodeQL, OpenSSF Scorecard, Dependabot, PyPI release with trusted publishing and attestations, `CITATION.cff`.

### Changed
- `zip` calls whose inputs must have equal lengths now pass `strict=True`.

## [0.1.0] - 2026-10-14

### Added
- First release: hyperbolic graph encoder, selective SSM with the SSD quadratic form, SIGReg-stabilised JEPA, evaluation suite and ablations.

[Unreleased]: ../../compare/v0.5.0...HEAD
[0.5.0]: ../../compare/v0.4.0...v0.5.0
[0.4.0]: ../../compare/v0.3.0...v0.4.0
[0.3.0]: ../../compare/v0.2.0...v0.3.0
[0.2.0]: ../../compare/v0.1.0...v0.2.0
[0.1.0]: ../../releases/tag/v0.1.0
