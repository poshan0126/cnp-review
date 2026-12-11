---
name: cnp-scan-pr
description: Full pre-merge review of one pull request, commit, branch or uncommitted change across code review, security, bugs, tests and simplification, with every finding verified and one pass or block verdict. Use when the user asks for a full or complete review, a scan, a merge gate, or whether a change is safe to merge. Not for one concern only (use the matching cnp skill) or a whole repository (use cnp-scan-repo).
license: MIT
compatibility: Needs git and Node.js 18 or newer. gh is optional, for pull request targets and comments. Works in any agent that loads Agent Skills.
metadata:
  author: poshan0126
  version: "0.0.1"
---

# cnp-scan-pr

Review one change. Three independent passes, each with one question, then merge, check and report. Separate passes find more than one long pass, because each misses different things.

## Rules

These hold for every step.

- **Run the three passes on every change, whatever its size.** A small diff is not a reason to read it once yourself. In testing, skipping the passes because a diff looked small was the most common reason a review missed a real bug. The passes are what this skill adds over a plain read. If you cannot start subagents, run the passes one after another, but run all three.
- **Edit nothing outside `.cnp/`** unless the user asked for a fix in this conversation. That covers source, tests, config, and report files at the repository root. The user may have uncommitted work, and a review that changes it cannot be trusted.
- **Report doubt, do not drop it.** A plausible defect you cannot fully prove is reported at confidence 50 as needs validation, with the reason it may be unlikely. Drop a finding only when a quoted line shows it cannot happen. Missing a real bug costs more than one extra line in the report.
- **Stay inside the scope the user gives.** When they name files or folders, every finding must be in them. Read code outside the scope only to confirm a finding inside it. A problem you notice outside goes in one line under "Outside the requested scope" at the end, never in the findings.
- **Run each script as one plain command:** `node <skill folder>/scripts/<name>.mjs ...`, with the full path. No `cd`, `&&`, pipes or shell variables around it. Many agents approve a command by its first word and refuse chained ones.
- **Read and search with your own file tools, or one plain command at a time.** Many agents refuse a shell command that chains `cd`, `&&` or pipes, and a refused command loses the evidence you wanted.

File paths in this skill are relative to this skill's folder. Run each script by its full path, from the repository under review: `node <skill folder>/scripts/<name>.mjs`. Every script has `--help`. Relative paths given to a script are taken from the repository root.

## Steps

1. **Set up, in one command:** `node <skill folder>/scripts/passes.mjs start [target]`. It resolves the change, runs the lead, gate-integrity and blast-radius scripts, writes the three pass prompts, and prints the run folder and the exact subagent prompts. If it fails, say why in the report and run the passes on `git diff` instead.
2. **Three passes, as three subagents.** The passes are the review. Do not merge them into one read of the diff.
   - Start three subagents in one message, so they run at the same time. Give each only the prompt `start` printed: `Read .cnp/runs/<id>/pass-<x>.prompt.md and do exactly what it says.` Wait for all three to finish. Do not run them in the background and end your turn.
   - Pass A asks what values reach the change: delimiters inside values, lists where strings are expected, empty, old rows. Pass B asks who and what depends on it: every caller, and every runtime, platform and version it ships to. Pass C asks what the new code does differently: every branch, early return, exception and state change, old against new. Each pass also reports any security defect or weakened test it sees.
   - With no subagents, run the passes one after another. Read each prompt file and the diff fresh before each pass, and write its result file before the next.
3. **Merge and check.** `node <skill folder>/scripts/passes.mjs merge --run .cnp/runs/<id>`. If it names a missing pass, run that pass and merge again. It numbers every candidate (A1, B3...). Group them into findings as in Merge and Check in `references/passes.md`: two ids share a finding only when one fix fixes both, and ids from the same pass need a `same_fix` sentence to share one. Checking ranks findings. It does not delete them.
   Then `node <skill folder>/scripts/passes.mjs cover --run .cnp/runs/<id>`. Every id must be in a finding's `candidates` list or in `set_aside` with the quoted line that rules it out. Fix what it names and run it again until it passes. In testing, the passes found bugs that the final report then lost while merging; this check stops that.
