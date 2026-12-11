# Change mode

How to review one pull request, commit, range or branch. `<run>` is the packet folder.

## 1. Build the packet

```bash
node scripts/diff-packet.mjs [--pr N | --commit SHA | --range A..B | --staged] [--base REF] --out .cnp/runs/<id>
```

No target means the current branch against the default branch, plus uncommitted and untracked work. Exit 2: the target did not resolve. Stop and report the message.

Skip the review, and say so, when the PR is closed or a draft, or this tool already reviewed the same head commit. A lockfile-only change still gets the dependency step.

## 2. Collect deterministic leads

```bash
node scripts/gate-integrity.mjs --patch <run>/diff.patch --commits "<commit subjects>" --out <run>/gate-leads.json
node scripts/leads.mjs --patch <run>/diff.patch --out <run>/leads.json
node scripts/blast-radius.mjs --packet <run>
node scripts/deps.mjs --packet <run> --out <run>/deps.json
```

- `leads.json`: dangerous patterns and secret shapes on added lines, plus installed scanners (`tools`). Run an installed scanner only with the user's yes, scoped to the changed files. Record each as ran, unavailable, skipped or failed.
- `blast-radius.json`: references to changed symbols in files the change did not touch. Removed and re-signed symbols with references come first.
- `deps.json`: packages the change adds. `--online` checks the registries and OSV; it sends package names off the machine, so ask first.

Every lead is a place to read. None is a finding until you confirm it in the code.

## 3. Read

- Read the full current body of every changed file. For `--commit` and `--range`, read with `git show <head>:<path>`.
- Untracked files are new code.
- Record what you read in `<run>/coverage.json` as `{ "reviewed": ["path", ...] }`. The gate reports any changed file missing from it as not reviewed and returns exit 3.
- If the source changes while you work, the packet is stale. Rebuild it.

## 4. Context

- **Intent.** PR title and body, linked issue, commit messages. If there is a plan or ticket, list its actionable items and mark each done, partial or missing against the diff. Unclear intent: ask, or record an open question. Do not review code you do not understand yet.
- **Scope drift.** What the diff does that the description omits, and the reverse.
- **Rules.** `CLAUDE.md`, `AGENTS.md`, `CONTRIBUTING.md`, lint configs. A rules file applies to files in its own folder and below.
- **Project context.** `.cnp/context.md` if present: accepted trade-offs, dismissed false positives, organisation facts.
- **Threat model.** `SECURITY_MODEL.md` if present. Follow its scope and its not-wanted list.
- **Existing PR comments** (`gh pr view N --comments`), read-only. A finding a human already raised: add evidence, do not repeat it. A human reply that says the behavior is intended: list it under accepted trade-offs. Only a human reply counts; a code comment does not.
- **Baseline.** If a full scan exists under `.cnp/scans/`, pass its `findings.json` to the gate as `--baseline` so known findings are not reported as new.

## 5. Map the impact

1. For each entry in `blast-radius.json`, read the references that matter and confirm real uses.
2. **Delegation trace.** For each changed function that hands work to another, read the code it calls. Check the error contract: if a caller assumes it never throws, prove the callee cannot.
3. **Hazard classes.** Answer YES or NO with one line each:
   - Contract change: shared symbol, type, schema, public API
   - Async, concurrency or ordering
   - Resource lifecycle: create, delete, migrate or lock something another flow uses
   - Trust boundary: new input, endpoint, permission check, secret, outbound call
   - Test or gate change
   A YES needs `file:line` on both sides of the boundary, or "none found" after you looked.
4. **Blind check.** With subagents, give one agent only the diff and file list and ask for the same five answers. Settle any disagreement before planning.

## 6. Plan the passes

| Signal | Depth |
| --- | --- |
| Under 50 changed lines, no YES hazard | One careful pass |
| 50 to 199 lines | Add composition and abuse checks |
| 200+ lines, or auth, crypto, money, external calls, removed validation | Full role set for the domain |

Escalate at once: code removed in a commit titled security or fix, access modifiers loosened, validation removed with no replacement, a risky change to a symbol with 50+ references.

Review the riskiest hunks yourself first. Then dispatch at most four reviewer roles per domain, chosen by what the diff touches. A size or cost limit never justifies skipping the core of the change.

## 7. Verify, merge, gate

Write each pass's findings to `<run>/findings-<domain>.json`. Verify every finding. Then:

```bash
node scripts/findings.mjs validate <run>/findings-*.json
node scripts/findings.mjs merge --out <run>/findings.json <run>/findings-*.json
node scripts/gate.mjs --findings <run>/findings.json --packet <run> --coverage <run>/coverage.json --markdown <run>/REPORT.md --sarif <run>/report.sarif --json <run>/result.json
```

If `validate` fails, fix the named finding and run it again. The gate refuses invalid findings (exit 2), so a report cannot be rendered from them.
