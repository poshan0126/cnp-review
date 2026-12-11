# Verification

Every finding is challenged before it is reported. Verification ranks findings. It does not delete them: a finding is dropped only when a quoted line shows it cannot happen. Everything plausible stays, at confidence 50 if it is not proven. Passing types, lint or tests, and what a description says, are hints. A claim is confirmed only by reading the code that proves it.

## Refute pass

Give each finding to an agent that did not write it. Without subagents, do it yourself after all hunting is done, re-reading the code. The verifier:

1. Opens every cited file and line and checks the quote matches.
2. Confirms the stated actor can reach the first step and the last step is the claimed effect.
3. Finds the strongest control on the path: validation, authorization, normalization, framework protection, a type guarantee, a guard in a caller.
4. Decides whether the change introduced it. Older defects get `pre_existing: true`.
5. Returns one status: `confirmed`, `rejected` (cite the line that disproves it), `unclear`, or `needs_validation` (name the fact outside the repo in `blockers`).

## Rules

- **Quote the line.** Confidence 75 or 100 needs the verbatim line with `file:line`. "Field X does not exist" needs the model or migration where X would be defined. "Race between A and B" needs both quoted. "Swapped arguments" needs the call and the signature. Without the quote, the most you can claim is 50.
- **Both sides.** A cross-file, async or lifecycle claim cites both ends.
- **Check the installed version.** For a claim about a library or framework, read its source in `node_modules`, `site-packages` or the vendor folder, or its docs for the locked version. Do not rely on memory of the API.
- **Check framework defaults.** Before reporting a missing protection, confirm the framework does not already provide it and that the project has not turned it off.
- **Do not strengthen the effect.** A crash is not code execution. Slow is not an outage. A user acting on their own data is not privilege escalation.
- **Test when safe.** For a logic bug in a pure function, a scratch test or REPL call settles it. Ask before running project code.
- **Dismissal needs a citation.** No `file:line` for the guard means `unclear`, not `rejected`.
- **"Unlikely" is not a dismissal.** "Callers don't do this today" or "unlikely in practice" keeps the finding at 50 with the reason stated. A later caller, a stored row or another producer can make it real.
- **Lower, do not delete.** A pruning pass lowers borderline findings to confidence 50. Deleting in bulk removes real defects along with the noise.

## Referee

A third agent, or a fresh step, re-traces from the code alone: every critical or high finding the verifier rejected, every severity dispute, every `unclear` critical. With 20 findings or fewer, it re-traces all criticals and highs.

## Security: six gates

`confirmed` needs all six:

1. **Process.** Every step has evidence.
2. **Reachability.** The attacker reaches and controls the data at the vulnerable point.
3. **Impact.** Code execution, privilege gain, cross-tenant access, disclosure or integrity loss. Robustness alone fails this gate.
4. **Proof.** Pseudocode, a test or a step list shows control, trigger and impact.
5. **Bounds.** Any arithmetic or length condition the bug needs is possible after the earlier checks.
6. **Environment.** No visible protection fully prevents it.

Also check: conditions that make the code unreachable; assertions that are defensive, not bugs; whether the data source is attacker-controlled; whether a check-then-use value can change in between; whether concurrent access is possible; whether this is the primary control or defense in depth.

## Other models and tools

Output from a second model, a scanner or a bot is a claim. It goes through the same refute pass. Agreement with an independent finding raises confidence one anchor; the merge script applies it.

## After verification

- **Compound risks.** Look across findings for defects that exist only together: one pass finds a value can be null, another finds a caller that passes it unwrapped. Write each as a new finding citing both.
- **Final sweep.** Re-read the three riskiest hunks and ask what no pass owned.
