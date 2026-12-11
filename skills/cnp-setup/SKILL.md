---
name: cnp-setup
description: Setup for cnp-review that detects installed AI coding CLIs (Claude Code, Codex, Gemini CLI, Cursor, OpenCode, Copilot, Antigravity and others), asks which one and which model to use as the second-opinion reviewer and when, checks sign-in and saves the choice. Use when the user asks to set up or configure cnp-review or change the second-opinion model, or when a cnp skill needs a second opinion and none is configured.
license: MIT
compatibility: Needs git and Node.js 18 or newer, and one or more AI coding CLIs on PATH. Works in any agent that loads Agent Skills.
metadata:
  author: poshan0126
  version: "0.0.1"
---

# cnp-setup

Choose the second-opinion reviewer and save the choice.

## Rules

These hold for every step.

- **Run each script as one plain command:** `node <skill folder>/scripts/<name>.mjs ...`, with the full path. No `cd`, `&&`, pipes or shell variables around it. Many agents approve a command by its first word and refuse chained ones.

File paths in this skill are relative to this skill's folder. Run each script by its full path, from the repository under review: `node <skill folder>/scripts/<name>.mjs`. Every script has `--help`. Relative paths given to a script are taken from the repository root.

## Rules

- Do not add bypass flags (`--dangerously-*`, `--yolo`, `--full-auto`, `--trust-all-tools`), even on request. The worktree and read-only flags protect the user's checkout.
- Do not run a CLI's login for the user. Give them the command.
- Do not store keys or tokens.

## Steps

1. **Detect.**
   ```bash
   node scripts/agents.mjs detect --host "<the agent you are running in>"
   ```
2. **Show** a table: name, version, how read-only is enforced, flags verified. Mark the host agent. Nothing installed: list the supported CLIs and stop.
3. **Ask:**
   - Which CLI or CLIs. A different provider from the host gives a more independent view.
   - Which model for each. Show the CLI's model list if it has one. Otherwise accept a name or "default".
   - When: `always`, `high-only` (re-check critical and high findings only; the cheapest useful choice), `on-demand`, `off`.
   - Where to save: user (`~/.config/cnp-review/config.json`) or this repository (`.cnp/config.json`).
   Tell the user that code under review goes to each chosen provider.
4. **Check sign-in** for each choice:
   ```bash
   node scripts/agents.mjs ping --agent <id> [--model <m>]
   ```
   Not ready: report the reason (`not_installed`, `not_signed_in`, `quota`, `model_unavailable`, `timeout`) and the command the user runs to fix it. Do not save an agent that failed unless the user says to.
5. **Save.**
   ```bash
   node scripts/agents.mjs config set --scope user|repo --json '{"secondOpinion":{"when":"high-only","agents":[{"id":"<id>","model":"<model>"}]}}'
   ```
   Exit 2: the script rejected the config. Fix what the message names and run it again.
6. **Optional**, only if the user asks: `failOn` (default high), `minConfidence` (default 75), `allowRunningTests` (ask or never), the test command.
7. **Confirm** the saved config in two lines.

## Files

Read first: [safety](references/safety.md).

## Scripts

Run them, do not read them. Each prints one summary line or JSON. Run with `--help` for options.

- `scripts/agents.mjs`: Detect agent CLIs, run a read-only second opinion, read or save config

## Gotchas

- `scripts/...` means this skill's folder. If the repository under review has its own `scripts/` folder, a bare `node scripts/<name>.mjs` typed at its root runs the wrong file or fails.
- A CLI on PATH can be signed out or out of quota. `detect` shows it is installed. Only `ping` shows it answers.
- A model name the CLI does not know fails at run time, not at save time. Ping with the chosen model before saving.
- The same provider as the host agent tends to make the same mistakes. Say so when the user picks it, and let them decide.

## Output

The saved config file and a two-line confirmation.
