# Bugs people really made

Everything else in this repository is measured on random programs broken by random edits. This page is about programs people wrote and got wrong.

The plan below was written and committed before any ranking was computed on these bugs. At that point only the number of usable bugs and a dozen example programs had been looked at. Results follow in their own section and do not change the plan.

## The bugs

Beginner contest problems often read one or two whole numbers and print one answer, which is what the toy language's `f(x, y)` does. [RunBugRun](https://github.com/giganticode/run_bug_run) pairs submissions a judge rejected with the submission the same person got accepted afterwards, taken from [Project CodeNet](https://github.com/IBM/Project_CodeNet) (AtCoder and Aizu, CDLA-Permissive-2.0).

`python scripts/collect_real_bugs.py` collects them:

1. Read every Python pair whose rejected script starts by reading two integers from one line, or one integer, into one-letter variables.
2. Translate both scripts with `hgcjepa/frontend.py`. The numbers read become `x` and `y`, other names become `a` to `d` and `i`, printed words become the numbers 1, 0, 2 and so on. A script that needs anything outside the language (lists, `and`, `**`, `max`, `range` with a start, …) is refused, not approximated.
3. Check each translation against its script on 152 inputs. The script itself is never run: `frontend.play` interprets its syntax tree independently of the translator.
4. Keep a bug if the accepted program returns on all four test inputs and the rejected one behaves differently on at least one.
5. Count the same mistake in the same program once per problem, however many people made it.

Of 50,751 pairs read, 1,850 bugs in 115 problems are left.

`hgcjepa/bugs/contest.json` has the translated programs, the submission ids and how many pairs were refused for each reason. No names or user ids are stored.

QuixBugs, the usual small benchmark, was considered first. None of its 40 programs fits: they work on lists, graphs, text or fractions, except `bitcount`, which needs bit operations, and `gcd`, which is recursive.

## The plan

**Models.** The four trained models the README already reports (main and main + rollout loss, two seeds each), as they are. Nothing is retrained or tuned on these bugs.

**Test inputs.** Set *trained*: the four inputs the models were trained on, (3, 5), (−2, 7), (10, 0), (0, −4). Set *positive*: (3, 5), (10, 7), (2, 4), (9, 6), closer to what a contest would use, chosen so that every value falls into a bucket the model has seen for that variable. *Trained* is the main set. A bug must qualify on a set to be counted on it.

**Orders compared.** Random, Ochiai, the model, and the model inside Ochiai's lines, exactly as in `hgcjepa/search.py`. Ties are averaged exactly, so there are no random seeds in the one-edit test.

**One-edit repair.** All bugs that some single edit repairs. The measure is the share repaired within k = 1, 5, 10 and 20 tries. A repair is *plausible* if the program then behaves like the accepted one on the four inputs, and *correct* if it also does on every point of a 12 × 12 grid of positive inputs where the accepted program returns.

**Two-edit repair.** 200 bugs drawn at random (seed 0) from those no single edit repairs, best-first search with a budget of 100 executions, reported at 10, 25, 50 and 100. The orders with ties are averaged over three tie-breaking seeds.

**Control.** The same accepted programs, each broken by one random edit. This separates what changes because the programs are real from what changes because the mistakes are.

**Main comparison.** Ochiai + model against Ochiai alone: plausible repairs at k = 1 on the *trained* inputs, averaged over the four models. The model is said to help if the 95% interval of the difference lies above zero, to hurt if it lies below, and otherwise no difference is shown. Every other comparison is secondary and labelled so.

**Intervals.** Bugs in one problem resemble each other, so the bootstrap draws whole problems (10,000 times), not single bugs. That gives wider and more honest intervals than treating every bug as independent.

One thing to keep in mind when reading the results: the model's goal is the accepted program's execution, step by step, while Ochiai sees only which inputs fail. The same is true of every repair table in the README.

### Changes to the plan before any result was seen

