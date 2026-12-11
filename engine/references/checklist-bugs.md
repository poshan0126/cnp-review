# Bug hunting checklist

Hunt for wrong results, crashes, data loss and hangs. Hunt in risk order: `units.json` in full mode, hazard classes in change mode. Read each file in full, then the callers and callees needed to settle each question.

## Assumptions to attack

- **Shape**: always JSON, never empty, key always present, number positive, string ASCII.
- **Liveness**: "unused" code reached through dynamic imports, reflection, string routing or config.
- **Timing**: finishes before the timeout; the resource exists when used; the lock covers the whole block.
- **Ordering**: init before first use; events in order; cleanup after all work.
- **Range**: IDs, counts, sizes and dates in range; both ends of every boundary.

## Composition

- Two components write the same row, cache key, file or global without coordination.
- Thrown as type A, caught as type B.
- A guard on one path and not its sibling: batch vs single, sync vs async, API vs job.

## Cascades

- A times out, B retries, A slows further.
- A partial write, then a reader acts on it.
- Recovery that causes the next failure: a retry that duplicates, a rollback that orphans.

## State machines

For any status field or lifecycle, write the matrix: every state against every event. For each cell: allowed, rejected or unhandled. Report unhandled cells, transitions with no guard on the old state, states with no exit, and paths that skip a required state.

## Repetition and boundaries

- The same action twice, fast: double click, duplicate webhook, retried job.
- Requests during deploy, cache refill or dependency restart.
- Two users on one record; two workers on one job.
- Input at the limit, one past it, and valid but meaningless.

## Error handling

Empty or broad catches, `except: pass`, ignored return codes, `_ = err`, fallbacks that hide failure, messages that drop the cause, retries of permanent errors.

## Concurrency

- Check-then-act, non-atomic counters, find-or-create with no unique constraint.
- Unawaited promises, fire-and-forget tasks, blocking calls on an event loop.
- Mutable state shared across threads, goroutines or requests.

## Numbers, units, time, text

- Overflow, float equality, money in floats, division by zero.
- **Units**: annotate each quantity with its unit (seconds or ms, bytes or KB, cents or dollars, token decimals). Report arithmetic or comparison across different units, and a conversion applied twice or never.
- Time zones, DST, leap days, month-end, clock skew.
- Unicode normalization, case folding, byte vs character length.

## Guards that pass while the real thing fails

For a CI step, smoke test, mock, flag check or health check: build the case where the guard passes and production fails. Does it use the same inputs, environment and commands?

## Report

Per bug: the input or state, the wrong result, the quoted line, the smallest fix.
