---
name: cnp-variants
description: Variant analysis that searches a codebase for other places with the same root cause as one known bug or vulnerability, and proposes a rule to stop the class from returning. Use after a bug is confirmed or fixed, after an advisory, CVE or incident, or when the user asks whether the same problem exists elsewhere. Needs one known instance. Not for open-ended bug hunting (use cnp-bugs-hunter).
license: MIT
compatibility: Needs git and Node.js 18 or newer. gh is optional, for pull request targets and comments. Works in any agent that loads Agent Skills.
metadata:
  author: poshan0126
  version: "0.0.1"
---

# cnp-variants

Given one confirmed defect, find the others like it.

## Rules

These hold for every step.

- **Edit nothing outside `.cnp/`** unless the user asked for a fix in this conversation. That covers source, tests, config, and report files at the repository root. The user may have uncommitted work, and a review that changes it cannot be trusted.
- **Report doubt, do not drop it.** A plausible defect you cannot fully prove is reported at confidence 50 as needs validation, with the reason it may be unlikely. Drop a finding only when a quoted line shows it cannot happen. Missing a real bug costs more than one extra line in the report.
- **Stay inside the scope the user gives.** When they name files or folders, every finding must be in them. Read code outside the scope only to confirm a finding inside it. A problem you notice outside goes in one line under "Outside the requested scope" at the end, never in the findings.
- **Run each script as one plain command:** `node <skill folder>/scripts/<name>.mjs ...`, with the full path. No `cd`, `&&`, pipes or shell variables around it. Many agents approve a command by its first word and refuse chained ones.

File paths in this skill are relative to this skill's folder. Run each script by its full path, from the repository under review: `node <skill folder>/scripts/<name>.mjs`. Every script has `--help`. Relative paths given to a script are taken from the repository root.

## Steps

1. From a fixing commit: read the diff and state what was wrong before it.
2. Follow `references/variants.md` steps 1 to 5.
3. Verify each candidate.
4. `node scripts/findings.mjs validate` then `merge`.
5. Report: confirmed variants, candidates ruled out and why, searches with no hits, and the prevention rule.

## Input

A finding (cnp format or described), a fixing commit (`--commit SHA`), or an advisory. No confirmed instance: stop and ask for one, or run a hunt first.

## Files

Read first: [safety](references/safety.md), [variants](references/variants.md).

| Read | When |
| --- | --- |
| [verification](references/verification.md), [severity](references/severity.md) | Before confirming a candidate |
| [report](references/report.md) | Before writing findings |

## Scripts

Run them, do not read them. Each prints one summary line or JSON. Run with `--help` for options.

- `scripts/findings.mjs`: Validate findings and merge them by root cause
- `scripts/gate.mjs`: Write the report and SARIF and set the exit code

## Gotchas

- `scripts/...` means this skill's folder. If the repository under review has its own `scripts/` folder, a bare `node scripts/<name>.mjs` typed at its root runs the wrong file or fails.
- A search that returns nothing may be a wrong search. Test it on the known instance first.
- When the known instance is already fixed, the search has nothing to match in the current tree. Read the code before the fix with `git show <fix-sha>^:<path>`.
- Generated, vendored and minified files produce most of the noise. Exclude them before generalizing.

## Output

`findings.json` with one finding per confirmed variant, plus the summary from step 5 in chat.
