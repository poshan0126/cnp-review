# Notice and credits

cnp-review is original text and code by Poshan Pandey, released under the MIT License. No text was copied from the projects below. The methods they published shaped the design, and they deserve credit:

| Idea used here | Credit |
| --- | --- |
| Scripts plan and merge, models only review; unit review, coverage critic, `needs_validation`, fingerprints, CI exit codes, gate scope and baseline, pipeline safety rules, domain attack-class coverage, benchmark with positive and negative cases | [cloudflare/security-audit-skill](https://github.com/cloudflare/security-audit-skill) (MIT) |
| Read-the-code verification, coverage gate, blast radius, delegation trace, hazard classes, blind hazard classifier, leaf-node reviewers, measured "what did not help" | [Pustelto/code-review-skills](https://github.com/Pustelto/code-review-skills) (MIT) |
| Validator per finding, high-signal-only rules, inline comment rules | [anthropics/claude-plugins-official](https://github.com/anthropics/claude-plugins-official) code-review (Apache-2.0) |
| Silent-failure hunting, comment and type analysis | anthropics/claude-plugins-official pr-review-toolkit (Apache-2.0) |
| Confidence anchors 0/25/50/75/100, quote-the-line rule, reviewer selection by diff content, adversarial techniques | [EveryInc/compound-engineering-plugin](https://github.com/EveryInc/compound-engineering-plugin) (MIT) |
| Gate-integrity patterns (RH codes), enum completeness, LLM output trust boundary | [garrytan/gstack](https://github.com/garrytan/gstack) (MIT) |
| False-positive gates, variant analysis method, insecure defaults, sharp edges, differential review triggers, property catalog | [trailofbits/skills](https://github.com/trailofbits/skills) (CC-BY-SA-4.0; ideas only, no text reused) |
| Second-opinion CLI invocations | [kenn-io/roborev](https://github.com/kenn-io/roborev) (MIT) and trailofbits/skills second-opinion |
| Fresh-context reviewer, receiving review, verification before completion, systematic debugging | [obra/superpowers](https://github.com/obra/superpowers) (MIT) |
| Hunter, skeptic and referee; severity rubric | [codexstar69/bug-hunter](https://github.com/codexstar69/bug-hunter) (MIT) |
| Security and privacy source-to-sink transformation states | [facebookresearch/secpriv-skill](https://github.com/facebookresearch/secpriv-skill) (MIT) |
| AI-written PR checks (package existence, dropped controls) | [wioui/security-review-skill](https://github.com/wioui/security-review-skill) (MIT) |
| Integrity and sabotage review | [getsentry/warden](https://github.com/getsentry/warden) (Apache-2.0) |
| Security model file, Django access review approach | [getsentry/skills](https://github.com/getsentry/skills) (Apache-2.0) |
| Test review rules | [amElnagdy/guard-skills](https://github.com/amElnagdy/guard-skills) (MIT) |
| Invert-a-condition check, doubt-driven review | [addyosmani/agent-skills](https://github.com/addyosmani/agent-skills) (MIT) |
| Production-viability critic, chain step | [google/mantis](https://github.com/google/mantis) (Apache-2.0) |
| Trust levels for input | [tanviet12/vbsec](https://github.com/tanviet12/vbsec) (MIT) |
| Code health dimensions | [ksimback/tech-debt-skill](https://github.com/ksimback/tech-debt-skill) (no licence; ideas only, no text reused) |
| Patch claims (targeted, no new defect, behavior unchanged), report redaction, resumable scans, dangerous-pattern leads | anthropics/claude-plugins-official claude-security and security-guidance plugins (Apache-2.0) |
| Fix classes, bounded re-review loop, design review of a plan | EveryInc/compound-engineering-plugin, kenn-io/roborev |
| State-machine matrix, plan item extraction | garrytan/gstack |
| Units and dimension checks, bisect in debugging | trailofbits/skills |
| Installed-version documentation lookup | codexstar69/bug-hunter |
| Agent leftovers in code | [imbue-ai/vet](https://github.com/imbue-ai/vet) (AGPL-3.0; ideas only, no text or code reused) |
| Project learnings file | google/mantis |
| Skill layout, frontmatter and authoring rules | [Agent Skills specification](https://agentskills.io/specification) |
| Cross-agent skill rules (list budgets, size limits, folders, negative triggers, display metadata) | Documentation of OpenAI Codex, Gemini CLI, Google Antigravity, Cursor, GitHub Copilot, VS Code, OpenCode, Kiro, Amp, Goose and the vercel-labs/skills installer |