4. **Report.** Write `.cnp/runs/<id>/findings.json` in the format in `references/report.md`. Give the chat summary from that file, starting with the merge summary line (`Passes: A 4, B 2, C 5 (subagents)`), then: verdict, every finding ranked (low and needs-validation ones included), then what was not reviewed. With `--ci`, run `node <skill folder>/scripts/findings.mjs validate` and `node <skill folder>/scripts/gate.mjs`, and fix what `validate` names until it passes.

With `--deep`, after step 3 also: the domain role passes in `references/roles.md`, variant search for confirmed medium-or-higher findings, the second opinion if configured, and the failing-check analysis (`gh pr checks`).

A review takes several minutes and several times the tokens of a quick read. That is expected and is what finds the bugs a quick read misses. Do not shorten any step for time or cost, and do not mention a budget unless the user set one.

## Arguments

Options can arrive as flags or as plain words in the request. Both mean the same.

| Argument | Meaning |
| --- | --- |
| (none) | Current branch against the default branch, plus uncommitted and untracked work |
| `--pr N` | A GitHub pull request (needs `gh`) |
| `--commit SHA`, `--range A..B`, `--staged` | One commit, a range, or staged changes |
| `--deep` | Add the domain role passes, variant search, second opinion and failing-check analysis |
| `--ci` | Also write SARIF and exit with the gate's code |
| `--comment` | Post inline PR comments |
| `--fix` | After the report, offer fixes one at a time |

## Files

Read first: [passes](references/passes.md). Read the others only when the step names them.

| Read | When |
| --- | --- |
| [safety](references/safety.md) | Before step 1 |
| [report](references/report.md) | Step 4 |
| [severity](references/severity.md) | Step 3, to pick severity and confidence |
| [checklist-security](references/checklist-security.md), [checklist-tests](references/checklist-tests.md) | Only when the change touches auth, input handling, secrets, or tests and CI |
| [change-mode](references/change-mode.md), [roles](references/roles.md), [orchestration](references/orchestration.md), [verification](references/verification.md), [false-positives](references/false-positives.md), [checklist-code-review](references/checklist-code-review.md), [checklist-bugs](references/checklist-bugs.md), [checklist-simplify](references/checklist-simplify.md), [variants](references/variants.md) | Only with `--deep` |
| [second-opinion](references/second-opinion.md) | Only with `--deep` when a second opinion is configured |
| [ci](references/ci.md) | Only with `--ci` or when setting up CI |
| [fixing](references/fixing.md) | Only with `--fix` |
| [context](references/context.md), [threat-model-format](references/threat-model-format.md) | When `.cnp/context.md` or `SECURITY_MODEL.md` exists |
| [sec-business-logic](references/sec-business-logic.md), [sec-web-auth](references/sec-web-auth.md), [sec-ai-agents](references/sec-ai-agents.md), [sec-data-lifecycle](references/sec-data-lifecycle.md), [sec-infra-supply-chain](references/sec-infra-supply-chain.md), [sec-native-protocols](references/sec-native-protocols.md), [framework-defaults](references/framework-defaults.md) | As [checklist-security](references/checklist-security.md) directs |

## Scripts

Run them, do not read them. Each prints one summary line or JSON. Run with `--help` for options.

- `scripts/diff-packet.mjs`: Resolve the change. Writes `packet.json` and `diff.patch`
- `scripts/gate-integrity.mjs`: List signs of weakened tests and gates in a patch
- `scripts/leads.mjs`: List dangerous patterns, secret shapes and installed scanners
- `scripts/blast-radius.mjs`: List references to changed symbols outside the change
- `scripts/deps.mjs`: List dependencies and the packages a change adds. `--online` checks registries and OSV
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
- With `--scope hunk`, a finding with no `line` cannot block. Set `line` on every finding.
- `scripts/deps.mjs` without `--online` looks nothing up. An offline run cannot tell whether a package exists or has advisories, so report those as not checked.
- A second opinion runs in a clean worktree at HEAD. Uncommitted work reaches it only through `--patch`.
- `scripts/passes.mjs merge` exits 4 until `pass-a.json`, `pass-b.json` and `pass-c.json` all exist with non-empty `read` and `checked` lists. Run the pass it names. Do not write the files by hand to get past it.
- `scripts/passes.mjs cover` exits 4 while any candidate id is missing from the findings and from `set_aside`. A set-aside entry needs a quoted line; "unlikely" is not one.
