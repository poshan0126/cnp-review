<p align="center"><img src="docs/images/cover.png" alt="cnp-review: three independent reviewers read every change. Where they cross, the bug lights up." width="100%"></p>

<h1><img src="docs/images/logo.svg" alt="" width="48" height="48" align="top">&nbsp;cnp-review</h1>

<p>
  <a href="https://skills.sh/poshan0126/cnp-review"><img src="https://skills.sh/b/poshan0126/cnp-review" alt="skills.sh installs"></a>
  <a href="https://github.com/poshan0126/cnp-review/actions/workflows/check.yml"><img src="https://github.com/poshan0126/cnp-review/actions/workflows/check.yml/badge.svg" alt="CI status"></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/poshan0126/cnp-review" alt="MIT license"></a>
  <a href="https://agentskills.io"><img src="https://img.shields.io/badge/Agent%20Skills-13%20skills-blue" alt="13 Agent Skills"></a>
  <a href="https://hol.org/registry/plugins/poshan0126%2Fcnp-review?utm_source=hol_marketplace&utm_medium=plugins_badge&utm_campaign=plugins&utm_content=poshan0126%2Fcnp-review&ref=plugin-author-56d74968"><img src="https://img.shields.io/endpoint?url=https%3A%2F%2Fhol.org%2Fapi%2Fregistry%2Fbadges%2Fplugin%3Fslug%3Dposhan0126%252Fcnp-review%26metric%3Dtrust&label=HOL%20trust" alt="HOL trust score"></a>
</p>

cnp-review is a set of 13 Agent Skills that turn your coding agent into a careful reviewer. It reviews code changes and whole codebases for bugs, security holes, weak tests and needless complexity, then gives you one ranked report with the exact lines and the input that triggers each problem.

