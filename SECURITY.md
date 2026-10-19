# Security policy

## Supported versions

Security fixes go into the latest release. Older releases are not patched; please upgrade.

## Reporting a vulnerability

Please report vulnerabilities **privately** through GitHub: open the repository's **Security** tab and choose **Report a vulnerability** (private vulnerability reporting). Do not open a public issue or pull request for a vulnerability.

Include what you found, how to reproduce it, the version or commit, and the impact you expect. We aim to:

- acknowledge your report within **3 working days**,
- confirm or rule out the issue and share a plan within **10 working days**,
- release a fix and publish a GitHub Security Advisory (with a CVE where appropriate), crediting you unless you prefer otherwise.

Scope: the model, training, evaluation and planning code. Vulnerabilities in third-party dependencies should also be reported upstream; tell us too if hgc-jepa is affected.

## Supply chain

Releases are built by GitHub Actions from tagged commits, with build provenance attestations (`gh attestation verify`). CI actions are pinned to commit SHAs, dependencies are kept current by Dependabot, and the repository is scanned by CodeQL and OpenSSF Scorecard.
