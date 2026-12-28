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
