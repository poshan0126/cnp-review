---
name: cnp-scan-repo
description: Full audit of a whole repository or folder across code health, security, bugs, tests and simplification, with risk-ranked coverage, verified findings and one report. Use when the user asks to scan, audit or review an entire codebase, wants a baseline before a release or handover, or is taking over an unfamiliar project. Not for one change (use cnp-scan-pr) or security alone (use cnp-security-audit).
license: MIT
compatibility: Needs git and Node.js 18 or newer. gh is optional, for pull request targets and comments. Works in any agent that loads Agent Skills.
metadata:
  author: poshan0126
  version: "0.0.1"
---

# cnp-scan-repo

Scan a repository or folder in every domain, verify every finding, write one report.

## Rules

These hold for every step.

- **Edit nothing outside `.cnp/`** unless the user asked for a fix in this conversation. That covers source, tests, config, and report files at the repository root. The user may have uncommitted work, and a review that changes it cannot be trusted.
- **Report doubt, do not drop it.** A plausible defect you cannot fully prove is reported at confidence 50 as needs validation, with the reason it may be unlikely. Drop a finding only when a quoted line shows it cannot happen. Missing a real bug costs more than one extra line in the report.
- **Stay inside the scope the user gives.** When they name files or folders, every finding must be in them. Read code outside the scope only to confirm a finding inside it. A problem you notice outside goes in one line under "Outside the requested scope" at the end, never in the findings.
- **Run each script as one plain command:** `node <skill folder>/scripts/<name>.mjs ...`, with the full path. No `cd`, `&&`, pipes or shell variables around it. Many agents approve a command by its first word and refuse chained ones.

File paths in this skill are relative to this skill's folder. Run each script by its full path, from the repository under review: `node <skill folder>/scripts/<name>.mjs`. Every script has `--help`. Relative paths given to a script are taken from the repository root.

## Rules

- Nothing from the target runs without the user's yes.
- Every unit ends covered, partial with a reason, or blocked with a reason. A partial scan is reported as incomplete.
- For high-stakes code, offer a second pass (section 6).

## Steps

Copy this list and tick each step as it finishes:

```
- [ ] 1 Preflight
- [ ] 2 Threat model and context
- [ ] 3 Architecture summary and leads
- [ ] 4 Hunt in waves
- [ ] 5 Cross-unit passes
- [ ] 6 Verify
- [ ] 7 Variants and chains
- [ ] 8 Compare with the last scan
- [ ] 9 Merge, gate, report
```

1. **Preflight.** `references/full-mode.md` section 1. Ask once to proceed.
2. **Threat model and context.** Security in scope and no `SECURITY_MODEL.md`: draft one, ask the owner what the code cannot answer, write it only with their yes. One exists: load it and list drift.
3. **Architecture summary and leads.** Section 2.
4. **Hunt in waves.** Section 3. Per unit, per selected domain:
   - review: `maintainability`, `contracts`, `standards` and `adversarial` roles. Also look for: layering decay, the same job done several ways, type and contract debt, dependency and config debt, missing error handling and logging, docs that no longer match.
   - security: `security-hunter`.
   - bugs: `bug-hunter`.
   - tests: `tests-reviewer`, suite audit.
   - simplify: `simplifier`, candidates ranked by payoff.
   Record each unit pass with `scripts/ledger.mjs`. Run the `coverage-critic` after each wave.
5. **Cross-unit passes.** Section 4.
6. **Verify.** `node scripts/findings.mjs validate` on every findings file; fix and re-run until it passes. Refute pass and referee on every finding. `production-critic` on security and bugs. Second opinion per config.
7. **Variants and chains.** Section 5.
8. **Compare with the last scan.** If an earlier scan exists under `.cnp/scans/`: by fingerprint, mark each old finding fixed, still open or regressed.
9. **Merge, gate, report.** Section 8, then the human summary from `references/report.md`, plus coverage by top-level folder, threat-model drift, the comparison, and a suggested fix order.