- **A cap on the size of numbers.** The first run did not finish and saved nothing: in one of the 1,850 programs (a greatest common divisor), one of the edits squares a number on every pass of a loop, which fills the memory long before the tracer's 160 steps are over. `run` now stops a program once a number passes 100,000 bits and records an error, as the browser version always did. Rebuilding 27,200 stored traces of the random programs, and all 64,974 edits of the published test set, gives the same results with the cap as without it.
- **The control's random edit** is drawn with the bug's own number as the seed instead of one seed for all, so that a run can stop and go on.

### Added after the one-edit results on the trained inputs were seen

- **A wrong goal.** The model beating a random order inside Ochiai's lines does not show that it aims at the goal: it could simply have learned which kinds of edits tend to be repairs. So the same bugs are ranked again with the goal of an unrelated bug from another problem (drawn with the bug's number as the seed). Whatever is left of the gain then has nothing to do with the goal. This is exploratory: it was not part of the plan.

## Results

Of the 1,850 bugs, 1,532 show on the *trained* inputs and 833 of those (from 95 problems) can be repaired by one edit. On the *positive* inputs 1,020 (from 110 problems) can. A program has about 70 edits to choose from. Brackets are 95% intervals from drawing whole problems. The raw rows are in `runs/real/`, and `python scripts/real_bugs.py report` makes every number here from them.

**The main comparison: the model helps, a little.** Inside Ochiai's lines its first guess repairs 8.2% of the bugs, against 5.5% for Ochiai alone. The difference is 0.027 (0.012 to 0.044), above zero, so by the rule fixed beforehand the model helps. Most first guesses are still wrong.

One edit, *trained* inputs, plausible repairs:

| order | k = 1 | k = 5 | k = 10 | k = 20 |
|---|---|---|---|---|
| random | 0.034 (0.031 to 0.038) | 0.160 (0.145 to 0.177) | 0.296 (0.271 to 0.324) | 0.517 (0.480 to 0.558) |
| **Ochiai** (no learning) | 0.055 (0.048 to 0.064) | 0.247 (0.217 to 0.280) | 0.433 (0.389 to 0.483) | 0.686 (0.637 to 0.738) |
| model, mean of four | 0.051 (0.038 to 0.066) | 0.220 (0.195 to 0.250) | 0.388 (0.352 to 0.429) | 0.634 (0.586 to 0.685) |
| **Ochiai + model**, mean of four | 0.082 (0.064 to 0.103) | 0.308 (0.269 to 0.351) | 0.535 (0.479 to 0.597) | 0.790 (0.744 to 0.834) |
| gain over Ochiai | +0.027 (+0.012 to +0.044) | +0.061 (+0.038 to +0.084) | +0.102 (+0.075 to +0.129) | +0.104 (+0.072 to +0.138) |
| model over random | +0.017 (+0.006 to +0.030) | +0.060 (+0.040 to +0.082) | +0.092 (+0.067 to +0.118) | +0.117 (+0.084 to +0.149) |
| model over Ochiai | −0.004 (−0.016 to +0.009) | −0.027 (−0.059 to +0.003) | −0.044 (−0.091 to −0.001) | −0.052 (−0.107 to +0.000) |

The same, counting only correct repairs:

| order | k = 1 | k = 5 | k = 10 | k = 20 |
|---|---|---|---|---|
| random | 0.024 (0.021 to 0.028) | 0.113 (0.100 to 0.129) | 0.213 (0.189 to 0.240) | 0.380 (0.339 to 0.424) |
| **Ochiai** (no learning) | 0.038 (0.033 to 0.043) | 0.172 (0.152 to 0.194) | 0.305 (0.274 to 0.339) | 0.499 (0.459 to 0.544) |
| model, mean of four | 0.032 (0.023 to 0.043) | 0.154 (0.134 to 0.177) | 0.282 (0.247 to 0.323) | 0.472 (0.420 to 0.529) |
| **Ochiai + model**, mean of four | 0.052 (0.038 to 0.067) | 0.210 (0.177 to 0.243) | 0.382 (0.337 to 0.431) | 0.591 (0.538 to 0.647) |
| gain over Ochiai | +0.014 (+0.002 to +0.027) | +0.038 (+0.015 to +0.060) | +0.077 (+0.048 to +0.107) | +0.092 (+0.059 to +0.126) |
| model over random | +0.009 (+0.000 to +0.018) | +0.041 (+0.025 to +0.058) | +0.070 (+0.047 to +0.093) | +0.093 (+0.061 to +0.123) |
| model over Ochiai | −0.005 (−0.014 to +0.005) | −0.018 (−0.042 to +0.005) | −0.023 (−0.057 to +0.010) | −0.027 (−0.073 to +0.016) |

