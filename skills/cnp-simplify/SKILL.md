---
name: cnp-simplify
description: Simplification review that finds dead code, duplication, needless layers, early generality, reinvented helpers and tangled control flow, and proposes smaller code with the same behavior. Use when the user asks to simplify, clean up, deduplicate, remove dead code or refactor for readability, or says code is over-engineered. Suggestions only unless asked to apply. Not for bugs or correctness (use cnp-code-review).
license: MIT
compatibility: Needs git and Node.js 18 or newer. gh is optional, for pull request targets and comments. Works in any agent that loads Agent Skills.
metadata:
  author: poshan0126
  version: "0.0.1"
---

# cnp-simplify

Propose simplifications that keep behavior the same. Apply them only on request.

## Rules

These hold for every step.

- **Edit nothing outside `.cnp/`** unless the user asked for a fix in this conversation. That covers source, tests, config, and report files at the repository root. The user may have uncommitted work, and a review that changes it cannot be trusted.
- **Stay inside the scope the user gives.** When they name files or folders, every finding must be in them. Read code outside the scope only to confirm a finding inside it. A problem you notice outside goes in one line under "Outside the requested scope" at the end, never in the findings.
- **Run each script as one plain command:** `node <skill folder>/scripts/<name>.mjs ...`, with the full path. No `cd`, `&&`, pipes or shell variables around it. Many agents approve a command by its first word and refuse chained ones.

File paths in this skill are relative to this skill's folder. Run each script by its full path, from the repository under review: `node <skill folder>/scripts/<name>.mjs`. Every script has `--help`. Relative paths given to a script are taken from the repository root.

## Steps

1. Build the packet (change) or the map (full).
2. Read the code in scope in full. For each candidate, check callers: `node scripts/blast-radius.mjs --packet <run>` in change mode, `git grep` in full mode. "Unused" needs a search that includes dynamic use: strings, reflection, config, exports.
3. Write each suggestion as a finding: location, change, before and after, what it removes, why behavior is unchanged.
4. Full mode: rank by lines and concepts removed against risk.
5. Merge and report. `--fix`: follow `references/fixing.md`.

## Arguments

Options can arrive as flags or as plain words in the request. Both mean the same.

| Argument | Meaning |
| --- | --- |
| (none), `--pr N`, `--commit SHA`, `--range A..B`, `--staged` | Simplify the changed code and what it touches |
| `--full`, `--path DIR` | Rank candidates across the repository or a folder |
| `--fix` | Apply approved suggestions one at a time |

## Files

Read first: [safety](references/safety.md), [checklist-simplify](references/checklist-simplify.md).

| Read | When |
| --- | --- |
| [change-mode](references/change-mode.md) | Sections 1 and 3, for a change |
| [full-mode](references/full-mode.md) | Sections 1 and 3, for `--full` or `--path` |
| [report](references/report.md), [severity](references/severity.md) | Before writing findings |
| [fixing](references/fixing.md) | Only with `--fix` |

## Scripts

Run them, do not read them. Each prints one summary line or JSON. Run with `--help` for options.

- `scripts/diff-packet.mjs`: Resolve the change. Writes `packet.json` and `diff.patch`
- `scripts/gate-integrity.mjs`: List signs of weakened tests and gates in a patch
- `scripts/leads.mjs`: List dangerous patterns, secret shapes and installed scanners
- `scripts/blast-radius.mjs`: List references to changed symbols outside the change
- `scripts/deps.mjs`: List dependencies and the packages a change adds. `--online` checks registries and OSV
- `scripts/repo-map.mjs`: Split the repository into risk-ranked units and start the ledger
- `scripts/ledger.mjs`: Record unit coverage and show what is left
- `scripts/findings.mjs`: Validate findings and merge them by root cause
- `scripts/gate.mjs`: Write the report and SARIF and set the exit code

## Gotchas

- `scripts/...` means this skill's folder. If the repository under review has its own `scripts/` folder, a bare `node scripts/<name>.mjs` typed at its root runs the wrong file or fails.
- An export with no references in this repository can still be public API: check the package entry points and `exports` map before calling it dead.
- Frameworks reach code without a call site: decorators, dependency injection, routes and handlers found by file name, reflection, string lookups.
- Two blocks that look the same can differ in one edge case. Diff them line by line before proposing a merge.

## Output

A ranked list of suggestions in chat and in `findings.json`. No file changes without `--fix`.
