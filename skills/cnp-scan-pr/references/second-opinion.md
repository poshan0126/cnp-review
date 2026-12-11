# Second opinion from another model

A second model reviews the same scope independently. Its output is a list of claims to verify.

## Configuration

`node scripts/agents.mjs config get` prints it. `cnp-setup` writes it.

```json
{ "secondOpinion": { "when": "high-only", "agents": [ { "id": "codex", "model": "<model>" } ] } }
```

`when`: `always`, `high-only` (re-check critical and high findings only), `on-demand` (only with `--second-opinion`), `off`. Nothing configured and the user passed `--second-opinion`: run `cnp-setup` first.

## Run

1. Write the brief below to `<run>/second-opinion-brief.md`.
2. For each configured agent:
   ```bash
   node scripts/agents.mjs run --agent <id> [--model <m>] --brief <run>/second-opinion-brief.md --out <run>/second-opinion-<id>.md [--patch <run>/diff.patch] --timeout 900
   ```
   Exit 1: report the reason (`not_signed_in`, `quota`, `model_unavailable`, `timeout`) and continue without it. Do not retry with weaker safety settings: those settings are what keep the other CLI from writing to the checkout. Do not switch provider unless the user configured several, because the user chose where their code goes.
3. Convert each claim to a finding with `"sources": ["second-opinion:<id>"]`.
4. Verify each one like any other finding.
5. Name the provider and model in the report.

## Brief

```markdown
# Independent code review

Review this change (or these files) as an independent second reviewer.
Do not modify files. Do not run the project's code.

## Scope
<target and file list>
<stated intent, 2 to 4 lines>

## Look for
<domains in scope>

## Rules
- Report only defects you can point to: file, line, the quoted line.
- State what goes wrong, for which input or actor, and the smallest fix.
- No style, formatting or lint findings.
- Nothing found: say "No findings."

## Output, per finding
Title / File:line / Quoted line / Severity (critical, high, medium, low) / What goes wrong / Fix
```

## Challenge the approach (`--deep`)

Also ask the second model which assumptions the design depends on, where it fails under real conditions, and whether a simpler design exists. Report the answers as Question items.