One edit, *positive* inputs, plausible repairs:

| order | k = 1 | k = 5 | k = 10 | k = 20 |
|---|---|---|---|---|
| random | 0.051 (0.043 to 0.059) | 0.219 (0.192 to 0.250) | 0.377 (0.338 to 0.420) | 0.596 (0.552 to 0.644) |
| **Ochiai** (no learning) | 0.069 (0.060 to 0.079) | 0.296 (0.263 to 0.334) | 0.490 (0.443 to 0.542) | 0.720 (0.671 to 0.771) |
| model, mean of four | 0.063 (0.045 to 0.086) | 0.253 (0.214 to 0.297) | 0.433 (0.385 to 0.486) | 0.692 (0.645 to 0.739) |
| **Ochiai + model**, mean of four | 0.083 (0.065 to 0.103) | 0.334 (0.288 to 0.384) | 0.572 (0.516 to 0.630) | 0.796 (0.746 to 0.842) |
| gain over Ochiai | +0.013 (−0.001 to +0.030) | +0.038 (+0.008 to +0.070) | +0.082 (+0.049 to +0.116) | +0.075 (+0.040 to +0.114) |
| model over random | +0.013 (−0.002 to +0.030) | +0.034 (+0.009 to +0.062) | +0.056 (+0.028 to +0.089) | +0.096 (+0.060 to +0.134) |
| model over Ochiai | −0.006 (−0.022 to +0.014) | −0.043 (−0.076 to −0.011) | −0.057 (−0.099 to −0.016) | −0.028 (−0.074 to +0.016) |

The control, random edits of the same accepted programs, *trained* inputs, plausible repairs (1,532 bugs):

| order | k = 1 | k = 5 | k = 10 | k = 20 |
|---|---|---|---|---|
| random | 0.026 (0.024 to 0.029) | 0.125 (0.113 to 0.139) | 0.238 (0.217 to 0.262) | 0.440 (0.404 to 0.481) |
| **Ochiai** (no learning) | 0.049 (0.042 to 0.055) | 0.226 (0.198 to 0.255) | 0.405 (0.359 to 0.450) | 0.655 (0.594 to 0.709) |
| model, mean of four | 0.052 (0.041 to 0.065) | 0.211 (0.186 to 0.239) | 0.355 (0.321 to 0.395) | 0.581 (0.536 to 0.631) |
| **Ochiai + model**, mean of four | 0.085 (0.067 to 0.105) | 0.293 (0.260 to 0.330) | 0.519 (0.471 to 0.571) | 0.758 (0.714 to 0.803) |
| gain over Ochiai | +0.036 (+0.022 to +0.052) | +0.067 (+0.047 to +0.090) | +0.114 (+0.087 to +0.143) | +0.103 (+0.073 to +0.135) |
| model over random | +0.026 (+0.016 to +0.037) | +0.086 (+0.066 to +0.108) | +0.117 (+0.091 to +0.145) | +0.140 (+0.107 to +0.174) |
| model over Ochiai | +0.003 (−0.007 to +0.015) | −0.015 (−0.043 to +0.012) | −0.050 (−0.095 to −0.003) | −0.074 (−0.132 to −0.012) |

Two edits, *trained* inputs, plausible repairs within B executions (200 bugs from 55 problems):