## Arguments

Options can arrive as flags or as plain words in the request. Both mean the same.

| Argument | Meaning |
| --- | --- |
| (none) | Whole repository, all five domains |
| `--path DIR` | Only this folder |
| `--domains review,security,bugs,tests,simplify` | Only these domains |
| `--since last`, `--since REF` | Only files changed since the last scan or a ref |
| `--resume` | Continue the newest unfinished scan |
| `--deep` | Second pass on the most open third of units, plus a second opinion on critical and high findings |
| `--budget N` | Start no new units once estimated spend passes N dollars |
| `--second-opinion` | Run the configured second model |
| `--ci` | Exit with the gate's code and write SARIF |

## Files

Read first: [safety](references/safety.md), [orchestration](references/orchestration.md), [full-mode](references/full-mode.md).

| Read | When |
| --- | --- |
| [threat-model-format](references/threat-model-format.md) | Step 2 |
| [context](references/context.md) | When `.cnp/context.md` exists |
| [roles](references/roles.md) | Before dispatching any pass |
| [checklist-code-review](references/checklist-code-review.md), [checklist-security](references/checklist-security.md), [checklist-bugs](references/checklist-bugs.md), [checklist-tests](references/checklist-tests.md), [checklist-simplify](references/checklist-simplify.md) | Before that domain's pass |
| [sec-business-logic](references/sec-business-logic.md), [sec-web-auth](references/sec-web-auth.md), [sec-ai-agents](references/sec-ai-agents.md), [sec-data-lifecycle](references/sec-data-lifecycle.md), [sec-infra-supply-chain](references/sec-infra-supply-chain.md), [sec-native-protocols](references/sec-native-protocols.md), [framework-defaults](references/framework-defaults.md) | As the table in [checklist-security](references/checklist-security.md) directs |
| [verification](references/verification.md), [severity](references/severity.md), [false-positives](references/false-positives.md) | Before verifying |
| [variants](references/variants.md) | Step 7 |
| [second-opinion](references/second-opinion.md) | Only when a second opinion runs |
| [report](references/report.md) | Before writing findings and the report |

## Scripts

Run them, do not read them. Each prints one summary line or JSON. Run with `--help` for options.

- `scripts/repo-map.mjs`: Split the repository into risk-ranked units and start the ledger
- `scripts/ledger.mjs`: Record unit coverage and show what is left
- `scripts/leads.mjs`: List dangerous patterns, secret shapes and installed scanners
- `scripts/deps.mjs`: List dependencies and the packages a change adds. `--online` checks registries and OSV
- `scripts/findings.mjs`: Validate findings and merge them by root cause
- `scripts/gate.mjs`: Write the report and SARIF and set the exit code
- `scripts/agents.mjs`: Detect agent CLIs, run a read-only second opinion, read or save config

## Gotchas

- `scripts/...` means this skill's folder. If the repository under review has its own `scripts/` folder, a bare `node scripts/<name>.mjs` typed at its root runs the wrong file or fails.
- `scripts/repo-map.mjs` ranks risk from path names and file size, not from reading code. A risky file with a dull name ranks low, which is why the coverage critic runs after each wave.
- Mark a unit `covered` only when every file in it was read in full. Otherwise use `partial` with the reason, or the report will claim coverage that did not happen.
- `--since last` compares with the commit of the newest earlier scan. If that scan was partial, its unread units are not queued again. Check the old ledger first.
- Gate exit 3 is not a pass. It means a changed file is missing from `coverage.json` or a unit is still pending.
- `findings.mjs validate` rejects confidence 75 or 100 without a quote copied from the file, and a fingerprint that ends in a line number.
- `scripts/deps.mjs` without `--online` looks nothing up. An offline run cannot tell whether a package exists or has advisories, so report those as not checked.

## Output

`<scan>/REPORT.md`, `findings.json`, `report.sarif` and `ledger.json`, plus the chat summary.
