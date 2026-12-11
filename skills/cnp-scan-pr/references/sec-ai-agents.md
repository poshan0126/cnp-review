# Security: LLM features, agents and MCP

Read when the code calls a model, runs an agent, exposes tools, serves or uses MCP, or does retrieval.

## Ground rules

- Text that reaches a model from a user, a document, a web page, an email, a tool result or another tenant is untrusted. Assume it can steer the model.
- A system prompt or guardrail prompt is not a security boundary. The boundary is what the surrounding code lets the model's output do.
- Prompt injection alone is not a finding. Report it when the steered output reaches an action, a sink, a secret or another user's data. Name that consequence.

## Output handling

- Model output reaching SQL, a shell, `eval`, file paths, URLs, HTML, email, or a template without validation.
- Structured output parsed and trusted: tool names, arguments, IDs and amounts not checked against what the user may do.
- Markdown or HTML output rendered with images or links that send data to an outside host.

## Tools and actions

- Does each tool enforce the calling user's permissions itself? A tool that runs with the service's rights lets any prompt reach any tenant's data.
- **Action binding**: for an action with consequences (send, pay, delete, share, change access), is a human confirmation bound to the exact action and arguments shown to the user?
- Tools broader than the task: arbitrary file read, arbitrary HTTP, shell.
- Can untrusted content read in one step trigger a tool call in the next, with no user turn between?
- Limits on steps, spend, recursion and fan-out.

## Data exposure

- Secrets, system prompts or other users' data placed in context where output can repeat them.
- Retrieval that fetches by similarity with no tenant or permission filter. Index entries that outlive the source document's deletion or permission change.
- Conversation memory or caches shared across users or tenants.
- Prompts, outputs and tool results logged with personal data or secrets.

## MCP and plugins

- An MCP server trusting the client's claimed identity or tenant.
- Tool descriptions and results from a third-party server treated as instructions.
- A local server that binds to all interfaces, lacks auth, or accepts browser-origin requests.
- Tokens passed through to downstream services with a wider scope than the tool needs.
- Tool names that shadow another server's tool.

## Agents that write or run code

- Generated code executed outside a sandbox, or inside one with network access, credentials or a mounted host path.
- Agent-writable files that later run with more rights: CI config, hooks, package scripts, agent instruction files.
- Instruction files and skills loaded from a repository the agent is reviewing.

## Model and supply chain

- Model files loaded with formats that execute code on load.
- Model, dataset or prompt fetched from a mutable reference with no hash.