| order | B = 10 | B = 25 | B = 50 | B = 100 |
|---|---|---|---|---|
| random | 0.010 (0.002 to 0.019) | 0.032 (0.015 to 0.054) | 0.052 (0.029 to 0.082) | 0.097 (0.059 to 0.144) |
| **Ochiai** (no learning) | 0.013 (0.004 to 0.026) | 0.038 (0.015 to 0.070) | 0.073 (0.039 to 0.117) | 0.102 (0.061 to 0.153) |
| model, mean of four | 0.010 (0.001 to 0.022) | 0.024 (0.010 to 0.041) | 0.049 (0.024 to 0.080) | 0.077 (0.047 to 0.117) |
| **Ochiai + model**, mean of four | 0.014 (0.004 to 0.027) | 0.037 (0.016 to 0.067) | 0.065 (0.036 to 0.101) | 0.092 (0.055 to 0.142) |
| gain over Ochiai | +0.000 (−0.012 to +0.011) | −0.001 (−0.028 to +0.025) | −0.008 (−0.030 to +0.010) | −0.009 (−0.027 to +0.006) |
| model over random | +0.000 (−0.015 to +0.015) | −0.008 (−0.028 to +0.009) | −0.003 (−0.031 to +0.022) | −0.019 (−0.038 to −0.005) |
| model over Ochiai | −0.003 (−0.019 to +0.012) | −0.015 (−0.044 to +0.009) | −0.025 (−0.056 to +0.000) | −0.024 (−0.048 to −0.006) |

The goal of an unrelated bug, *trained* inputs, plausible repairs (added later, exploratory):

| order | k = 1 | k = 5 | k = 10 | k = 20 |
|---|---|---|---|---|
| random | 0.034 (0.031 to 0.038) | 0.160 (0.145 to 0.177) | 0.296 (0.271 to 0.324) | 0.517 (0.480 to 0.558) |
| **Ochiai** (no learning) | 0.055 (0.048 to 0.064) | 0.247 (0.217 to 0.280) | 0.433 (0.389 to 0.483) | 0.686 (0.637 to 0.738) |
| model, mean of four | 0.023 (0.015 to 0.032) | 0.130 (0.110 to 0.153) | 0.262 (0.226 to 0.304) | 0.489 (0.428 to 0.557) |
| **Ochiai + model**, mean of four | 0.048 (0.035 to 0.064) | 0.223 (0.189 to 0.262) | 0.410 (0.360 to 0.465) | 0.680 (0.622 to 0.738) |
| gain over Ochiai | −0.007 (−0.018 to +0.005) | −0.024 (−0.050 to −0.001) | −0.023 (−0.058 to +0.007) | −0.006 (−0.035 to +0.021) |
| model over random | −0.012 (−0.018 to −0.004) | −0.030 (−0.045 to −0.015) | −0.035 (−0.060 to −0.010) | −0.028 (−0.072 to +0.012) |

### What this says

- **The order found on random programs holds on real mistakes.** Ochiai with the model is best, Ochiai alone comes next, then the model alone, then random. The gain over Ochiai grows from 3 points at the first try to 10 points at ten tries.
- **Alone, the model is not better than Ochiai**, which learns nothing. At ten tries it is worse on both sets of inputs.
- **The gain has to do with the goal.** Given the goal of another bug, the model falls below random (up to ten tries) and adds nothing to Ochiai. So it does not just prefer edits that tend to be repairs.
- **The gain at the first guess is not solid.** On the *positive* inputs it is 0.013 (−0.001 to 0.030), which shows no difference. On the *trained* inputs, two of the four models (the ones with the rollout loss) do not show it when taken alone. From ten tries on, it is there on both sets and with all four models.
- **Two edits: no help.** Where no single edit repairs a bug, the search finds a repair for about one bug in ten within 100 executions, and the model does not improve on Ochiai. Alone it is worse than random at 100. On random programs the model did help here, so that result does not carry over.
- **Real mistakes are about as hard as random ones.** The control gives similar numbers, so for this model the source of the mistake matters less than the programs do.
- **A plausible repair is often not a correct one.** About a third of the bugs repaired on four inputs still fail elsewhere on the grid.

### Limits

- The programs are short contest answers that fit a language with integers and two arguments: 1,850 of 50,751 pairs read. Nothing here speaks for real repositories.
- Several people make the same mistake in the same easy problem. Identical programs were merged and the intervals draw whole problems, but the averages still lean towards popular problems.
- The model sees the accepted program's execution step by step. Someone repairing a real bug has only the expected outputs.
