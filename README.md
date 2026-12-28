<div align="center">

# H-GC-JEPA

### A small, runnable latent execution world model

Predicts what an edit will do to a program's execution without running it: a hyperbolic graph encoder, a selective state-space trace encoder and a JEPA predictor, honestly evaluated.

[![PyPI](https://img.shields.io/pypi/v/hgcjepa?style=for-the-badge&logo=pypi&logoColor=white&label=PyPI%20hgcjepa)](https://pypi.org/project/hgcjepa/)
[![license](https://img.shields.io/badge/license-MIT-green?style=for-the-badge)](LICENSE)
[![Python](https://img.shields.io/badge/Python-3.10%2B-3776AB?style=for-the-badge&logo=python&logoColor=white)](https://www.python.org)
[![PyTorch](https://img.shields.io/badge/PyTorch-CPU-EE4C2C?style=for-the-badge&logo=pytorch&logoColor=white)](https://pytorch.org)
[![runs in](https://img.shields.io/badge/runs%20in-the%20browser-F7DF1E?style=for-the-badge&logo=javascript&logoColor=white)](#try-it-in-the-browser)
[![CI](https://img.shields.io/github/actions/workflow/status/Keerthivasan-Venkitajalam/hgc-jepa/ci.yml?branch=main&style=for-the-badge&label=CI)](https://github.com/Keerthivasan-Venkitajalam/hgc-jepa/actions/workflows/ci.yml)
[![Ask DeepWiki](https://img.shields.io/badge/Ask-DeepWiki-1F6FEB?style=for-the-badge&logo=data:image/svg%2bxml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyNCAyNCIgZmlsbD0id2hpdGUiPjxwYXRoIGQ9Ik00IDRoMTF2MmgtMTF6TTQgOWgxNnYyaC0xNnpNNCAxNGgxNnYyaC0xNnpNNCAxOWgxMXYyaC0xMXoiLz48L3N2Zz4=&logoColor=white)](https://deepwiki.com/Keerthivasan-Venkitajalam/hgc-jepa)

**[Try it live](https://keerthivasan-venkitajalam.github.io/hgc-jepa/)** • [The film](https://keerthivasan-venkitajalam.github.io/hgc-jepa/#film) • [What is implemented](#what-is-implemented) • [Results](#results) • [Against classical repair](#against-classical-program-repair) • [Real bugs](#on-bugs-people-really-made) • [Try it in the browser](#try-it-in-the-browser) • [Run](#run) • [Citing](#citing)

</div>

https://github.com/user-attachments/assets/6547a4e3-9a4d-4f36-b4a8-47daada98b0b

*A film about guessing: what a joint embedding predictive architecture is, why it works, and where it does not, told with apple pies. Best with sound. The program in it is [on the live page](https://keerthivasan-venkitajalam.github.io/hgc-jepa/#837814), and [the film’s own notes](promo/film/README.md) say how it was made.*

---

A reference implementation of the architecture in the "Latent Execution Paradigm" / "JEPA Project Idea Evolution" research notes, at a scale that trains on a laptop CPU, with an evaluation of the notes' central claims.

The notes describe an agent that plans code edits in a learned latent space instead of generating and running code. The model encodes a program as a graph, encodes an edit as an action, and predicts the embedding of the program's execution after the edit. This repository builds exactly that loop end to end and measures what it can and cannot do.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/architecture-dark.svg">
  <img alt="Architecture: a program graph and its observed execution are encoded and fused into a context state; an edit is encoded as an action; the predictor maps both to a predicted next state, compared by energy with the real post-edit execution encoded by the same trace encoder." src="docs/architecture-light.svg" width="900">
</picture>

## What is implemented

| Component in the notes | Here |
|---|---|
| Context encoder: graph-JEPA over the AST in hyperbolic space | `GraphEncoder`: HGCN layers on the Poincaré ball (exp/log maps, Möbius residuals and bias), typed edges: syntax (parent/child/sibling) and data flow (def→use) |
| Actions as continuous edit vectors | `ActionEncoder`: edit kind + contextual state of the edited AST node + new token |
| Target: dynamic execution trace | `TraceEncoder` over real traces recorded with `sys.settrace` (lines visited and every variable's value, per test input), plus outcome (return / error / timeout) |
| Mamba-2 / state-space duality for long traces | `SelectiveSSM`: scalar-identity state matrix per head, input-dependent step, B and C. Trained in the quadratic SSD form; the linear recurrence is kept and a test proves they are equal |
| LeWorldModel stabilisation | Loss = prediction MSE + λ·SIGReg (sketched isotropic Gaussian regulariser, Epps–Pulley statistic over random projections). No EMA, no stop-gradient, one encoder for current and next state |
| Energy-based compatibility | `energy = ‖ŝ_y − s_y‖²` |
| Evaluation: state ranking, fidelity, violation of expectation | `evaluate.py`, plus behaviour-change and crash prediction, collapse diagnostics and a latent bug-repair planning test |

Deliberate substitutions, because the originals need large models:

- **Target view.** The notes predict the activations of a frozen 32B "oracle" LLM. Here the target is the real execution trace, which is exact and free.
- **World.** Random integer Python functions with branches, `for` and `while` loops, four test inputs each, and single-node edits (constants, operators, variables, statement deletion).
- **Hierarchy, PDDL decoding, MCTS, bi-level GRPO, the generative decoder.** Not built. Planning is beam search over one- and two-edit plans, with an optional latent rollout between steps, instead of tree search.

## Results

All numbers are on a held-out test set of 400 programs × 8 edits that was not used for tuning (tuning used a separate validation set). CPU only; `python -m hgcjepa.experiments` reproduces them (about an hour).

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/results-dark.svg">
  <img alt="The main model against chance: flags impossible executions 0.99 (chance 0.5), predicts crashes 0.82 (0.5), predicts behaviour change 0.70 (0.5), fixes the bug within its top 10 edits 0.31 (random 0.23), within its top 5 0.20 (random 0.13), picks the right execution first 0.25 (chance 0.14)." src="docs/results-light.svg" width="820">
</picture>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/ablations-dark.svg">
  <img alt="Ablations: removing SIGReg drops impossible-execution detection from 0.97 to 0.66 and two-step prediction from 0.38 to 0.03; removing the observed execution (code only) also hurts; the Euclidean encoder matches the hyperbolic one." src="docs/ablations-light.svg" width="820">
</picture>

<sub>Drawn from `runs/summary.json` by `python scripts/figures.py`; every number is also in the table below.</sub>

| run | rank@1 | chance | MRR | change AUC | crash AUC | VoE AUC | eff. rank /64 | repair@5 | random@5 | repair@10 | random@10 | 2-step@1 rollout | 2-step@1 observed |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| main (3000 programs, 10 epochs) | 0.250 | 0.140 | 0.468 | 0.699 | 0.821 | 0.986 | 22.8 | 0.203 | 0.127 | 0.308 | 0.228 | 0.445 | 0.441 |
| main, second seed | 0.242 | 0.140 | 0.462 | 0.706 | 0.797 | 0.981 | 22.4 | 0.140 | 0.127 | 0.231 | 0.228 | 0.424 | 0.434 |
| main + rollout loss (2 chains/program, weight 0.5) | 0.248 | 0.140 | 0.467 | 0.698 | 0.746 | 0.990 | 20.7 | 0.203 | 0.127 | 0.301 | 0.228 | 0.474 | 0.475 |
| main + rollout loss, second seed | 0.242 | 0.140 | 0.462 | 0.709 | 0.749 | 0.985 | 20.2 | 0.175 | 0.127 | 0.245 | 0.228 | 0.431 | 0.448 |
| small (1500 programs, 6 epochs) | 0.229 | 0.140 | 0.448 | 0.701 | 0.771 | 0.972 | 17.9 | 0.175 | 0.127 | 0.259 | 0.228 | 0.379 | 0.405 |
| small, no SIGReg | 0.182 | 0.140 | 0.407 | 0.535 | 0.771 | 0.656 | 44.2 | 0.042 | 0.127 | 0.112 | 0.228 | 0.030 | 0.061 |
| small, Euclidean encoder | 0.256 | 0.140 | 0.469 | 0.712 | 0.817 | 0.974 | 17.7 | 0.133 | 0.127 | 0.245 | 0.228 | 0.417 | 0.419 |
| small, code only (no observed execution) | 0.188 | 0.140 | 0.417 | 0.600 | 0.869 | 0.882 | 18.8 | 0.154 | 0.127 | 0.217 | 0.228 | 0.117 | 0.117 |

**Correction (0.3.0).** The repair and planning numbers published in 0.1.0 and 0.2.0 were wrong. CPython's parser reuses one node object for every occurrence of an operator, so `apply()` on a *parsed* program changed every `+` (say) instead of the one edited. Training data was unaffected (generated programs have distinct nodes), but the repair and planning tests, which re-parse source, scored the model's single-node predictions against multi-node edits. With the fix (and a regression test) the one-edit repair results above are better than reported before (main: 0.20 vs 0.13 at k = 5, was 0.18 vs 0.14), and they vary more between seeds than the other metrics do.

What the columns measure:

- **rank@1 / MRR** (state ranking): for an edit, rank the distinct executions that the program's other edits produce. Chance is 1 in the number of distinct executions.
- **change AUC**: does the predicted state move away from the unedited program's state when (and only when) the edit changes observable behaviour?
- **crash AUC**: can a probe trained on real execution embeddings tell, from the *prediction*, that an edit will make the program fail?
- **VoE AUC** (violation of expectation): is the energy higher for a different program's execution than for the real one?
- **eff. rank**: effective rank of the execution embeddings (1 = collapsed, 64 = isotropic).
- **repair@k**: break a program with one edit, then pick the k repair edits whose predicted state is closest to the original's, and execute only those. Success = one of them restores the original behaviour. 150 cases, 143 solvable with one edit, about 163 candidate edits each; random@k is the expected success of k random picks.
- **2-step@1**: apply two edits without running anything and predict the execution afterwards; success = the true post-edit embedding is the nearest of 64 (chance 0.016), over 800 held-out two-edit chains. *rollout*: the second step is conditioned on the first step's predicted execution; *observed*: on the unedited program's real execution, as the original planner did.

### Repair on 6,000 programs

The repair columns above rest on 143 bugs, which leaves a margin of about ±0.07: too wide to tell a small advantage from none. The browser port (below) runs the same model fast enough to settle it. Every model got the same 6,000 fresh random programs, each broken by one edit that another single edit can fix (about 168 candidate edits each). ± is the 95% margin.

| model | repair@1 | repair@5 | repair@10 |
|---|---|---|---|
| main | 0.051 ± 0.006 | 0.184 ± 0.010 | 0.290 ± 0.011 |
| main, second seed | 0.044 ± 0.005 | 0.154 ± 0.009 | 0.269 ± 0.011 |
| main + rollout loss | 0.054 ± 0.006 | 0.188 ± 0.010 | 0.283 ± 0.011 |
| main + rollout loss, second seed | 0.055 ± 0.006 | 0.175 ± 0.010 | 0.275 ± 0.011 |
| random picks | 0.027 | 0.122 | 0.221 |

Every model beats random picks, both seeds included, by far more than the margin: 1.6–2× at the first guess, 1.3–1.5× within five and 1.2–1.3× within ten. The advantage is real and small. `runs/repair-6000.json` has the numbers; `scripts/repair_many.mjs` reproduces them (about two minutes per model on a laptop). These programs all run cleanly before they are broken, while the 143 above only had to run on half of the test inputs, so the two sets differ slightly.

### What this says about the design notes' claims

| Claim in the notes | Result at this scale |
|---|---|
| A JEPA can learn the "physics" of execution in latent space | **Partly.** It reliably detects impossible executions (VoE AUC 0.98), predicts crashes (AUC 0.82) and ranks the right execution 1.8× above chance, but it often cannot tell apart the executions of similar edits (rank@1 0.25). |
| SIGReg alone stabilises training (LeWorldModel) | **Supported, with a twist.** No EMA, stop-gradient or frozen encoder was needed. Removing SIGReg hurt every metric on all three seeds (VoE 0.96 → 0.66 on average). But the embeddings did not collapse without it (effective rank went *up*); SIGReg mattered by shaping a useful geometry, not by preventing collapse in this setup. |
| Hyperbolic geometry is needed for code hierarchies | **Contradicted here.** Over three seeds the Euclidean encoder is better on ranking (0.247 vs 0.216) and behaviour change (0.722 vs 0.692), with non-overlapping ranges, and on crash and two-step prediction; hyperbolic is only marginally ahead on repair@5 (0.149 vs 0.131), within the spread. Programs this small have shallow trees; deep repositories might differ. |
| Mamba-2 state-space duality | **Verified mathematically**: the quadratic SSD form equals the linear recurrence (test `test_ssd_quadratic_form_equals_recurrence`), and switching to it cut a training step from about 3 s to 0.65 s on CPU. |
| Plan thousands of edits in latent space instead of running code | **Weakly supported for one edit, not for two.** One-edit repair beats random picks on every model and seed (0.15–0.19 vs 0.12 at k = 5 over 6,000 programs), a real but small advantage. For two-edit bugs (below), pure latent planning at best matches random plans at k = 50; mixing in a few real executions (hybrid) beats them on every model. Latent prediction works as a ranking aid, not as a replacement for running code. Against classical repair (below), the model alone loses clearly to Ochiai fault localisation, but used inside it, it makes the first guess right 50–80% more often. On 833 bugs people really made, the same order holds, with a smaller gain at the first guess. |
| Execution-grounded prediction avoids hallucination and reward hacking | **Not tested.** This setup has no generator to hallucinate. Energy-based mismatch detection does work well (VoE). |
| Observing the current execution helps | Removing the observed execution from the context (code only) cut ranking to 0.19, VoE to 0.84 and two-step prediction from 0.33 to 0.09 (three seeds each), but raised crash AUC from 0.74 to 0.86: crashes are largely visible in the code itself. |
| Multi-step rollouts in latent space (LeWM / TD-JEPA style) | **Mostly a property of the model already; training on rollouts adds little.** A one-edit model already predicts the state after two edits well (0.44 of 64, chance 0.016). A two-step rollout loss raises that slightly (0.47 / 0.43 vs 0.45 / 0.42 for two seeds) and improves cosine fidelity, but costs crash prediction (AUC 0.82 → 0.75 on both seeds). |

**The ablations over three seeds.** The table above has one seed per ablation. Each small variant was retrained with seeds 1 and 2 (`scripts/ablation_seeds.py`); mean, with the range over the three seeds in brackets:

| variant | seeds | rank@1 | change AUC | crash AUC | VoE AUC | eff. rank | repair@5 | 2-step@1 |
|---|---|---|---|---|---|---|---|---|
| full model | 3 | 0.216 (0.199–0.229) | 0.692 (0.683–0.701) | 0.740 (0.680–0.771) | 0.963 (0.955–0.972) | 18.1 (17.9–18.3) | 0.149 (0.119–0.175) | 0.334 (0.304–0.379) |
| no SIGReg | 3 | 0.171 (0.155–0.182) | 0.517 (0.504–0.535) | 0.707 (0.662–0.771) | 0.659 (0.627–0.694) | 43.7 (42.5–44.3) | 0.079 (0.042–0.098) | 0.030 (0.026–0.033) |
| Euclidean encoder | 3 | 0.247 (0.241–0.256) | 0.722 (0.712–0.740) | 0.795 (0.771–0.817) | 0.966 (0.961–0.974) | 17.9 (17.7–18.0) | 0.131 (0.112–0.147) | 0.379 (0.356–0.417) |
| code only (no observed execution) | 3 | 0.190 (0.186–0.197) | 0.577 (0.551–0.600) | 0.863 (0.854–0.869) | 0.835 (0.797–0.882) | 19.1 (18.8–19.6) | 0.131 (0.119–0.154) | 0.085 (0.065–0.117) |

- **SIGReg** is the one component that matters most, on every seed: without it the energy no longer flags impossible executions (VoE 0.96 → 0.66), behaviour-change prediction falls to chance (0.69 → 0.52) and two-step prediction collapses (0.33 → 0.03). The effective rank more than doubles (18 → 44), so it is not preventing collapse; it shapes the geometry.
- **The Euclidean encoder beats the hyperbolic one** on ranking (0.247 vs 0.216), behaviour change (0.722 vs 0.692) and two-step prediction (0.379 vs 0.334), with the three-seed ranges not overlapping on the first two. Hyperbolic is slightly ahead on repair@5 (0.149 vs 0.131), inside the spread.
- **Observing the execution** matters for everything except crash prediction: without it, ranking, change, VoE and two-step prediction all fall, but crash AUC *rises* (0.74 → 0.86). Whether an edit crashes is mostly visible in the code itself (a division, a variable used before it is set), and the observed trace seems to distract the probe from it.

### Multi-edit planning (the notes' search over edit sequences)

`hgcjepa/plan.py`, `hgcjepa plan-eval`. A held-out program is broken by **two** successive edits. The planner scores every first edit by the energy between its predicted execution and the goal behaviour, keeps the best 8, applies each (syntax only, nothing runs), scores every second edit, and ranks all one- and two-edit plans (about 1,400 per bug) by energy. Only the top k plans are executed. The baseline executes k plans drawn uniformly from the same space (its success rate is estimated from 300 executed random plans per bug). 200 bugs.

The second step needs the state after the first edit, which was never run. **observed** reuses the buggy program's real execution (the original method); **rollout** (`--rollout`) uses the first step's *predicted* execution embedding, a latent rollout; **hybrid** (`--hybrid N`) runs the N best first edits for real, counting those runs against the same budget k, and scores second edits from their real executions.

| model | second step | plan@1 | plan@10 | plan@50 |
|---|---|---|---|---|
| main | observed | 0.035 | 0.080 | 0.105 |
| main, second seed | observed | 0.015 | 0.050 | 0.070 |
| main | rollout | 0.010 | 0.075 | 0.145 |
| main, second seed | rollout | 0.015 | 0.055 | 0.130 |
| main + rollout loss | observed | 0.015 | 0.070 | 0.100 |
| main + rollout loss, second seed | observed | 0.015 | 0.065 | 0.090 |
| main + rollout loss | rollout | 0.020 | 0.080 | **0.170** |
| main + rollout loss, second seed | rollout | 0.015 | 0.075 | **0.150** |
| main | hybrid, 5 runs | 0.005 | 0.090 | **0.180** |
| main | hybrid, 10 runs | 0.005 | 0.070 | 0.170 |
| main, second seed | hybrid, 5 runs | 0.005 | 0.060 | **0.175** |
| main, second seed | hybrid, 10 runs | 0.005 | 0.055 | 0.165 |
| main + rollout loss | hybrid, 5 runs | 0.010 | 0.095 | **0.195** |
| main + rollout loss, second seed | hybrid, 5 runs | 0.000 | 0.055 | **0.180** |
| random plans (same space) | | 0.007 | 0.053 | 0.141 |

What this shows, with 200 bugs (a difference of 0.03 is six bugs, so read the k = 50 column as "below, at or above random", not as exact ranks):

- **Conditioning the second step on the predicted state is what matters.** With the observed (stale) execution, every model falls well behind random plans at k = 50 (0.07–0.105 vs 0.141). With a latent rollout, the same single-step models roughly match random (0.13, 0.145), and the rollout-trained models are at or slightly above it (0.15, 0.17), on both seeds.
- **Training on rollouts adds about +0.02** on top of rollout inference, within the noise of this test.
- **Spending a few runs on re-observing is what beats random.** The hybrid planner (5 of the 50 runs spent executing the best first edits) is above random plans at k = 50 on all four models (0.175–0.195 vs 0.141, 7–11 more bugs fixed out of 200), the only setting that is. Ten probes is slightly worse than five. The price is the first pick: plan@1 drops to the rate of the best single edit (0.000–0.010). This is the notes' "plan in latent space" with execution put back in the loop, not instead of it.
- At small budgets every latent planner beats random (plan@1 2–5× the random rate, plan@10 0.055–0.08 vs 0.053), so the energy ranking does put real fixes near the top; it just runs out of distinct good candidates by k = 50.
- Capping how many executed plans may share a first edit (`--max-per-first 5`) changed nothing for the single-step model and hurt the rollout model (0.14 vs 0.17).
- The 0.2.0 version of this table (planning *worse* than random at every setting) was measured with the operator-sharing bug described above; `runs/plan-v1-before-apply-fix.json` keeps it for reference, `runs/plan.json` has the current numbers.

A learned value function, or tree search with re-observation at every level, are the natural next experiments.

### Against classical program repair

The tables above only compare the model with random picks. Program-repair tools have long used two signals that need no learning, so the real question is whether the model adds anything to them. `hgcjepa/search.py` and `hgcjepa search-eval` test that with **equal execution budgets**. Every method sees the buggy program's real execution, and every candidate it runs counts against the budget.

- **Ochiai fault localisation** ranks each line by how strongly failing tests cover it (ef / √(F · (ef + ep))) and tries edits on the most suspicious lines first, in random order within a line.
- **model**: edits ranked by energy, as above.
- **ochiai + model**: Ochiai's line order, with the model choosing the order within a line.

For two-edit bugs, every method runs the same GenProg-style best-first search: execute a candidate, keep the programs that pass the most tests, and expand the fittest. Each node's edits are ordered from *its own* real execution, so every level is re-observed. The data is a fresh set of 1,500 held-out programs (seed 424242) used for nothing else. `python scripts/classical.py` reproduces it for one model in about half an hour; `runs/classical/` has every number.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/classical-dark.svg">
  <img alt="Share of bugs fixed against tries (one-edit) and execution budget (two-edit). Ochiai plus the model is highest everywhere (0.62 at k = 20, 0.44 at B = 100), Ochiai alone next, the model alone just above random." src="docs/classical-light.svg" width="880">
</picture>

**One-edit bugs** (1,383 bugs; the share fixed within k tries; ± at most 0.026):

| order | k = 1 | k = 5 | k = 10 | k = 20 |
|---|---|---|---|---|
| random | 0.027 | 0.129 | 0.234 | 0.375 |
| **Ochiai** (no learning) | 0.064 | 0.287 | 0.424 | 0.594 |
| model, four runs | 0.039–0.051 | 0.142–0.172 | 0.256–0.270 | 0.378–0.399 |
| **Ochiai + model**, four runs | **0.096–0.114** | 0.278–0.320 | **0.443–0.469** | **0.617–0.625** |

**Two-edit bugs** (400 bugs; the share fixed within a budget of B executions; ± at most 0.049):

| order | B = 10 | B = 25 | B = 50 | B = 100 |
|---|---|---|---|---|
| random (blind fitness search) | 0.045 | 0.102 | 0.215 | 0.347 |
| **Ochiai** | 0.092 | 0.165 | 0.290 | 0.400 |
| model, four runs | 0.050–0.070 | 0.133–0.150 | 0.237–0.265 | 0.388–0.403 |
| **Ochiai + model**, four runs | 0.090–0.110 | 0.190–0.220 | **0.312–0.343** | **0.430–0.448** |

The four runs are main, main second seed, main + rollout loss, and its second seed. Paired sign tests on the same bugs (McNemar's exact test):

- **On its own, the model loses to fault localisation.** On one-edit bugs Ochiai finds a fix within ten tries 0.42 of the time, the model 0.26–0.27. That holds on all four models (p < 10⁻¹⁸ each). A line-coverage heuristic from the 2000s beats the learned ranking by a wide margin, because which lines the failing tests reach is most of what matters at this scale.
- **Combined, the model improves on it.** Inside Ochiai's line order, the model's first pick is right 50–80% more often (0.096–0.114 vs 0.064, p ≤ 0.001 on all four models) and still helps at ten tries (p ≤ 0.01 on three of four). In two-edit search with 50 runs it lifts Ochiai from 0.29 to 0.31–0.34 (p ≈ 0.02 on three of four). The model knows something the line spectrum does not: *which* edit on a suspicious line restores the behaviour.
- **The rollout loss does not help here.** The two rollout-trained models land within the spread of the others.

So the honest version of the notes' claim, at this scale: latent prediction is **not** a substitute for a classical fault localiser, but it is a useful complement to one. That is the setting worth scaling up.

### On bugs people really made

Everything above uses random programs with random edits. The next question is whether it holds for mistakes people make. From 50,751 pairs of a wrong and an accepted contest program ([Project CodeNet](https://github.com/IBM/Project_CodeNet), through [RunBugRun](https://huggingface.co/datasets/ASSERT-KTH/RunBugRun-Final)), 1,850 can be written in the toy language. Every translation was checked against an independent interpreter on 152 inputs. The models are the same four, not retrained. The plan was committed before any result, and [docs/real-bugs.md](docs/real-bugs.md) has it with the later changes and all tables.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/real-dark.svg">
  <img alt="Share of bugs fixed against tries, for 833 mistakes people made and for random edits of the same programs. In both, Ochiai plus the model is highest, then Ochiai, then the model alone, then random." src="docs/real-light.svg" width="880">
</picture>

**833 real mistakes that one edit repairs** (the share fixed within k tries):

| order | k = 1 | k = 5 | k = 10 | k = 20 |
|---|---|---|---|---|
| random | 0.034 | 0.160 | 0.296 | 0.517 |
| **Ochiai** (no learning) | 0.055 | 0.247 | 0.433 | 0.686 |
| model, four runs | 0.038–0.066 | 0.205–0.244 | 0.372–0.413 | 0.616–0.645 |
| **Ochiai + model**, four runs | 0.067–0.110 | 0.270–0.360 | 0.514–0.552 | 0.771–0.799 |
| gain over Ochiai, mean of four (95%) | +0.027 (+0.012 to +0.044) | +0.061 (+0.038 to +0.084) | +0.102 (+0.075 to +0.129) | +0.104 (+0.072 to +0.138) |

- **It holds, with a smaller gain at the first guess.** Ochiai with the model comes first, then Ochiai, then the model alone. On average the first guess is right 8.2% of the time instead of 5.5%. On a second set of inputs the gain at the first guess is not clear (+0.013, −0.001 to +0.030), but at ten tries it is (+0.082, +0.049 to +0.116).
- **It aims at the goal.** Given the goal of an unrelated bug, the model does worse than random in its first ten tries and adds nothing to Ochiai.
- **Two edits: no help.** On 200 bugs that need more than one edit, Ochiai repairs 0.10 within 100 executions and Ochiai with the model 0.09 (−0.009, −0.027 to +0.006). The gain on random two-edit bugs does not carry over.
- **Passing four inputs is not being right.** About a third of these repairs fail on other inputs. Counting only correct ones, the first guess goes from 3.8% to 5.2%.

### What would test the notes properly

Real repositories (e.g. SWE-bench-style tasks) rather than random functions and small contest programs; much larger models and data; the hierarchical (module-level) predictor; and search over multi-edit plans (the notes' MCTS) instead of single edits. This repository is a working baseline and an evaluation harness for that, not evidence that the approach scales.

## Run

The package is [`hgcjepa` on PyPI](https://pypi.org/project/hgcjepa/): `pip install hgcjepa` installs the library and the `hgcjepa` command. To run the experiments, work from a clone:

```bash
pip install torch --index-url https://download.pytorch.org/whl/cpu   # CPU build; any torch >= 2.1 works
pip install -e ".[dev]"                # the package, the `hgcjepa` command, pytest, ruff, build
python -m pytest                       # unit tests (SSD = recurrence, SIGReg detects collapse, tracing, Poincaré maps, rollouts, planning, …)
ruff check . && ruff format --check .  # lint and formatting, as in CI
python -m hgcjepa.train                # main run, ~15 min on CPU; writes runs/main/metrics.json
python -m hgcjepa.experiments          # main ×2 seeds, rollout ×2 seeds, ablations (resumes finished runs); writes runs/summary.md
python -m hgcjepa.experiments --reevaluate   # re-score every saved model with the current evaluation
python -m hgcjepa.train --name main-rollout --rollouts 2   # with the two-step rollout loss (--rollout-weight, default 0.5)
python scripts/real_bugs.py one trained   # repair of the real bugs (about 12 min; docs/real-bugs.md lists the other runs)
python -m hgcjepa.cli plan-eval --model runs/main-rollout/model.pt --rollout   # two-edit planning vs random (~5 min); results in runs/plan.json
```

`python -m hgcjepa.train --help` lists options (`--lam 0` disables SIGReg, `--euclidean`, `--code-only`, sizes, epochs).

## Try it in the browser

```bash
hgcjepa live        # writes hgcjepa-live.html (3 MB) and opens it
```

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/live-dark.png">
  <img alt="The live page: a wrong contest program on black glass next to a board of lamps, one per possible change. The network's tries go out one by one until a green lamp marks the first change that works, and three counters compare your tries, the network's and blind luck." src="docs/live-light.png" width="900">
</picture>

The page shows a program that is wrong, usually one of the real mistakes above, and asks what you would change first. Click any underlined part to try your own idea, or press the key and the model's order is run one change at a time until something works. Three counters keep score: you, the network, and blind luck. When a change passes the four calls but is still wrong elsewhere, the page says so and shows where. A switch hands the order to Ochiai fault localisation, or to both together, and a second panel runs all 833 real mistakes, or 200 random programs, while you watch. You can also write your own program. Every real mistake has its own link (the number after `#` is the submission id).

This is the real model, not a recording: `hgcjepa/web` is a plain-JavaScript port of the language, the tracer, the graph builder, the forward pass and the fault localisation. `tests/test_web.py` holds it to the original, on random, handwritten and real programs. The traces, edits, graphs and suspicious lines must be identical to the Python ones, and the energies must match PyTorch's (both in double precision) to 1e-7. The file works offline and its security policy blocks every network request.

`.github/workflows/pages.yml` puts the same page on GitHub Pages.

## See one repair, step by step

```bash
hgcjepa demo --html repair.html      # a random held-out program (the seed is printed; --seed N to repeat one)
hgcjepa repair bug.py --reference good.py --html repair.html
```

The page shows four things:
- the broken program, with the line that changed;
- the expected and actual outputs;
- the model's energy for every candidate edit, with the edits that really fix the bug marked (found by running all of them);
- the program's syntax tree where the graph encoder places it on the Poincaré disk.

Each node keeps its exact hyperbolic distance from the origin; only its direction is a 2-D projection. Parent–child edges are drawn as true geodesics. Hovering an edit highlights the node it changes.

The page also reports the rank correlation between node depth and distance from the origin. For the main model it is near zero: the encoder does not lay programs out as hyperbolic trees, which matches the flat-encoder ablation above.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/explainer-dark.png">
  <img alt="The repair explainer: the broken program with its changed line, the expected and broken outputs, and the model's ranking of all 154 candidate edits with the real fixes marked." src="docs/explainer-light.png" width="900">
</picture>

<sub>Seed 7, one of the successes: across 13 seeds, the bundled model found a fix in its top 5 for 3 of them (repair@5 is 0.20 over 143 held-out bugs).</sub>

## Layout

```
hgcjepa/programs.py    program generator, edits, execution tracer
hgcjepa/graph.py       AST → typed graph
hgcjepa/hyperbolic.py  Poincaré ball operations
hgcjepa/model.py       encoders, selective SSM, predictor, SIGReg, loss
hgcjepa/data.py        triplet dataset, two-edit chains for rollout training, batching
hgcjepa/train.py       training loop
hgcjepa/evaluate.py    metrics
hgcjepa/experiments.py runs and summary table
hgcjepa/search.py      repair against Ochiai fault localisation and fitness search
hgcjepa/frontend.py    contest scripts → functions f(x, y), and an independent check of the translation
hgcjepa/realbugs.py    repair of the real bugs in hgcjepa/bugs
hgcjepa/web/           the live page and the JavaScript port
hgcjepa/plan.py        two-edit latent planning (beam search, observed or latent-rollout second step) and its evaluation
hgcjepa/cli.py         demo, repair, plan-eval
hgcjepa/explain.py     the --html repair page (template: explain.html)
```

## Contributing, security and conduct

- **Contributing:** see [CONTRIBUTING.md](CONTRIBUTING.md). `ruff check . && ruff format --check . && pytest` runs every check CI runs; commits are signed off (DCO).
- **Security:** report vulnerabilities privately, as described in [SECURITY.md](SECURITY.md). Releases carry build provenance attestations; CI actions are pinned to commit SHAs; CodeQL, OpenSSF Scorecard, dependency review and Dependabot run on the repository.
- **Conduct:** [Contributor Covenant 2.1](CODE_OF_CONDUCT.md).
- **Changes:** [CHANGELOG.md](CHANGELOG.md).

## Citing

If you use this code or its results, please cite it using [CITATION.cff](CITATION.cff) (GitHub shows a "Cite this repository" button for it).

## Licence

MIT, except `hgcjepa/bugs/contest.json`: those programs come from Project CodeNet and are shared under the [CDLA-Permissive-2.0](hgcjepa/bugs/CDLA-Permissive-2.0.txt). PyTorch is BSD-3-Clause.
