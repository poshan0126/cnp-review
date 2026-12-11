# Security checklist

Start from the threat model. Spend effort on its surfaces and invariants. Skip what it lists as not wanted.

## Method: work from an invariant

1. Name the lower-trust actor and what it can already do.
2. Name the value, action or resource it controls.
3. Find the control that should reject, bind, isolate, limit or revoke it.
4. Trace the path after that control: parsing, identity, authorization, normalization, state, copies, the final sink.
5. Stop at the smallest concrete wrong result.
6. State the fix and the regression test.

Read siblings that reach the same effect: legacy, batch, retry, cancel, migration, admin and error paths. Compare their controls for equivalence. Compare what one component guarantees with what the next assumes.

Try what the interface accepts: absent, empty, zero, negative, maximum, over limit, duplicate, mixed encoding, stale, revoked, reordered, concurrent, half-migrated, failed dependency.

## Input trust

- **L1 untrusted**: request fields, headers, cookies, uploads, webhooks, URLs, messages from other tenants, model output.
- **L2 stored, user-originated**: database values a user wrote.
- **L3 internal**: computed values, constants.
- **L4 operator**: deploy-time env vars and config. Check who sets them.

A built query or command is a finding only when L1 or L2 data reaches it unprotected.

## Core classes (every pass)

- **Access control**: missing ownership check; tenant filter missing on one query path; check on read and not on write; admin route without admin check; mass assignment of role or owner; sibling routes with different checks.
- **Authentication and sessions**: token accepted after logout, password change, role change or deletion; reset and invite tokens reusable or unbound; JWT algorithm or key confusion; unsigned webhooks; non-constant-time secret comparison; an MFA step another path skips.
- **Injection and execution**: SQL, NoSQL, LDAP; shell with interpolation; `eval`, template injection; unsafe deserialization; path traversal in paths and archive extraction; XML external entities.
- **Web**: XSS through raw HTML sinks; SSRF from user URLs; open redirects that leak tokens; CSRF on cookie-auth state changes; CORS reflecting origins with credentials; cookie flags.
- **Insecure defaults**: fallback secrets, seeded credentials, fail-open switches, weak crypto, wide permissions, debug output. Check `references/framework-defaults.md` before reporting a missing protection.
- **Dangerous APIs**: algorithm chosen by input; a zero or empty value that disables a check; security decisions on unparsed strings.
- **Secrets and personal data**: secrets in code, tests, CI or logs; personal data logged raw.
- **Resource abuse**: one actor triggering expensive work, unbounded allocation, credential stuffing, OTP abuse, regex backtracking on request paths.

## Load by what the code does

| The code has | Read |
| --- | --- |
| Money, quotas, plans, coupons, workflows, approvals, exports | `references/sec-business-logic.md` |
| Sign-in, sessions, OAuth, SSO, browsers, uploads, webhooks | `references/sec-web-auth.md` |
| LLM calls, agents, tools, MCP servers, RAG | `references/sec-ai-agents.md` |
| Multiple tenants, caches, search, deletion, backups, analytics | `references/sec-data-lifecycle.md` |
| CI workflows, containers, IaC, cloud SDKs, dependencies, release scripts | `references/sec-infra-supply-chain.md` |
| C, C++, `unsafe`, FFI, desktop or mobile apps, IPC, parsers, custom protocols, queues | `references/sec-native-protocols.md` |

## Agent-written changes

- **Package exists**: each new dependency is on its registry with history and a repository (`deps.mjs --online`). Watch near-miss names.
- **Dropped controls**: compare the final diff with the ticket and the branch's first commit. Look for an auth decorator, CSRF check or validation removed to get past a failing test.
- **Stub security**: `TODO: implement auth`, a permission function that returns true, mock middleware left in.
- **Negative tests**: new endpoints test 401, 403 or 404 for another tenant's object, and 400 or 422 for bad input.

## Sabotage (untrusted contributors)

Destructive operations broader than described; harm gated on a date, counter, hostname or random draw; removed tests or protections; suppressed audit logs; quiet privilege grants; a description that does not match the diff.
