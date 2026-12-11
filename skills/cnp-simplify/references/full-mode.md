# Full mode

How to review a whole repository or one folder. `<scan>` is the scan folder.

## 1. Preflight

```bash
node scripts/repo-map.mjs --out .cnp/scans/<date> [--path DIR] [--since last|REF]
```

Read the totals. Tell the user before starting any agent:
- Files, lines, units, domains selected.
- Estimated work: about one hunter per unit per domain, one verifier per 10 findings, one critic per wave. A security-only audit of a 50k to 80k line repository has been measured at 1 to 2.5 hours and 17 to 51 dollars on a frontier model. Say your number is an estimate.
- What the scan cannot see: deployment config outside the repo, private dependencies, runtime behavior.
- Ways to shrink it: `--domains`, `--path`, `--since last`.

Ask once to proceed unless the request already accepted the cost.

**Resume.** If the newest folder under `.cnp/scans/` has pending units (`node scripts/ledger.mjs status --scan <scan>` exits 3), offer to continue it instead of starting again.

## 2. Context

- Threat model: load `SECURITY_MODEL.md`, or write one first when security is in scope.
- Project context: `.cnp/context.md` if present.
- Architecture summary in `<scan>/architecture.md`: entry points, trust boundaries, data stores, external calls, auth model, test layout. Every hunter gets it.
- Leads: `node scripts/leads.mjs --map <scan>/map.json --out <scan>/leads.json` and `node scripts/deps.mjs --out <scan>/deps.json`. Give each hunter the leads for its files.

## 3. Hunt in waves

Work through `units.json` in order (highest risk first). One wave is up to 8 parallel hunters; without subagents, one unit at a time.

Each hunter gets its unit's files, `architecture.md`, the threat model, the domain checklist, the leads for its files, and the domain references its code calls for. It reads its files in full and writes `<scan>/units/<unit>/findings-<domain>.json`.

After each unit pass:

```bash
node scripts/ledger.mjs set --scan <scan> --unit U001 --domain security --status covered|partial|blocked --reason "..."
```

After each wave, one coverage critic names gaps backed by source: units not reached, classes not applied to a risky unit, open questions, entry points never traced. Queue those.

## 4. Cross-unit passes

Run after all units, with the whole repository in reach.

- **Open questions** hunters left.
- **Entry points.** List every entry point with the controls on its path. Group peers. Flag a route missing a check its peers have, a group that all lack one, and authorization that reads a path or header in a different form than the router.
- **Lifecycles.** Sessions, tokens, grants, invites, reset codes, cached decisions: still accepted after logout, expiry, role change or deletion; a race against revocation; a second path that skips the check.
- **Stated invariants.** Security claims in `SECURITY.md`, the threat model, design docs, `AGENTS.md` and READMEs. Find the code that keeps each claim, or report the gap.
- **Dependencies.** Advisories from `deps.json` (needs `--online`, ask first). For each, decide whether this code reaches the vulnerable function. Also check parsers of untrusted data in dependencies: unbounded time or memory on hostile input.
- **Supply chain.** Registries and index URLs, lockfile integrity, install and build hooks.
- **History.** For commits whose message names a security fix, look for the same root cause elsewhere and for incomplete fixes.

## 5. Verify, variants, chains

Verify every finding. Then search for variants of each confirmed medium-or-higher finding (most severe first, at most 10), and look for chains when two or more weaknesses are confirmed.

## 6. Second passes

Two reviews of the same code find different defects. Offer these for high-stakes code, with the cost:
- **Second unit pass.** Re-review the third of the units that ended most open (leads left, partial coverage, highest severity). About a third of the cost.
- **Second full run** into a new scan folder. Merge both `findings.json` files with `findings.mjs merge`. Report how many findings both runs found and how many only one found.

## 7. Incremental runs

`--since last` maps only files changed since the previous scan. Carry the previous findings forward and mark each fixed, still open or regressed. About a fifth of the cost of a full run.

## 8. Output

```bash
node scripts/findings.mjs merge --out <scan>/findings.json <scan>/units/*/findings-*.json <scan>/findings-*.json
node scripts/gate.mjs --findings <scan>/findings.json --ledger <scan>/ledger.json --repo . --markdown <scan>/REPORT.md --sarif <scan>/report.sarif --json <scan>/result.json
```

Exit 3 means units are still pending or blocked: the report says incomplete. Add a coverage table by top-level folder to the report. Ask before adding `.cnp/` to `.gitignore`.
