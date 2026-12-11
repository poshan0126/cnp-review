---
name: cnp-security-audit
description: Security audit of source code covering access control, authentication, injection, business logic, LLM and agent features, tenant isolation, CI and cloud config, dependencies and native code, for one change, a whole repository or dependencies only. Use when the user asks for a security review, vulnerability scan or supply-chain check, or whether code is safe, exploitable or leaks data. Read-only. Not for general review (use cnp-code-review).
license: MIT
compatibility: Needs git and Node.js 18 or newer. gh is optional, for pull request targets and comments. Works in any agent that loads Agent Skills.
metadata:
  author: poshan0126
  version: "0.0.1"
---

# cnp-security-audit

Find security defects that a named actor can reach, with the path and the fix. Source reading only. With the user's yes, bounded local checks on dummy data.

## Rules

These hold for every step.

- **Edit nothing outside `.cnp/`** unless the user asked for a fix in this conversation. That covers source, tests, config, and report files at the repository root. The user may have uncommitted work, and a review that changes it cannot be trusted.
- **Report doubt, do not drop it.** A plausible defect you cannot fully prove is reported at confidence 50 as needs validation, with the reason it may be unlikely. Drop a finding only when a quoted line shows it cannot happen. Missing a real bug costs more than one extra line in the report.
- **Stay inside the scope the user gives.** When they name files or folders, every finding must be in them. Read code outside the scope only to confirm a finding inside it. A problem you notice outside goes in one line under "Outside the requested scope" at the end, never in the findings.
- **Run each script as one plain command:** `node <skill folder>/scripts/<name>.mjs ...`, with the full path. No `cd`, `&&`, pipes or shell variables around it. Many agents approve a command by its first word and refuse chained ones.

File paths in this skill are relative to this skill's folder. Run each script by its full path, from the repository under review: `node <skill folder>/scripts/<name>.mjs`. Every script has `--help`. Relative paths given to a script are taken from the repository root.

Pick the mode from the request. A PR, diff, commit or "my changes": Change. A folder or "the codebase": Full. Packages, lockfiles or supply chain: Dependencies only.

## First: threat model

Load `SECURITY_MODEL.md` (or `THREAT_MODEL.md`, `docs/security-model.md`). None: in change mode continue and recommend `cnp-threat-model`; in full mode write one first.

## Change

1. `references/change-mode.md` sections 1 to 6. Settle the trust-boundary hazard with evidence.
2. `security-hunter` on the changed code and what it reaches. Run the agent-written-change checks. Use `leads.json` and `deps.json`.
3. Report a change that adds a trust boundary the threat model lacks.
4. Verify: six gates, refute pass, referee. Plausible and unproven: `needs_validation` with blockers.
5. Merge, gate, report.

## Full

1. `references/full-mode.md` sections 1 to 3 with domain `security`.
2. Cross-unit passes (section 4).
3. Verify. Run the `production-critic`. Then variants and chains (section 5).
4. Merge, gate, report into `.cnp/scans/<date>/`, with coverage by folder, threat-model drift, and the questions only the owners can answer.

## Dependencies only (`--deps`)

`node scripts/deps.mjs --out .cnp/deps.json` (add `--online` with the user's yes). Then the Dependencies section of `references/sec-infra-supply-chain.md`. For each advisory, decide whether this code reaches the vulnerable function.

## Arguments

Options can arrive as flags or as plain words in the request. Both mean the same.

| Argument | Meaning |
| --- | --- |
| (none), `--pr N`, `--commit SHA`, `--range A..B`, `--staged` | Security review of one change |
| `--full`, `--path DIR` | Audit the repository or a folder |
| `--deps` | Supply chain only: dependencies, lockfiles, install hooks, registries |
| `--since last`, `--resume` | Incremental audit, or continue an unfinished one |
| `--deep` | Second pass on the most open third of units, plus a second opinion on critical and high findings |
| `--ci`, `--comment`, `--second-opinion`, `--fix` | Gate exit code, PR comments, second model, offer fixes |

## Files

Read first: [safety](references/safety.md), [checklist-security](references/checklist-security.md), [verification](references/verification.md), [false-positives](references/false-positives.md).

| Read | When |
| --- | --- |
| [sec-business-logic](references/sec-business-logic.md), [sec-web-auth](references/sec-web-auth.md), [sec-ai-agents](references/sec-ai-agents.md), [sec-data-lifecycle](references/sec-data-lifecycle.md), [sec-infra-supply-chain](references/sec-infra-supply-chain.md), [sec-native-protocols](references/sec-native-protocols.md) | As the table in the checklist directs |
| [framework-defaults](references/framework-defaults.md) | Before reporting a missing protection |
| [threat-model-format](references/threat-model-format.md) | Loading or writing the threat model |
| [change-mode](references/change-mode.md) | Reviewing a change |
| [full-mode](references/full-mode.md) | `--full`, `--path`, `--since`, `--resume` |
| [roles](references/roles.md), [orchestration](references/orchestration.md) | Before dispatching passes |
| [severity](references/severity.md), [report](references/report.md) | Before rating and writing findings |
| [variants](references/variants.md) | After a confirmed medium-or-higher finding |
| [context](references/context.md) | When `.cnp/context.md` exists |
| [second-opinion](references/second-opinion.md), [fixing](references/fixing.md), [ci](references/ci.md) | Only with `--second-opinion`, `--fix`, or CI setup |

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

## Gotchas

- `scripts/...` means this skill's folder. If the repository under review has its own `scripts/` folder, a bare `node scripts/<name>.mjs` typed at its root runs the wrong file or fails.
- With no target, `scripts/diff-packet.mjs` includes uncommitted and untracked files. A dirty checkout changes what is reviewed. Pin the target with `--commit` or `--range` when that matters.
- `--pr N` checks nothing out. The working tree may be on another branch, so read changed files with `git show <head>:<path>`.
- Zero leads does not mean clean. The lead scripts match text patterns and miss anything phrased differently.
- `scripts/deps.mjs` without `--online` looks nothing up. An offline run cannot tell whether a package exists or has advisories, so report those as not checked.
- Gate exit 3 is not a pass. It means a changed file is missing from `coverage.json` or a unit is still pending.
- `findings.mjs validate` rejects confidence 75 or 100 without a quote copied from the file, and a fingerprint that ends in a line number.
- Leads show secrets masked. Keep them masked in findings and in chat.
- The threat model's not-wanted list excuses a class of finding. It does not excuse a finding that crosses a different boundary by the same code.

## Output

Per finding: actor, input, the control that should stop it, the path, the result, quoted lines at both ends, the smallest fix, a regression test.
