# Contributing to hgc-jepa

Thanks for helping. This file covers how to set up, what a good change looks like, and how it gets merged.

## Set up

```bash
python -m venv .venv && . .venv/bin/activate
pip install torch --index-url https://download.pytorch.org/whl/cpu
pip install -e ".[dev]"
```

## Before you open a pull request

```bash
pytest               # unit tests (SSD = recurrence, SIGReg detects collapse, tracing, planning, …)
ruff check .
ruff format --check .
```

`ruff check . && ruff format --check . && pytest` runs the same checks as CI. Formatting is automatic (`npm run format` / `ruff format .`); please don't hand-format.

Results in the README come from `python -m hgcjepa.experiments` and `hgcjepa plan-eval` on the held-out test set. A change that affects results must rerun them and update the tables, including results that get worse; tune only on the validation set (seed 999999), never on the test set.

## Pull requests

- One topic per pull request, with a test that fails before your change and passes after it.
- Describe what changed and why in plain words; link the issue it fixes.
- Update `CHANGELOG.md` under **Unreleased** for anything a user would notice.
- Commit messages follow [Conventional Commits](https://www.conventionalcommits.org/) (`feat:`, `fix:`, `docs:`, `test:`, `chore:` …).
- Sign off every commit (`git commit -s`). By signing off you certify the [Developer Certificate of Origin](https://developercertificate.org/): you wrote the change or have the right to submit it under this project's licence.

## Reporting bugs and asking for features

Use the issue forms. For security problems, do **not** open an issue: see [SECURITY.md](SECURITY.md).

## Code of conduct

This project follows the [Contributor Covenant](CODE_OF_CONDUCT.md). By taking part you agree to it.
