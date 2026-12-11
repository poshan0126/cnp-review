# What these skills do on your machine

Read this before installing. It lists every action the package takes outside reading the repository under review.

## Files written

- `.cnp/` in the repository under review: packets, findings, reports, scan ledgers.
- `~/.config/cnp-review/config.json` or `.cnp/config.json`: the second-opinion choice. `cnp-setup` writes it, after asking. No keys or tokens are stored.
- A temporary git worktree for each second-opinion run, removed after the run.

Nothing else is written unless you ask for a fix (`--fix`, `--harden`) or approve a threat model file.

## Programs run

- `git`, read-only commands, plus `git worktree add` and `remove` for second-opinion runs.
- `gh`, only for pull request targets, comments (`--comment`) and CI logs.
- An AI coding CLI you chose in `cnp-setup`, with read-only flags, inside the temporary worktree. The script refuses bypass flags.
- Your project's tests or scanners, only after you say yes in that session.

## Permissions

No skill sets `allowed-tools`. Your agent asks before each script runs, by its own permission rules. Pre-approve the scripts only after reading them.

## Network

- None by default.
- `scripts/deps.mjs --online` sends package names and versions to the public npm, PyPI, crates.io, Go proxy and RubyGems registries and to `api.osv.dev`. The skill asks first.
- A second-opinion run sends the code under review to the provider of the CLI you chose. `cnp-setup` tells you before saving.
- `gh` talks to GitHub when you use `--pr` or `--comment`.

## Reporting a problem

Open an issue at https://github.com/poshan0126/cnp-review/issues. For a vulnerability in the scripts, use a private security advisory on the repository.
