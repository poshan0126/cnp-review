# Findings and reports

## Contents

- Finding format
- Merge and gate (options, exit codes)
- The report a person reads
- The message in chat
- Posting to a pull request

## Finding format

Every pass writes a JSON array to `findings-<domain>.json`. Schema: `assets/finding.schema.json`.

```json
{
  "title": "Order lookup returns other tenants' orders",
  "domain": "security",
  "category": "idor",
  "severity": "high",
  "confidence": 75,
  "status": "confirmed",
  "file": "app/api/orders.py",
  "line": 42,
  "fingerprint": "idor:app/api/orders.py:get_order",
  "evidence": [
    { "file": "app/api/orders.py", "line": 42, "quote": "order = Order.objects.get(id=order_id)" },
    { "file": "app/api/urls.py", "line": 9, "quote": "path('orders/<id>', get_order)" }
  ],
  "scenario": "A signed-in user requests /orders/<another tenant's id>. The view loads by id with no owner filter and returns the order.",
  "fix": "Order.objects.get(id=order_id, org=request.user.org)",
  "fix_class": "auto",
  "pre_existing": false,
  "sources": ["security-hunter"]
}
```

Required: `title`, `domain` (review, security, bugs, tests, simplify), `severity`, `confidence` (0, 25, 50, 75, 100), `status` (confirmed, needs_validation, unclear, rejected), `file`, `evidence` (one or more `{file, quote}`, quote copied from the file).

- **fingerprint**: `<category>:<file>:<symbol>`. It names the root cause. No line number, agent, severity or verdict. The same bug keeps the same fingerprint in every run.
- **scenario**: security: who, which input, which control should stop it, which boundary is crossed, the result. Bugs: the input or state and the wrong result.
- **fix_class**: `auto` (local, behavior-preserving, safe to apply on request), `manual` (needs a design choice), `advisory` (report only).
- **needs_validation** needs `blockers`: the fact outside the repo that would settle it.
- **pre_existing**: `true` for a defect the change did not introduce.
- One root cause in several places is one finding. The merge lists every location.

## Merge and gate

```bash
node scripts/findings.mjs validate <dir>/findings-*.json
node scripts/findings.mjs merge --out <dir>/findings.json <dir>/findings-*.json
node scripts/gate.mjs --findings <dir>/findings.json --markdown <dir>/REPORT.md --sarif <dir>/report.sarif --json <dir>/result.json
```

Merge only with the script. A model asked to summarise findings drops some.

| Gate option | Effect |
| --- | --- |
| `--fail-on critical\|high\|medium\|low\|never` | Lowest severity that blocks. Default `high`. `never` reports without blocking (first weeks of adoption) |
| `--min-confidence N` | Default 75 |
| `--packet DIR --coverage FILE` | A changed file missing from the coverage file makes the run incomplete |
| `--scope any\|file\|hunk` | Block only on findings in changed files or changed hunks. Needs `--packet` |
| `--baseline FILE` | Findings with a fingerprint in this file are listed as known and never block |
| `--ledger FILE` | Pending or blocked units make the run incomplete |
| `--github-annotations` | Print workflow annotations |

A finding whose file or line does not exist is listed as stale and never blocks. Secret-shaped strings are masked in every output.

| Exit | Meaning |
| --- | --- |
| 0 | Pass |
| 1 | Blocked by one or more confirmed findings |
| 2 | Did not run: findings missing or malformed |
| 3 | Incomplete: files or units not reviewed |

In CI, only 0 is a pass.

## The report a person reads

The gate writes `REPORT.md`. Add this at the top:

1. **Verdict**: pass, blocked by N findings, or incomplete.
2. **Reviewed**: target, files read, passes run, models used, tools run (ran, unavailable, skipped, failed).
3. **Findings**, most important first, each labeled Blocker, Fix, Consider, Nit or Question.
4. **Pre-existing findings**, separate from regressions.
5. **Accepted trade-offs**: what a human marked as intended.
6. **Set aside**: each behavior you considered and did not report, one line with the reason.
7. **Not reviewed**: files or areas, and why.
8. **Open questions** for the author.

"No findings" is a valid report.

## The message in chat

Use this shape. Keep it short: the report file has the detail.

```
Verdict: Blocked by 2 findings (1 not reviewed: migrations/0042.sql, binary diff)

1. Blocker  app/api/orders.py:42  Order lookup returns other tenants' orders
   Any signed-in user can read any order by id. Fix: filter by the caller's org.
2. Blocker  tests/test_orders.py:5  Only test of the lookup is now skipped
   Needs your answer: is the skip intended?

Needs validation (plausible, not proven):
3. Question  celery/utils/functional.py:248  map() during iteration skips the mapping
   No caller does this today. A future one would leave tasks unstamped.

Also: 1 Fix, 2 Consider, 1 pre-existing. Report: .cnp/runs/<id>/REPORT.md
```

## Posting to a pull request

Only with `--comment`.

- One inline comment per finding. No duplicates. Reply inside an existing thread when one covers the same defect.
- Link code with the full commit SHA and a line range.
- Add a suggestion block only when applying it fixes the defect completely. Describe fixes longer than five lines.
- No findings: one short summary comment.
- Do not approve, request changes, merge or push. Those decisions belong to the author and maintainers.
