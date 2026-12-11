# SECURITY_MODEL.md format

The threat model tells every security pass where to look, what to report and what to skip. It lives at the repo root as `SECURITY_MODEL.md` (also accepted: `THREAT_MODEL.md`, `docs/security-model.md`). Subfolders may add their own file; a subfolder's file narrows the root one for paths under it.

## Sections

```markdown
# Security model: <system name>

## Exposure
Who can reach this system, and how: public internet, signed-in customers, internal services only, admins, CI. One line each, with the entry points.

## Assets
What must be protected: customer data (which kinds), credentials, money movement, integrity of <X>, availability of <Y>.

## Actors and trust
| Actor | Starts with | Trusted for |
| --- | --- | --- |
| Anonymous visitor | Public pages, sign-up | Nothing |
| Signed-in user | Own account and org data | Own data only |
| Org admin | Org settings | Their org, never other orgs |
| Internal service | Network access inside VPC | <say what> |

## Trust boundaries
Where trust changes: browser to API, API to database, webhook receivers, job queues, third-party callbacks, LLM inputs and outputs.

## Invariants
Properties that must always hold, each testable:
- Every query for tenant data filters by the caller's org.
- Tokens never gain scope when refreshed.
- Authorization happens before any write.

## Wanted
Classes of finding the owners most want: e.g. cross-tenant access, auth bypass, SSRF from webhook URLs.

## Not wanted
Classes to skip, with the reason: e.g. self-XSS in the admin console (admins are trusted), rate limits on internal endpoints (handled by the gateway; see infra repo).

## Validation
How a finding can be confirmed safely: e.g. "run `make test-auth` locally", "dummy tenants are seeded by `scripts/seed_dev.py`".

## Outside this repo
Controls that exist elsewhere and must not be assumed absent: WAF rules, gateway auth, IAM policies. Name where they live.
```

## Writing one

1. Read the code: entry points, auth middleware, data models, external calls, deploy files.
2. Draft every section. Say only what the code or the owner's answer shows. Where unsure, choose the reading that assumes less protection and mark it with "(to confirm)".
3. Ask the owner the few questions the code cannot answer: exposure, which actors are trusted, what is out of scope.
4. Show the draft and ask before writing the file.

## Checking it later

On every scan, compare the model with the code. Report drift: entry points, actors, external calls or data stores the model does not mention. In change mode, report a change that adds a trust boundary the model does not cover.

## Claims to verify

Each line under **Invariants** is a claim. In full mode, find the code that keeps it. A claim with no enforcing code is a finding.
