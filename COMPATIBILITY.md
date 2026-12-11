# Compatibility

cnp-review follows the Agent Skills specification and the published skill rules of each agent below. This file records those rules and how the package meets them. `npm run lint` enforces the ones a script can check.

## Where each agent reads skills

| Agent | Project folder | Personal folder | Call a skill with |
| --- | --- | --- | --- |
| Codex, ChatGPT | `.agents/skills/` (every folder up to the repo root) | `~/.agents/skills/` | `$cnp-scan-pr`, or `/skills` |
| Claude Code | `.claude/skills/` | `~/.claude/skills/` | `/cnp-scan-pr` (`/cnp-review:cnp-scan-pr` as a plugin) |
| Gemini CLI | `.agents/skills/`, `.gemini/skills/` | `~/.agents/skills/`, `~/.gemini/skills/` | Ask for it. Gemini asks before activating |
| Antigravity | `.agents/skills/` | `~/.gemini/config/skills/` | `/cnp-scan-pr` |
| Cursor | `.agents/skills/`, `.cursor/skills/` | `~/.agents/skills/`, `~/.cursor/skills/` | `/cnp-scan-pr` |
| GitHub Copilot (CLI, cloud agent, VS Code) | `.github/skills/`, `.agents/skills/`, `.claude/skills/` | `~/.copilot/skills/`, `~/.agents/skills/` | `/cnp-scan-pr` |
| OpenCode | `.opencode/skills/`, `.agents/skills/`, `.claude/skills/` | `~/.config/opencode/skills/`, `~/.agents/skills/` | `@cnp-scan-pr` |
| Kiro | `.kiro/skills/` (CLI 3.7.1+ also `.agents/skills/`) | `~/.kiro/skills/` (CLI 3.7.1+ also `~/.agents/skills/`) | `/cnp-scan-pr` |
| Amp | `.agents/skills/`, `.claude/skills/` | `~/.config/agents/skills/`, `~/.agents/skills/` | Ask for it |
| Goose | `.agents/skills/` | `~/.agents/skills/` | `/skills cnp-scan-pr` |
| Windsurf | `.windsurf/skills/`, `.agents/skills/` | `~/.codeium/windsurf/skills/`, `~/.agents/skills/` | Ask for it |

`.agents/skills/` is the shared folder most agents read. Claude Code needs `.claude/skills/`. For the Kiro IDE, use `.kiro/skills/`.

Kiro custom agents do not load skills by default. Add `"resources": ["skill://.kiro/skills/**/SKILL.md"]` to the agent's config.

## Rules and how the package meets them

| Rule | From | In this package |
| --- | --- | --- |
| `name` is lowercase letters, digits and hyphens, 64 characters at most, equal to the folder name. No slashes, colons or dots | Specification, VS Code (a bad name fails to load with no error), Kiro, Cursor, Amp | Lint. All names are `cnp-<word>` |
| Only spec frontmatter fields. Claude Code-only fields are rejected by claude.ai and the Skills API | Anthropic | Only `name`, `description`, `license`, `compatibility`, `metadata` |
| No unquoted `: ` in frontmatter values. It is the most common reason a skill fails to parse in another client | Agent Skills client guide | Lint. No value contains `: ` or ` #` |
| A skill with no description is not offered to the model | OpenCode, Cursor, client guide | Every skill has one |
| The description leads with the main use case and trigger words, and stays short, because long lists get shortened | Codex (list capped at 2% of context, or 8,000 characters), Antigravity (20,000-token shared budget, largest entries dropped first), Claude Code (1% of context) | Each description is under 450 characters and starts with what the skill is for. All 13 total about 5,400 characters. Lint enforces both |
| Say when the skill should not trigger, and name the right skill | Codex, Antigravity, Gemini CLI (no overlap between descriptions) | Each description ends with "Not for ... (use ...)" |
| Third person | Anthropic, Antigravity | Yes |
| `SKILL.md` under 500 lines and about 5,000 tokens | Specification, Anthropic, Gemini CLI | Largest is about 120 lines |
| `SKILL.md` body under 24,000 bytes. The rest is cut from the bottom | Antigravity | Largest is about 11,000 bytes. Lint |
| A file read returns at most 800 lines or 45 KiB | Antigravity | Largest reference is about 120 lines. Lint |
| References one level deep, each linked from `SKILL.md` with when to read it | Specification, Anthropic, Antigravity, Kiro | Each `SKILL.md` has a Files table of Markdown links. Lint |
| Bundled files referenced by relative path from the skill folder, with forward slashes | Specification, VS Code, Cursor, Amp | Yes |
| List the bundled scripts. Run them as black boxes, starting with `--help` | Agent Skills scripts guide, Antigravity | Each `SKILL.md` has a Scripts list. Every script has `--help` |
| Scripts are self-contained, take no prompts, print short clear errors and no stack traces | Specification, Cursor, Gemini CLI | Zero dependencies, flags only, one-line errors, exit codes in `--help` |
| Agents run scripts from different folders: the project root, a subfolder, or the skill folder | Gemini CLI (full path from the project), Copilot (skill base directory), client guide (resolve against the skill folder) | Every script finds the git root itself. Relative path flags are taken from that root. Tested from all three places |
| Installed skills sit inside the project as untracked files | All agents with project skills | The scripts leave agent folders out of the change under review and out of the repository map. Tested |
| No README, changelog or install guide inside a skill folder | Codex and Gemini CLI skill creators | Lint |
| No secrets in skill files | Gemini CLI | None. The config script refuses to store keys |
| One job per skill | Codex, Antigravity, Goose, Gemini CLI | 13 skills, one job each. The two scan skills chain the others on purpose |
| Imperative steps with stated inputs and outputs, and a check at the end | Codex, Goose | Numbered steps, a defined output, and a validate step before every findings report |
| Give complex skills a way to choose the path | Antigravity | Multi-mode skills start with a "Pick the mode" line |
| Arguments reach a skill as free text in most agents | Kiro, Copilot, Codex, Gemini CLI | Each Arguments table says flags and plain words mean the same |
| Optional display metadata in `agents/openai.yaml`: name, 25 to 64 character blurb, starter prompt that names the skill | Codex | Each skill has one. Lint checks the lengths |
| Pre-approving shell tools lets a skill run commands with no prompt. Leave it out when in doubt | GitHub Copilot | No skill sets `allowed-tools`. The agent asks before running each script |
| Nothing in a skill may depend on one agent's tools or variables | Portability | Lint rejects tool names and variables that exist in one agent only. Every step has a fallback for agents without subagents, a question tool or a shell |
| Unique names. Agents resolve clashes differently: first found wins (Amp), last found wins (OpenCode), both shown (Codex) | Amp, OpenCode, Codex | The `cnp-` prefix keeps the skills clear of built-in ones such as `code-review` |

## Not covered

- Plugin manifests for Cursor, Codex, Gemini CLI extensions and Antigravity are not included. Install with `npx skills add` or copy the folders. Only the Claude Code plugin manifest ships.
- The skills have been run and benchmarked in Claude Code. For the other agents, the table above is checked against each agent's documentation as of December 2026, not against live runs.
