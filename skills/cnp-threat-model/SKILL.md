---
name: cnp-threat-model
description: Threat model writer that creates or updates SECURITY_MODEL.md from the code, covering exposure, assets, actors and trust, boundaries, invariants, and wanted and unwanted finding classes. Use when the user asks for a threat model, security model, attack surface or trust boundaries, or who could attack a system and how, and before a first security audit. Not for finding vulnerabilities (use cnp-security-audit).
license: MIT
compatibility: Needs git and Node.js 18 or newer. gh is optional, for pull request targets and comments. Works in any agent that loads Agent Skills.
metadata:
  author: poshan0126
  version: "0.0.1"
---

# cnp-threat-model

Write the threat model from the code, confirm it with the owner, save it only with their yes.

## Rules

These hold for every step.

- **Edit nothing outside `.cnp/`** until the user approves the draft. Then write only `SECURITY_MODEL.md`.
- **Stay inside the scope the user gives.** When they name files or folders, every finding must be in them. Read code outside the scope only to confirm a finding inside it. A problem you notice outside goes in one line under "Outside the requested scope" at the end, never in the findings.
- **Run each script as one plain command:** `node <skill folder>/scripts/<name>.mjs ...`, with the full path. No `cd`, `&&`, pipes or shell variables around it. Many agents approve a command by its first word and refuse chained ones.

File paths in this skill are relative to this skill's folder. Run each script by its full path, from the repository under review: `node <skill folder>/scripts/<name>.mjs`. Every script has `--help`. Relative paths given to a script are taken from the repository root.

## Steps

1. `node scripts/repo-map.mjs --out .cnp/scans/model [--path DIR]`. Read the entry points, auth code, data models, external calls and deploy files it ranks highest.
2. Draft every section of the format. State only what the code shows. Unsure: choose the reading with less protection and mark it "(to confirm)".
3. Ask the owner what the code cannot answer: who can reach the system, which actors are trusted, what is out of scope, which controls live outside the repo.
4. Updating: list drift first (entry points, actors, external calls, data stores in code and not in the model), then propose edits.
5. Show the draft. Write `SECURITY_MODEL.md` only after a yes.

## Arguments

Options can arrive as flags or as plain words in the request. Both mean the same.

| Argument | Meaning |
| --- | --- |
| (none) | Create, or update if one exists |
| `--path DIR` | A model for one folder |
| `--check` | Report drift only. Write nothing |

## Files

Read first: [safety](references/safety.md), [threat-model-format](references/threat-model-format.md).

| Read | When |
| --- | --- |
| [context](references/context.md) | When `.cnp/context.md` exists |

## Scripts

Run them, do not read them. Each prints one summary line or JSON. Run with `--help` for options.

- `scripts/repo-map.mjs`: Split the repository into risk-ranked units and start the ledger

## Gotchas

- `scripts/...` means this skill's folder. If the repository under review has its own `scripts/` folder, a bare `node scripts/<name>.mjs` typed at its root runs the wrong file or fails.
- A README claim is not a control. Record a control only when the code that enforces it is found.
- Middleware registered on the app may not cover every router, blueprint or sub-app. Check where each one is mounted.
- A model in a subfolder narrows the root model for that folder. It does not replace it.

## Output

A draft in chat. `SECURITY_MODEL.md` at the repository root only after a yes. With `--check`, a drift list and no file.
