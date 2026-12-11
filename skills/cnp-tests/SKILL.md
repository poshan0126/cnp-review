---
name: cnp-tests
description: Test and CI gate review that finds tests removed, skipped or weakened, assertions that cannot fail, regenerated snapshots, loosened thresholds and missing tests for new behavior. Can also write tests. Use when the user asks to review or audit tests, find coverage gaps, add tests, or check whether a change that turns CI green is a real fix. Not for finding why one test fails (use cnp-debug).
license: MIT
compatibility: Needs git and Node.js 18 or newer. gh is optional, for pull request targets and comments. Works in any agent that loads Agent Skills.
metadata:
  author: poshan0126
  version: "0.0.1"
---

# cnp-tests

Check that the tests can fail and that they test what changed.

## Rules

These hold for every step.

- **Edit nothing outside `.cnp/`** unless the user asked for a fix in this conversation. That covers source, tests, config, and report files at the repository root. The user may have uncommitted work, and a review that changes it cannot be trusted.
- **Report doubt, do not drop it.** A plausible defect you cannot fully prove is reported at confidence 50 as needs validation, with the reason it may be unlikely. Drop a finding only when a quoted line shows it cannot happen. Missing a real bug costs more than one extra line in the report.
- **With `--harden`, add or change test files only.** If a new test fails because of a bug in product code, report the bug and ask before changing product code. A test changed to match broken code hides the bug.
- **Stay inside the scope the user gives.** When they name files or folders, every finding must be in them. Read code outside the scope only to confirm a finding inside it. A problem you notice outside goes in one line under "Outside the requested scope" at the end, never in the findings.
- **Run each script as one plain command:** `node <skill folder>/scripts/<name>.mjs ...`, with the full path. No `cd`, `&&`, pipes or shell variables around it. Many agents approve a command by its first word and refuse chained ones.

File paths in this skill are relative to this skill's folder. Run each script by its full path, from the repository under review: `node <skill folder>/scripts/<name>.mjs`. Every script has `--help`. Relative paths given to a script are taken from the repository root.

Pick the mode from the request. Tests of a PR, diff or commit: Change. "Are our tests good" or a test folder: Suite audit. "Add tests": Writing tests.

## Change

1. `references/change-mode.md` sections 1 to 4. `gate-leads.json` is the starting list.
2. Read every changed test and gate file in full. Settle each lead: real, or not.
3. For each new branch, error path and guard in the source diff, name the test that fails if it breaks, or report the missing case.
4. Verify, merge, gate, report. Gate relaxations are Question items.

## Suite audit

1. `node scripts/repo-map.mjs --out .cnp/scans/<date>` then `node scripts/leads.mjs --map .cnp/scans/<date>/map.json --out .cnp/scans/<date>/leads.json`.
2. The full-mode section of the checklist, riskiest modules first.
3. Verify, merge, gate, report: weak tests, untested critical paths, duplicate coverage, tests to delete.

## Writing tests (`--harden`)

Follow the last section of the checklist. Show the red run and the green run for each test. Do not change product code to make a test pass without asking.

## Arguments

Options can arrive as flags or as plain words in the request. Both mean the same.

| Argument | Meaning |
| --- | --- |
| (none), `--pr N`, `--commit SHA`, `--range A..B`, `--staged` | Review the tests of one change, and its gate changes |
| `--full`, `--path DIR` | Audit the test suite |
| `--harden` | Write missing tests, with the user's yes to run them |
| `--mutate` | With the user's yes, mutation-test the riskiest modules |
| `--ci`, `--comment`, `--fix` | Gate exit code, PR comments, offer fixes |

## Files

Read first: [safety](references/safety.md), [checklist-tests](references/checklist-tests.md).

| Read | When |
| --- | --- |
| [change-mode](references/change-mode.md) | Reviewing a change |
| [full-mode](references/full-mode.md) | `--full` or `--path` |
| [orchestration](references/orchestration.md) | Before dispatching passes |
| [verification](references/verification.md), [severity](references/severity.md), [false-positives](references/false-positives.md), [report](references/report.md) | Before verifying and writing findings |
| [fixing](references/fixing.md) | Only with `--fix` or `--harden` |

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
- `scripts/gate-integrity.mjs` counts assertion lines. A test moved to another file shows as assertions removed in one place and added in another. Read both hunks before reporting.
- A regenerated snapshot is expected when the source output changed on purpose. Check the source diff before calling it a weakened test.
- A run with zero tests can exit 0 (`go test` with no test files, Jest with `--passWithNoTests`). Pytest exits 5 when it collects nothing. Read the count, not only the exit code.
- The flip-a-condition check edits code. Do it in a scratch copy and restore, and only with the user's yes.

## Output

`REPORT.md` and `findings.json` in the run or scan folder, plus the chat summary. Gate changes appear as questions. With `--harden`, the new test files and their red and green runs.
