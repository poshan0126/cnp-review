# Security: CI, cloud, deployment and supply chain

Read when the repository has CI workflows, containers, infrastructure code, cloud SDK calls, dependencies or release scripts.

## CI workflows

- Workflows that run on fork pull requests, comments or `workflow_run` with secrets or a write token while checking out or executing the contributor's code.
- Untrusted text (PR title, branch name, issue body, commit message) interpolated into a shell step. Pass it through an environment variable.
- Actions and reusable workflows pinned to a tag or branch. Pin to a commit SHA.
- Token permissions wider than the job needs. Long-lived cloud keys where short-lived identity federation exists.
- Caches and artifacts written by untrusted jobs and read by trusted ones.
- Self-hosted runners reachable from public repositories.

## Dependencies

- Registry or index URL changed. Dependencies from git, tarball or file sources. Lockfile URLs or hashes changed with no manifest change.
- Install and build hooks that fetch, decode or run code, or read credentials.
- A private package name that is also free on the public registry.
- Advisories for locked versions: report when this code reaches the vulnerable function. Missing data is neither a risk nor a pass.

## Containers and hosts

- Runs as root; privileged mode; host network, PID or Docker socket mounted; writable host paths.
- Secrets in image layers, build args or environment dumps.
- Base image by mutable tag. Packages installed with no version or integrity check. `curl | sh`.
- Debug ports, admin consoles and metrics endpoints exposed.

## Cloud and IaC

- IAM: wildcards in actions or resources; roles any principal can assume; pass-role paths to admin.
- Storage, databases, queues and functions reachable from the internet or other accounts.
- Security groups open to the world on admin and data ports.
- Metadata service reachable from request-handling code (SSRF target).
- State files and plan output holding secrets.
- Encryption, logging and deletion protection turned off on data stores.

## Kubernetes

- Service accounts with cluster-wide rights; tokens mounted where not needed.
- No network policy between namespaces. Host paths. Privileged pods.
- Secrets in ConfigMaps or manifests.

## Release and update

- Artifacts not signed or not verified by the updater. Update channel over plain HTTP. Downgrade accepted.
- Publish credentials available to pull-request jobs.
- Build output that differs from the tagged source: generated files committed, binaries checked in.

## Secrets and config

- Secrets in the repo, in CI logs, in client bundles, in mobile apps.
- Production and development sharing keys.
- Feature flags and debug switches whose production default is the unsafe value.
