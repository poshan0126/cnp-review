# Code review checklist

Answer each question with code evidence. Skip what does not apply.

## Every review

- **Intent**: does the diff do what it says? What is described but missing, or done but not described?
- **Plan**: list the actionable items in the ticket or spec. Mark each done, partial or missing. Where the spec is silent, what a reasonable user expects counts.
- **Simplest fit**: is there a simpler or more standard way? Does the codebase already have this?
- **Patterns**: does it handle errors, logging, config, HTTP, validation and dates the way this codebase already does?
- **Consumers**: who calls what changed? Find them in code.
- **Edge cases**: null, empty, one, many, zero, negative, max, duplicate, bytes vs characters, time zones. Handled, and tested?
- **Readability**: hidden ordering, side effects, magic values, surprising coupling.
- **Fit**: right module? Will the next feature fit?

## Correctness and contracts

- Code that cannot compile or parse. Wrong results for some input.
- Changed nullability, return type, error type or units, with callers not updated.
- New enum or status value: read every consumer that switches on it, filters by it, displays it or allowlists it. Check `default` branches.
- Input acceptance loosened while consumers are unchanged.
- Caller and callee each correct, together wrong: units, encoding, ordering, ownership of cleanup.
- Copy-paste from a similar function with one detail left unchanged.

## Data and state

- String-built SQL. Writes that skip model validation. N+1 queries in loops, resolvers and templates.
- Read, decide, write with no atomic condition, unique index or lock. Status transitions without `WHERE status = <old>`.
- No transaction where a caller assumes all-or-nothing.
- Migrations: compatibility during deploy, locks on large tables, backfill correctness, rollback.
- Caches: invalidated on every write path, keys that collide across tenants.

## Reliability

- For each catch: what could it hide? Broad catches, log-and-continue, fallbacks that hide failure.
- Network calls without timeouts. Retries without backoff or limit. Retries of non-idempotent work.
- Connections, files, locks and subscriptions not released on error paths.

## Async and ordering

- Order assumed and not enforced: init before first request, event A before B, cleanup after work.
- Frontend: listeners, timers, observers and fetches that outlive the component. Stale closures. Double submit.

## Performance

Report only with a named consequence: blocking calls on request paths, unbounded loads, O(n^2) on user-sized input, repeated work in loops, missing pagination.

## Design

- Dependency direction. Business rules in transport or UI code. Abstraction before the third use, or missing at the third copy.
- A small diff that pushes a file past about 1,000 lines.

## Comments, docs, types

- Comments and docs that no longer match. Examples that no longer run. TODOs with no owner.
- Types that allow states the code cannot handle.

## AI-written code

- Imports and API calls that do not exist in the installed version.
- Hardcoded success returns or canned data in production code.
- Checks inside trusted code, none at the real boundary.
- Parameters nobody passes, unused exports.
- Agent leftovers: narration comments ("Now we update the handler"), "as requested" notes, placeholder text, debug prints, scratch files, commented-out old versions.
- Tests that restate the implementation.

## Reviewing a plan or design doc (no code yet)

Check: the problem and the non-goals are stated; each requirement maps to a step; data model and migration path; failure modes and rollback; the security boundary each new input crosses; how it will be tested; what existing code it duplicates. Report gaps as Question items.

## Do not report

Formatting, lint findings, taste, and in change mode anything the diff does not touch. See `references/false-positives.md`.
