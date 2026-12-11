---
name: cnp-bugs-hunter
description: Bug hunt for defects that cause wrong results, crashes, data loss or hangs, such as broken assumptions, race conditions, state-machine gaps, unit and time errors and error-handling holes, in one change or a whole repository. Use when the user asks to find bugs, check for regressions or edge cases, or asks what could break in production. Not for one known failure (use cnp-debug) or security (use cnp-security-audit).
license: MIT
compatibility: Needs git and Node.js 18 or newer. gh is optional, for pull request targets and comments. Works in any agent that loads Agent Skills.
metadata:
  author: poshan0126
  version: "0.0.1"
---

# cnp-bugs-hunter

Find defects with the input that triggers each one, the wrong result, and the fix.

## Rules

These hold for every step.

- **Run the three passes on every change, whatever its size.** A small diff is not a reason to read it once yourself. In testing, skipping the passes because a diff looked small was the most common reason a review missed a real bug. The passes are what this skill adds over a plain read. If you cannot start subagents, run the passes one after another, but run all three.
- **Edit nothing outside `.cnp/`** unless the user asked for a fix in this conversation. That covers source, tests, config, and report files at the repository root. The user may have uncommitted work, and a review that changes it cannot be trusted.
- **Report doubt, do not drop it.** A plausible defect you cannot fully prove is reported at confidence 50 as needs validation, with the reason it may be unlikely. Drop a finding only when a quoted line shows it cannot happen. Missing a real bug costs more than one extra line in the report.
- **Stay inside the scope the user gives.** When they name files or folders, every finding must be in them. Read code outside the scope only to confirm a finding inside it. A problem you notice outside goes in one line under "Outside the requested scope" at the end, never in the findings.
- **Run each script as one plain command:** `node <skill folder>/scripts/<name>.mjs ...`, with the full path. No `cd`, `&&`, pipes or shell variables around it. Many agents approve a command by its first word and refuse chained ones.
- **Read and search with your own file tools, or one plain command at a time.** Many agents refuse a shell command that chains `cd`, `&&` or pipes, and a refused command loses the evidence you wanted.

File paths in this skill are relative to this skill's folder. Run each script by its full path, from the repository under review: `node <skill folder>/scripts/<name>.mjs`. Every script has `--help`. Relative paths given to a script are taken from the repository root.

Pick the mode from the request. A PR, diff, commit or "my changes": Change. A folder or "the codebase": Full.

## Change

1. `references/change-mode.md` sections 1 to 6. `blast-radius.json` lists the callers to read.
2. Passes A (inputs), B (callers) and C (behavior), as three subagents: `node <skill folder>/scripts/passes.mjs prompt --run .cnp/runs/<id> --pass a` (and `b`, `c`), then give each subagent only `Read .cnp/runs/<id>/pass-<x>.prompt.md and do exactly what it says.` Use `references/checklist-bugs.md` for pass C. With no subagents, run them one after another as `references/passes.md` says.
3. `node <skill folder>/scripts/passes.mjs merge --run .cnp/runs/<id>`, then Merge and Check from `references/passes.md`, then `node <skill folder>/scripts/passes.mjs cover --run .cnp/runs/<id>` until every candidate is in a finding or set aside with a quoted line. For a claim about a library, read the installed version.
4. Variant search for confirmed medium-or-higher bugs.
5. Merge, gate, report.

## Full

1. `references/full-mode.md` sections 1 to 3 with domain `bugs`.
2. Verify, `production-critic`, variants.
3. Merge, gate, report.

## Proof (`--prove`)

For each confirmed bug, write the smallest test that fails because of it. Run it only with the user's yes. A test that passes means the finding is wrong or the test is: settle which, and update the finding.

## Arguments

Options can arrive as flags or as plain words in the request. Both mean the same.

| Argument | Meaning |
| --- | --- |
| (none), `--pr N`, `--commit SHA`, `--range A..B`, `--staged` | Hunt in one change and its direct callers |
| `--full`, `--path DIR` | Hunt across the repository or a folder, in risk order |
| `--since last`, `--resume` | Only what changed, or continue an unfinished hunt |
| `--prove` | With the user's yes, write a failing test for each confirmed bug |
| `--ci`, `--second-opinion`, `--fix` | Gate exit code, second model, offer fixes |

## Files

Read first: [safety](references/safety.md), [checklist-bugs](references/checklist-bugs.md), [passes](references/passes.md), [verification](references/verification.md).

| Read | When |
| --- | --- |
| [change-mode](references/change-mode.md) | Hunting in a change |
| [full-mode](references/full-mode.md) | `--full`, `--path`, `--since`, `--resume` |
| [roles](references/roles.md), [orchestration](references/orchestration.md) | Before dispatching passes |
| [severity](references/severity.md), [false-positives](references/false-positives.md), [report](references/report.md) | Before rating and writing findings |
| [variants](references/variants.md) | After a confirmed medium-or-higher bug |
| [context](references/context.md) | When `.cnp/context.md` exists |
| [second-opinion](references/second-opinion.md), [fixing](references/fixing.md) | Only with `--second-opinion` or `--fix` |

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
- `scripts/agents.mjs`: Detect agent CLIs, run a read-only second opinion, read or save config
- `scripts/passes.mjs`: Set up a review in one command, write the pass prompts, merge the three results and check that no candidate was lost. Refuses until all three passes exist

## Gotchas

- `scripts/...` means this skill's folder. If the repository under review has its own `scripts/` folder, a bare `node scripts/<name>.mjs` typed at its root runs the wrong file or fails.
- With no target, `scripts/diff-packet.mjs` includes uncommitted and untracked files. A dirty checkout changes what is reviewed. Pin the target with `--commit` or `--range` when that matters.
- `--pr N` checks nothing out. The working tree may be on another branch, so read changed files with `git show <head>:<path>`.
- Zero leads does not mean clean. The lead scripts match text patterns and miss anything phrased differently.
- `scripts/blast-radius.mjs` finds references by name. It misses dynamic calls and re-exports under another name, and reports unrelated symbols that share the name.
- Gate exit 3 is not a pass. It means a changed file is missing from `coverage.json` or a unit is still pending.
- `findings.mjs validate` rejects confidence 75 or 100 without a quote copied from the file, and a fingerprint that ends in a line number.
- The library in `node_modules` or `site-packages` can differ from the lockfile when dependencies were not installed. Check the lockfile version before trusting what the installed source shows.
- `scripts/passes.mjs merge` exits 4 until `pass-a.json`, `pass-b.json` and `pass-c.json` all exist with non-empty `read` and `checked` lists. Run the pass it names. Do not write the files by hand to get past it.
- `scripts/passes.mjs cover` exits 4 while any candidate id is missing from the findings and from `set_aside`. A set-aside entry needs a quoted line; "unlikely" is not one.

## Output

`REPORT.md` and `findings.json` in the run or scan folder, plus the chat summary. Each bug has its trigger, wrong result, quoted line and fix.
