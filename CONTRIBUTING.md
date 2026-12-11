# Contributing

Thanks for helping. Read this first: it is short.

## Most wanted: review reports

A missed bug or a false alarm is the most useful thing you can send. Open a **Missed or wrong finding** issue with the agent, model, effort level, the change (link it if public) and the review output. Each report becomes a test case.

## Pull requests

- **Small fixes** (a typo, a script bug, a new agent's folder rules): open a PR.
- **Behavior changes** (review rules, passes, new skills): open an issue first. Every rule exists because of a measured failure. The maintainer runs a private benchmark before merging, so these PRs wait for that run.

Every PR must:

1. Say what real review, failure or user need motivated it.
2. Edit `engine/`, not the generated copies in `skills/*/scripts`, `references` or `assets`. Then run `npm run sync`.
3. Pass `npm run check`.
4. Add no dependencies. The scripts are zero-dependency on purpose.
5. Keep the writing style: short sentences, no filler words, no em dashes. The lint checks this in skills and references.
6. Not weaken `engine/references/safety.md` or the refused-flag list in `engine/scripts/agents.mjs`.

## AI-assisted contributions

AI help is welcome. This is a tool for coding agents. The rules:

- A human reads, understands and stands behind every line before submitting.
- The PR names the real case that motivated it. No speculative "improvements".
- PRs written mostly by an agent only for issues the maintainer has accepted.
- No AI-written issue or PR text that you have not read. Low-effort or unread submissions are closed without review.

## Sign-off

Sign off each commit to certify the [Developer Certificate of Origin](https://developercertificate.org): you wrote the change or have the right to submit it under the MIT License.

```bash
git commit -s -m "Fix: blast-radius misses default exports"
```

## Security

Do not open a public issue for a vulnerability. See [SECURITY.md](SECURITY.md).

## Conduct

This project follows the [Code of Conduct](CODE_OF_CONDUCT.md).
