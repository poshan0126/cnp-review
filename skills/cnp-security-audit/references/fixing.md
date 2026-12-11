# Fixing findings

Fix only when the user asks. One finding at a time.

## Which findings

| `fix_class` | Action |
| --- | --- |
| `auto` | Apply on request |
| `manual` | Show the options and ask |
| `advisory` | Report only |

Do not fix a finding below confidence 75 or a `needs_validation` finding: a fix for a defect that is not proven adds risk and removes nothing. Do not fix a gate relaxation: it needs a human answer.

## Each fix

1. Write the smallest change that removes the root cause. No refactor, no rename, no unrelated cleanup.
2. Add or name the regression test: the input that failed before and passes after.
3. State three claims and check each against the diff of the fix:
   - **Targeted**: the change removes the cause the finding names.
   - **No new defect**: the change adds no new input path, weaker check or failure mode.
   - **Behavior unchanged**: valid inputs get the same results as before.
   A claim you cannot support means the fix is not ready.
4. With the user's yes, run the relevant tests. A failure: revert that fix and report it.

## Re-review loop

After fixes, review the fix diff with the same domain. Repeat at most 3 rounds. Stop early when a round finds nothing. Findings left after round 3 go in the report as open.

## Output

Per finding: fixed (commit or diff), declined (reason), or needs the user. Without a git repository, write each fix as a patch file under `.cnp/patches/` instead of editing.