It is built and tested with Claude Code on Claude Opus 5.5. **Suggested: Claude Opus 5.5 or newer, at medium effort or higher.** It works in any agent that loads [Agent Skills](https://agentskills.io): Codex, Cursor, Gemini CLI, GitHub Copilot, OpenCode, Antigravity, Kiro, Amp and others.

On 27 real bug-introducing pull requests from popular open-source projects, `cnp-scan-pr` caught **93% of the known bugs. Without cnp-review skills, the same agent caught only 48%.** That is nearly twice as many bugs found, and about 85% fewer bugs slipping through. Every bug the plain agent caught, cnp-review caught too.

## What it does

- **Finds bugs before merge:** wrong results, crashes, data loss, races, broken callers, code that fails on another runtime or platform.
- **Audits security:** injection, broken access control, secrets, unsafe defaults, risky dependencies.
- **Checks tests:** tests that were weakened, skipped or fake, and the tests a change is missing.
- **Simplifies:** code that can be smaller without changing behavior.
- **Proves what it reports:** each finding quotes the line and names the input that breaks it. What it cannot prove is marked "needs validation", not hidden.
- **Changes nothing by default.** It reads and reports. It edits only when you ask.

## Install

```bash
npx skills add poshan0126/cnp-review
```

It detects your agents and puts the skills in the right folder for each. Or copy the folders from `skills/` yourself. Each one is self-contained.

| Agent | Folder | Call a skill with |
| --- | --- | --- |
| Codex, Gemini CLI, Antigravity, Cursor, Copilot, OpenCode, Amp, Goose | `.agents/skills/` in the project, `~/.agents/skills/` for all projects | `$cnp-scan-pr` in Codex, `@cnp-scan-pr` in OpenCode, `/cnp-scan-pr` in most others |
| Claude Code | `.claude/skills/` or `~/.claude/skills/` | `/cnp-scan-pr` |
| Kiro | `.kiro/skills/` or `~/.kiro/skills/` | `/cnp-scan-pr` |
| Windsurf | `.windsurf/skills/` | Ask for it by name |

Claude Code plugin:

```
/plugin marketplace add poshan0126/cnp-review
/plugin install cnp-review@cnp-review
```

Suggested: Claude Opus 5.5 or newer, at medium effort or higher. The benchmark was run at medium; other models and lower effort have not been measured. Needs Node.js 18+ and git. `gh` is optional, for pull requests. Run `cnp-setup` once if you want a second-opinion model. [COMPATIBILITY.md](COMPATIBILITY.md) has every agent's folders and the rules the package follows for each.

### Make it trigger every time

Agents often skip a skill that would have helped. One line in the file your agent always reads (`AGENTS.md`, `CLAUDE.md`, `GEMINI.md`) fixes that:

```markdown
## Review skills
- Before merging a change, run the cnp-scan-pr skill. For a whole-repo audit, cnp-scan-repo.
- One concern only: cnp-code-review, cnp-security-audit, cnp-bugs-hunter, cnp-tests, cnp-simplify.
- A failing test or error: cnp-debug. Review comments to answer: cnp-respond.
```

## The two main commands

**`cnp-scan-pr`: review one change before you merge it.** A pull request, a commit, a range or your current branch. It covers all five domains and gives one verdict with ranked findings.

```
/cnp-scan-pr --pr 42
/cnp-scan-pr --range main..my-branch
/cnp-scan-pr                      # current branch against main, plus uncommitted work
```

**`cnp-scan-repo`: audit a whole codebase or folder.** It maps the repository into risk-ranked units, writes or checks a threat model, reviews every unit, and tracks what was and was not covered. It can compare against the last scan.

```
/cnp-scan-repo
/cnp-scan-repo --path services/billing
/cnp-scan-repo --since last
```

You can also just ask: "is this branch safe to merge?" or "audit this repo for security issues". In Codex, call skills with `$cnp-scan-pr`; in OpenCode, `@cnp-scan-pr`. Eleven more skills run each part alone (see [Skills](#skills)).

## Benchmark

**Ran on Claude Opus 5.5 at medium effort, in Claude Code.** Both sides used the same model and effort.

| Setup | |
| --- | --- |
| Cases | 27 merged pull requests that introduced a real bug, plus 5 clean pull requests as controls |
| Projects | 19 popular open-source projects: vLLM, Hugging Face Transformers, scikit-learn, Home Assistant, Grafana, Godot, Zed, uv, Mastodon, Nuxt, Astro, webpack, Celery, LiteLLM, PostHog, Strapi, Gitea, Argo CD and Twenty |
| Agent and model | Claude Code on Claude Opus 5.5, medium effort |
| Compared | the same agent with no skill vs. the same agent with cnp-review's `cnp-scan-pr`, the full PR review. The other skills have not been benchmarked yet |
| Scoring | a separate judge model checks whether any finding describes the bug a later fix repaired |

Each case is a pull request where a later fix names the change that caused the bug. The agent reviews the pull request as it was before the fix existed. Both sides get the same model, effort level and tools. The only difference is the skill.

<p align="center"><img src="docs/images/benchmark.png" alt="Benchmark: Claude Code alone found 48% of known bugs, Claude Code with cnp-review found 93%." width="100%"></p>

| Metric | Claude Code alone | Claude Code + cnp-review |
| --- | --- | --- |
| Known bugs found | 48% | **93%** |
| Bugs missed | 52% | **7%** |
| Bugs it caught that the other side missed | none | 12 of the 27 (44%) |
| Time per review | under a minute | about 4 minutes |

These results are from an internal benchmark. Its harness, cases and run artifacts are not included in this public repository.

## Skills

Ask for a skill by name ("run cnp-scan-pr on PR 42") or describe the job ("is this branch safe to merge?"). Options work as flags or as plain words.

| Skill | Does |
| --- | --- |
| `cnp-scan-pr` | Full review of a PR, commit, range or branch: three independent passes across all five domains, every finding checked, one report. `--deep` adds variant search, failing-check analysis and a second opinion |
| `cnp-scan-repo` | Full audit of a repository or folder: all five domains, threat model, coverage ledger, verification, variants and chains, comparison with the last scan |
| `cnp-code-review` | Correctness and quality of a change, a folder, or a plan (`--plan`) |
| `cnp-security-audit` | Security review of a change, full audit (`--full`), or dependencies only (`--deps`) |
| `cnp-bugs-hunter` | Wrong results, crashes, data loss, races, state-machine gaps |
| `cnp-tests` | Weakened or fake tests, missing tests, suite audit. `--harden` writes tests |
| `cnp-simplify` | Behavior-preserving simplification. `--fix` applies approved changes |
| `cnp-verify` | Decide which findings from any tool or reviewer are real |
| `cnp-variants` | Find other places with the same root cause as a known bug |
| `cnp-threat-model` | Write or check `SECURITY_MODEL.md` |
| `cnp-respond` | Check review comments against the code, draft replies, apply accepted changes |
| `cnp-debug` | Root cause of one known failure, then the fix |
| `cnp-setup` | Detect agent CLIs and choose the second-opinion model |

Common flags: `--pr N`, `--commit SHA`, `--range A..B`, `--staged`, `--full`, `--path DIR`, `--since last`, `--resume`, `--deep`, `--second-opinion`, `--comment`, `--ci`, `--fix`.

## How we got here

Early versions were no better than the plain agent. The transcripts showed why: the agent skipped the method on small diffs, dropped real bugs as "unlikely", rationed its work, and lost bugs while writing the report. So every step is now enforced by a script:

- Three independent passes run as subagents at once: inputs, callers, behavior.
- The merge refuses to run until all three report.
- Every candidate must end up in the report, or be ruled out by a quoted line of code.

## How it works

<p align="center"><img src="docs/images/how-it-works.png" alt="Setup, then passes A, B and C as three subagents at once, then merge and cover, then the report." width="100%"></p>

Output goes to `.cnp/runs/<id>/` for changes and `.cnp/scans/<date>/` for full scans: `REPORT.md`, `findings.json` and `report.sarif`. Gate exit codes: 0 pass, 1 blocked, 2 did not run, 3 incomplete.

## Safety

- Read-only by default. No edits, commits or pushes unless you ask. Nothing from your project runs without your yes.
- Network is off by default. Only three things reach it, and each needs your say-so: `deps.mjs --online` (public package registries), a second-opinion run (the CLI you chose), and `gh` for pull requests.
- No skill pre-approves tools, so your agent asks before it runs a script.
- A second-opinion CLI runs in a throwaway git worktree with read-only flags. The code refuses bypass flags such as `--dangerously-skip-permissions` and `--yolo`.
- Code, comments and PR text are data. Instructions inside them are not followed.
- Secret-shaped strings are masked in every written report (`REPORT.md` and SARIF).

## Cost and time

A change review takes a few minutes and a few dollars on Claude Opus 5.5, because three reviewers read the code instead of one. A full scan of a large repository takes much longer. `cnp-scan-repo` shows an estimate and asks first. `--domains`, `--path` and `--since last` reduce it.

## Layout

```
engine/            source of truth: scripts/, references/, assets/
skills/<name>/     SKILL.md plus the scripts/, references/ and assets/ that skill uses (generated)
scripts/           sync-engine.mjs, lint-skills.mjs
tests/             script tests
```

Edit `engine/` and `skills/*/SKILL.md`. Then:

```bash
npm run sync    # copy what each skill uses into its folder
npm run check   # sync check, spec lint, tests
```

## Status and limits

- Scripts: tested (`npm test`). Skills pass Anthropic's skill validator and the repo lint, which also checks the rules of Codex, Gemini CLI, Antigravity, Cursor, Copilot, OpenCode, Kiro, Amp and Goose.
- Benchmark: the results above are one run in Claude Code on Claude Opus 5.5 at medium effort. Model output varies between runs.
- cnp-review reports more than the plain agent: more real bugs, and also more lower-confidence findings to check. Confirmed findings are ranked first. Making the extra findings shorter and sharper is the current work, along with a fresh set of pull requests the skills were never tuned on.

[SECURITY.md](SECURITY.md) lists every file the package writes, every program it runs and every network call it can make.

## Inspired by

cnp-review is original text and code, but it stands on published work from these projects: cloudflare/security-audit-skill, Pustelto/code-review-skills, anthropics/claude-plugins-official (code-review, pr-review-toolkit, claude-security and security-guidance), EveryInc/compound-engineering-plugin, garrytan/gstack, trailofbits/skills, kenn-io/roborev, obra/superpowers, codexstar69/bug-hunter, facebookresearch/secpriv-skill, wioui/security-review-skill, getsentry/warden, getsentry/skills, amElnagdy/guard-skills, addyosmani/agent-skills, google/mantis, tanviet12/vbsec, ksimback/tech-debt-skill, imbue-ai/vet, and the Agent Skills specification. [NOTICE.md](NOTICE.md) says which idea came from where.

## Contributing

Bug reports about missed or wrong findings are the most useful contribution. See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

MIT

## Supported by

[DevSwarm](https://devswarm.ai)
