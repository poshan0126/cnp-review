# Confidence and severity

Confidence and severity are separate. A minor bug can be certain. A critical one can be unproven.

## Confidence: five anchors only

Pick the anchor that matches what you did. No values in between.

| Anchor | You can say | Outcome |
| --- | --- | --- |
| 0 | It falls apart under a light look | Dropped |
| 25 | It might be real, but I could not verify it from the code | Dropped |
| 50 | Plausible, not proven: the path is not fully traced, or it depends on something outside the repo | Reported as needs_validation, ranked below 75. Never blocks a merge |
| 75 | I double-checked; it will affect users, callers or runtime in normal use, and I can name the consequence and quote the line | Reported |
| 100 | It is provable from the code alone: compile error, type mismatch, swapped arguments, off-by-one in tested logic, a quoted rule broken | Reported |

Unresolved findings stay at 50 so nothing downstream can auto-fix or block on them. They are still reported: a missed real bug costs more than one extra line to read.

## Severity for security findings

- **critical**: an unauthenticated actor gains code execution, full data-store access, or takeover of arbitrary accounts.
- **high**: an explicit security control is fully defeated with real consequences: auth bypass, cross-tenant read or write, stored script that runs for other users, authenticated code execution.
- **medium**: a real boundary violation with limited reach or uncommon preconditions.
- **low**: non-secret internals disclosed, or high attacker effort for little gain.
- **info**: confirmed but minimal; mostly useful as a building block in a chain.

The high or medium question: does it fully defeat a control for an action with real consequences, or only weaken it?

Only `confirmed` findings get a final severity. `needs_validation` findings carry blockers and a provisional severity marked as provisional.

## Severity for bugs, review and test findings

- **critical**: silent data loss or corruption on the default path; a crash on a common valid input in production code; an unauthenticated exploit found through a bug.
- **high**: crash or corruption under normal concurrent load; cross-tenant or privilege mix-ups; a broken caller of a changed contract; a test change that hides a real regression.
- **medium**: wrong result for a subset of valid inputs; silent failure in a reachable edge case; a missing test for new behavior that could hide a real defect.
- **low**: unusual preconditions, minor inconsistency, maintainability cost with a named future consequence.
- **info**: observations and nits. These do not block: a merge held up by a nit teaches authors to ignore the gate.

## Floors and intent

Some patterns set a minimum severity; intent then decides the final rank.

Floors (at least this severe when confirmed): empty or catch-all handler that hides errors in production code (high), blocking call in an async or request path (high), N+1 query in a hot path (high), secret committed in source or CI config (critical), broken caller (high), test removed or skipped without a stated reason (high).

Then weigh by how central the finding is to what the change exists to do:
- **Raise** a finding that hits the heart of the change. An untested 250-line adapter that is the whole migration is not a minor test gap.
- **Lower** the expected, self-healing cost of a deliberate and correct decision, and frame it as a decision to confirm rather than a defect.

## Labels for humans

Every reported finding carries one label:

| Label | Meaning |
| --- | --- |
| **Blocker** | Must fix before merge (critical or high, confirmed) |
| **Fix** | Should fix before merge (medium, confirmed) |
| **Consider** | Worth doing, not required (low) |
| **Nit** | Optional polish (info, review domain only) |
| **Question** | Needs the author's answer (unclear intent, by-design candidate) |

Zero findings is a valid result.
