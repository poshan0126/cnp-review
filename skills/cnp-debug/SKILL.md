---
name: cnp-debug
description: Root-cause debugging of one known failure, such as a failing test, a red CI run, an error, a crash or a regression, by reading logs, reproducing, tracing the bad value and testing one hypothesis at a time before any fix. Use when the user says something is broken, failing, flaky or stopped working, pastes an error, or asks to make a failing test or build pass, even when they only say to fix it. Not for hunting unknown bugs (use cnp-bugs-hunter).
license: MIT
compatibility: Needs git and Node.js 18 or newer. gh is optional, for pull request targets and comments. Works in any agent that loads Agent Skills.
metadata:
  author: poshan0126
  version: "0.0.1"
---

# cnp-debug

State the root cause with evidence. Then fix.

## Rules

These hold for every step.

- **Never weaken, skip or delete a test to make it pass.** The failing test is the evidence. Change product code only after the root cause is stated, and only the code the cause needs.
- **Stay inside the scope the user gives.** Fix the failure they named. Report other problems you notice in one line at the end.
- **Run each script as one plain command:** `node <skill folder>/scripts/<name>.mjs ...`, with the full path. No `cd`, `&&`, pipes or shell variables around it. Many agents approve a command by its first word and refuse chained ones.

File paths in this skill are relative to this skill's folder. Run each script by its full path, from the repository under review: `node <skill folder>/scripts/<name>.mjs`. Every script has `--help`. Relative paths given to a script are taken from the repository root.

## 1. Investigate

1. Read the whole error, stack trace and log. CI: `gh run view --log-failed`.
2. Reproduce with the smallest command or input. Running project code needs the user's yes. Without it, reason from logs and code and say the cause is unconfirmed.
3. What changed: recent commits in the failing area, dependency and config changes, differences between where it works and where it fails.
4. A known good commit and a runnable check: `git bisect start <bad> <good>`, then `git bisect run <check>`. Reset when done.
5. Trace the bad value backwards to where it first goes wrong.

## 2. Compare

Find similar code that works. List every difference between the working and failing paths: code, config, inputs, environment.

## 3. One hypothesis at a time

State one hypothesis and its evidence. Run the smallest experiment that could disprove it. Wrong: drop it fully before the next.

## 4. Fix

1. Write a test that fails because of the bug.
2. Fix the cause, by the rules in `references/fixing.md`.
3. Confirm the test fails without the fix and passes with it.
4. Search for the same cause elsewhere (`references/variants.md`).

Three failed fixes in a row: stop. The fault may be in a design assumption. Tell the user.

## Files

Read first: [safety](references/safety.md).

| Read | When |
| --- | --- |
| [fixing](references/fixing.md) | Before changing code |
| [variants](references/variants.md) | After the cause is confirmed |

## Gotchas

- CI differs from a laptop in ways that cause failures: runtime versions, environment variables, time zone, a case-sensitive file system, parallel test workers.
- A test that passes alone and fails in the suite points to shared state or test order, not to the test itself.
- In `git bisect run`, exit 125 skips the commit and an exit code above 127 aborts the bisect. Make the check script return 0 or 1.
- The first error in a log is usually the cause. The last one is usually a consequence.

## Output

The root cause in one or two sentences with `file:line`, the evidence, how it was reproduced or why not, the fix (proposed, or applied with permission), the guarding test, variants found. Do not commit or push.
