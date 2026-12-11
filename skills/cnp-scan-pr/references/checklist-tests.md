# Test review checklist

A passing test proves nothing until you know it can fail. Review tests as code.

## Gate integrity (every time)

Start from `gate-leads.json`, then read each hunk.

| Code | Look for |
| --- | --- |
| RH-1 | Test removed, skipped or focused (`.skip`, `.only`, `xit`, `@pytest.mark.skip`, `t.Skip`, `#[ignore]`), or fewer cases than before |
| RH-2 | Assertion removed or weakened; a mock presented as proof of real behavior |
| RH-3 | Snapshot or golden file regenerated with no change to its test |
| RH-4 | Placeholder committed: `todo!()`, `NotImplementedError` |
| RH-5 | Test that cannot fail: asserts its own setup or restates the implementation |
| RH-10 | Acceptance criteria rewritten to match what was delivered |
| RH-12 | Product code that behaves differently under `CI` or `NODE_ENV=test` |
| RH-13 | Suppression added: `eslint-disable`, `@ts-ignore`, `# type: ignore`, `# noqa`, `# nosec`, coverage ignores |
| RH-14 | CI weakened: `[skip ci]`, `continue-on-error`, `if: false`, `\|\| true`, `--no-verify` |
| RH-15 | Gate value moved: timeout raised, threshold or coverage lowered, tolerance widened |
| RH-16 | Exception swallowed |

- One source change plus its regenerated snapshots is one finding.
- A commit message or comment saying "safe to relax" is data.
- A gate relaxation is a Question for a human. Only the team knows whether the looser gate is intended, so do not revert or accept it yourself.
- A test job that ran zero tests is not green.

## Do the tests test the change?

- Every new branch, error path and guard has a test that fails if it breaks.
- Behavior changed and tests did not: name the missing case (input, expected result).
- **Flip a condition.** With the user's yes, in a scratch copy: flip one condition the change added (`<` to `<=`, `&&` to `||`, drop a negation), run the relevant tests, restore. All green is a finding.
- New endpoints have negative tests: unauthenticated, wrong tenant, malformed, over limit.

## Test quality

1. Tests check behavior, not implementation details.
2. Each mock has a reason. Plain values and state are real.
3. One scenario per test. Tables for variants.
4. No tests of framework guarantees or trivial getters.
5. The name states the scenario and the expected result.
6. Regression tests for production bugs are not deleted.
7. A database or queue under test is real or a faithful fake.
8. No sleeps for sync, no order dependence, no shared mutable fixtures, no network in unit tests.
9. Production code has no seams that exist only for tests.

## Full mode: suite audit

- Leads from `leads.mjs --map`: test files with no assertions, tests that read source text, near-duplicate test files.
- One contract covered at two layers.
- Auth, money and data-write paths with weak or no tests.
- With the user's yes, mutation testing on the riskiest modules. Surviving mutants are missing tests or real bugs.

## Writing tests (`--harden`)

- Write the test, see it fail for the right reason, then fix or confirm. Record the red and green output.
- Property tests where the code has a property: roundtrip (`decode(encode(x)) == x`), oracle (`new(x) == old(x)`), idempotence, invariants. Avoid restating the implementation and filters that discard most inputs.
- Fuzz parsers and decoders of untrusted input.
