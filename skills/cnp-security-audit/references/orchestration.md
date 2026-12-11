# Running passes in any agent

Hosts differ. Every step has a fallback.

| If the host has | Use it for | Without it |
| --- | --- | --- |
| Subagents | Independent passes, verifiers, the blind hazard check | Run each pass as its own step, in order, re-reading the code. A later step must not reuse an earlier step's reasoning about the same finding |
| A question tool | Cost check, setup choices | Ask in plain text and wait |
| Background tasks | Long full-mode scans | Run in the foreground; report progress per unit |
| A shell | Scripts, git, search | Read files with the host's file tools. Name each script step you skipped in the report |

## Independent passes

- **Fresh context.** A reviewer gets files, the diff, the packet path and the requirements. It does not get your history or your conclusion.
- **No nesting.** A dispatched reviewer starts no further agents.
- **Bounded reads.** List the files in the brief. A reviewer may open a few more to confirm one reference.
- **At most four reviewer roles per domain pass.** Eight measured worse than four.
- **Structured return.** Findings JSON plus the list of files read.

## Models

Use the strongest available model to find and verify defects. In one measurement the same skill found 0.73 of known bugs on a frontier model and 0.45 on a smaller one. Smaller models are fine for listing files, skip checks and summarising a PR description.

## Cost

- `--domains a,b` limits domains. `--path` limits folders. `--since last` re-checks only what changed.
- Stop a line of investigation once the question is settled. Record the result.

## State

- Write intermediate files under `.cnp/runs/<id>/` (change mode) or `.cnp/scans/<date>/` (full mode). Read them back from disk between steps.
- A failed step (tool error, refused permission, missing file) stops that step only. Say what is missing and continue. It appears in the report as not reviewed.
