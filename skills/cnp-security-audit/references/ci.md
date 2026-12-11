# Running cnp-review in CI

A review job reads untrusted code and holds a model credential. Set it up so the code under review cannot change the review or reach other secrets.

## Rules

- Run the cnp scripts and skills from the target branch or a pinned release. Not from the pull request's own checkout: a pull request could then rewrite its own reviewer.
- Give the job the model credential only. No deploy keys, cloud credentials or package tokens. Repository token: read contents, write pull-request comments.
- Fork pull requests: run with no secrets, or after a maintainer approves.
- The agent gets read-only file tools. No shell, no network tools.
- Set a timeout.
- Fail closed: exit 2 (did not run) and exit 3 (incomplete) fail the job.
- Start with `--fail-on never` for a few weeks, read the reports, then move to `--fail-on high`.
- `--scope hunk` blocks only on lines the change touches. `--baseline` keeps known findings from blocking.
- Large diffs: set a file or line budget. Past it, review the highest-risk files and report the run as incomplete.

## GitHub Actions example

```yaml
name: cnp-review
on:
  pull_request:
    types: [opened, synchronize, ready_for_review]
permissions:
  contents: read
  pull-requests: write
jobs:
  review:
    if: github.event.pull_request.draft == false && github.event.pull_request.head.repo.full_name == github.repository
    runs-on: ubuntu-latest
    timeout-minutes: 30
    steps:
      - uses: actions/checkout@<commit-sha>
        with: { ref: ${{ github.event.pull_request.base.sha }}, path: base, persist-credentials: false }
      - uses: actions/checkout@<commit-sha>
        with: { fetch-depth: 0, path: pr, persist-credentials: false }
      - name: Review
        working-directory: pr
        env:
          MODEL_API_KEY: ${{ secrets.MODEL_API_KEY }}
        run: |
          # Run your agent headless here with the cnp-scan-pr skill loaded from the base checkout
          # and read-only tools. It writes .cnp/runs/ci/findings.json and coverage.json.
      - name: Gate
        working-directory: pr
        env:
          SKILL_PATH: ${{ github.workspace }}/base/<path to the installed cnp-scan-pr skill>
        run: |
          node "$SKILL_PATH/scripts/gate.mjs" \
            --findings .cnp/runs/ci/findings.json --packet .cnp/runs/ci \
            --coverage .cnp/runs/ci/coverage.json --scope hunk --fail-on high \
            --sarif cnp.sarif --github-annotations
      - uses: github/codeql-action/upload-sarif@<commit-sha>
        if: always()
        with: { sarif_file: pr/cnp.sarif }
```

Replace `<commit-sha>` with pinned SHAs. Uploading SARIF needs `security-events: write`.
