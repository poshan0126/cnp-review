# What not to report

These rules remove style, taste and speculation about things the repository cannot show. They never justify dropping a plausible defect in the code itself: report that at confidence 50.

## Do not report

- Change mode: code the change neither touches nor makes newly relevant.
- What a configured linter, formatter or type checker catches.
- Style and naming taste.
- A missing best practice with no affected user, resource or boundary.
- Defense in depth when the primary control works.
- Guesses about deployment, proxy, browser or provider behavior the repo does not show. Use `needs_validation` with a named blocker.
- A user acting on their own data, described as privilege escalation.
- A rule the code silences with a stated reason.
- Coverage percentages. Name the untested branch.
- Documentation, unless it is executed: scripts CI runs, prompts, templates.
- Prompt injection with no consequence. It is a finding only when model output reaches an action, a sink or another user's data.

## Operator-controlled values

Settings files, deploy-time environment variables, constants and hardcoded URLs are operator-controlled. A request to one is not SSRF. A query built from one is not injection.

Check who sets the value. An env var a proxy fills from a request header, a CLI flag an untrusted caller passes, or a config value tenants edit in an admin UI is attacker-reachable.

## Exclusions that are often wrong

| Common exclusion | Wrong when | Rule |
| --- | --- | --- |
| No memory-safety bugs in memory-safe languages | `unsafe`, FFI, native extensions. Panics, nil dereferences and data races are bugs | Exclude only safe code with no `unsafe` or FFI on the path |
| No denial of service | Credential stuffing, OTP or reset abuse, one request triggering expensive work or unbounded allocation | Report when one actor causes real impact |
| Path-only SSRF is fine | Redirects, proxies, credentials sent along, internal endpoints on the same host | Trace redirects and credentials first |
| ReDoS is not a bug | Untrusted input reaches a backtracking pattern on a request path | Check input bounds and cost |
| Log injection is not a bug | Forged audit entries; parsers that act on log content | Check what reads the log |
| UUIDs are unguessable | IDs leak through URLs, logs and shared links | An ownership check is still required |
| Tests are out of scope | A weakened assertion hides a regression | Skip fake secrets in fixtures; review test logic |
| Outdated dependencies are someone else's job | This code reaches the vulnerable function | Report reachable advisories |

## No keyword filters

Do not drop findings because their text matches a word list or their file has a certain extension. A filter removes real defects without anyone seeing it happen. Each exclusion is a judgment about one finding.
