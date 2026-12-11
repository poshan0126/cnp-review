#!/usr/bin/env node
// Build a diff packet for change mode.
// Targets (pick one; default = current branch against the default branch, plus uncommitted and untracked work):
//   --pr <n>          GitHub PR (needs `gh`, checks nothing out)
//   --commit <sha>    one commit
//   --range <a..b>    commit range
//   --staged          staged changes only
//   --base <ref>      override the base for the default target
// Output: --out <dir> (default .cnp/runs/<id>) containing packet.json and diff.patch.
// Exit 0 on success, 2 when the target cannot be resolved.
import fs from "node:fs";
import path from "node:path";
import { parseArgs, help, git, run, writeJson, sha, die, isTestPath, resolveRepo, pathsFromRepo, AGENT_DIR_RE } from "./lib.mjs";

help(`
Usage: node scripts/diff-packet.mjs [target] [--base REF] [--repo DIR] [--out DIR]

Resolves the change to review and writes packet.json and diff.patch.

Target (pick one; default is the current branch against the default branch,
plus uncommitted and untracked work):
  --pr N          GitHub pull request (needs gh, signed in; checks nothing out)
  --commit SHA    One commit
  --range A..B    Commit range
  --staged        Staged changes only

  --base REF      Base for the default target
  --repo DIR      Repository root (default: current directory)
  --out DIR       Output folder (default: .cnp/runs/<id>)

Exit codes: 0 done, 2 target could not be resolved.
`);

const args = parseArgs(process.argv.slice(2), ["base", "commit", "out", "pr", "range", "repo", "staged", "help"]);
const cwd = resolveRepo(args.repo);
pathsFromRepo(args, ["out"], cwd);
const g = (a, o = {}) => git(a, { cwd, ...o });

function defaultBranch() {
  const sym = g(["symbolic-ref", "--quiet", "--short", "refs/remotes/origin/HEAD"], { allowFail: true }).trim();
  if (sym) return sym;
  for (const b of ["origin/main", "origin/master", "main", "master"]) {
    if (g(["rev-parse", "--verify", "--quiet", `${b}^{commit}`], { allowFail: true }).trim()) return b;
  }
  return null;
}

function verifyCommit(ref) {
  const out = g(["rev-parse", "--verify", "--quiet", "--end-of-options", `${ref}^{commit}`], { allowFail: true }).trim();
  if (!out) {
    if (g(["rev-parse", "--git-dir"], { allowFail: true }).trim() === "") die(`${cwd} is not a git repository. Run from the repository root or pass --repo DIR.`);
    if (ref === "HEAD") die("this repository has no commits yet. Commit once, or review files with a full scan instead.");
    die(`cannot resolve commit '${ref}'. Check the name with: git rev-parse ${ref}. For a remote branch, run git fetch first.`);
  }
  return out;
}

function parseNumstat(text) {
  const files = [];
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    const [add, del, ...rest] = line.split("\t");
    const p = rest.join("\t");
    files.push({ path: p, additions: add === "-" ? null : Number(add), deletions: del === "-" ? null : Number(del), binary: add === "-" });
  }
  return files;
}

function parseNameStatus(text) {
  const m = new Map();
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    const parts = line.split("\t");
    const st = parts[0][0];
    const p = parts[parts.length - 1];
    m.set(p, { A: "added", M: "modified", D: "deleted", R: "renamed", C: "copied", T: "type-changed" }[st] || st);
  }
  return m;
}

let mode, base, head, patch, numstat, nameStatus, untracked = [], meta = {};
const common = ["--no-ext-diff", "--no-textconv", "--find-renames"];

if (args.pr) {
  mode = "pr";
  const ghv = run("gh", ["--version"]);
  if (ghv.status !== 0) die("--pr needs the GitHub CLI (gh) installed and signed in");
  const view = run("gh", ["pr", "view", String(args.pr), "--json", "number,title,body,baseRefName,headRefName,headRefOid,baseRefOid,url,isDraft,state,author"], { cwd });
  if (view.status !== 0) die(`gh pr view failed: ${view.stderr.trim()}`);
  meta = JSON.parse(view.stdout);
  const d = run("gh", ["pr", "diff", String(args.pr), "--patch"], { cwd });
  if (d.status !== 0) die(`gh pr diff failed: ${d.stderr.trim()}`);
  patch = d.stdout;
  base = meta.baseRefOid; head = meta.headRefOid;
  // Numstat from the patch itself (the PR head may not be fetched locally).
  const files = new Map();
  let cur = null;
  for (const line of patch.split("\n")) {
    const m = line.match(/^diff --git a\/(.+?) b\/(.+)$/);
    if (m) { cur = { path: m[2], additions: 0, deletions: 0, binary: false }; files.set(cur.path, cur); continue; }
    if (!cur) continue;
    if (line.startsWith("Binary files")) cur.binary = true;
    else if (line.startsWith("+") && !line.startsWith("+++")) cur.additions++;
    else if (line.startsWith("-") && !line.startsWith("---")) cur.deletions++;
    else if (line.startsWith("new file mode")) cur.status = "added";
    else if (line.startsWith("deleted file mode")) cur.status = "deleted";
  }
  numstat = [...files.values()];
  nameStatus = new Map(numstat.map((f) => [f.path, f.status || "modified"]));
} else if (args.commit) {
  mode = "commit";
  head = verifyCommit(args.commit);
  const parent = g(["rev-parse", "--verify", "--quiet", `${head}^`], { allowFail: true }).trim();
  base = parent || null;
  const range = base ? [base, head] : ["--root", head];
  patch = base ? g(["diff", ...common, base, head, "--"]) : g(["show", "--format=", "--root", ...common, head, "--"]);
  numstat = parseNumstat(base ? g(["diff", "--numstat", ...common, base, head, "--"]) : g(["show", "--format=", "--numstat", "--root", head, "--"]));
  nameStatus = parseNameStatus(base ? g(["diff", "--name-status", ...common, base, head, "--"]) : g(["show", "--format=", "--name-status", "--root", head, "--"]));
  meta = { subject: g(["log", "-1", "--format=%s", head]).trim(), range };
} else if (args.range) {
  mode = "range";
  const [a, b] = String(args.range).split("..");
  if (!a || !b) die("--range must look like <base>..<head>");
  base = verifyCommit(a); head = verifyCommit(b);
  patch = g(["diff", ...common, base, head, "--"]);
  numstat = parseNumstat(g(["diff", "--numstat", ...common, base, head, "--"]));
  nameStatus = parseNameStatus(g(["diff", "--name-status", ...common, base, head, "--"]));
  meta = { commits: g(["log", "--format=%H %s", `${base}..${head}`]).trim().split("\n").filter(Boolean) };
} else if (args.staged) {
  mode = "staged";
  base = verifyCommit("HEAD"); head = "INDEX";
  patch = g(["diff", "--cached", ...common, "--"]);
  numstat = parseNumstat(g(["diff", "--cached", "--numstat", ...common, "--"]));
  nameStatus = parseNameStatus(g(["diff", "--cached", "--name-status", ...common, "--"]));
} else {
  mode = "branch";
  const baseRef = args.base || defaultBranch();
  const headSha = verifyCommit("HEAD");
  if (baseRef) {
    const mb = g(["merge-base", baseRef, "HEAD"], { allowFail: true }).trim();
    base = mb || verifyCommit(baseRef);
  } else {
    base = headSha; // No default branch: review uncommitted work only.
  }
  head = "WORKTREE";
  patch = g(["diff", ...common, base, "--"]);
  numstat = parseNumstat(g(["diff", "--numstat", ...common, base, "--"]));
  nameStatus = parseNameStatus(g(["diff", "--name-status", ...common, base, "--"]));
  untracked = g(["ls-files", "--others", "--exclude-standard", "-z"]).split("\0").filter((f) => f && !AGENT_DIR_RE.test(f));
  // Append untracked files to the patch as new files so reviewers see them.
  for (const f of untracked) {
    const r = run("git", ["diff", "--no-index", "--no-ext-diff", "--no-textconv", "--", "/dev/null", f], { cwd });
    if (r.stdout) patch += (patch.endsWith("\n") || !patch ? "" : "\n") + r.stdout;
    numstat.push({ path: f, additions: r.stdout.split("\n").filter((l) => l.startsWith("+") && !l.startsWith("+++")).length, deletions: 0, binary: /Binary files/.test(r.stdout) });
    nameStatus.set(f, "untracked");
  }
  meta = { baseRef: baseRef || "(none: uncommitted only)", headCommit: headSha };
}

const files = numstat.map((f) => ({
  ...f,
  status: nameStatus.get(f.path) || f.status || "modified",
  test: isTestPath(f.path),
}));
const id = `${new Date().toISOString().replace(/[:.]/g, "-")}-${sha(String(base) + String(head) + patch.length, 6)}`;
const outDir = path.resolve(cwd, args.out || path.join(".cnp", "runs", id));
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, "diff.patch"), patch);

const packet = {
  schema: "cnp.packet/1",
  id, mode, base, head, meta,
  repo: cwd,
  created: new Date().toISOString(),
  stats: {
    files: files.length,
    additions: files.reduce((s, f) => s + (f.additions || 0), 0),
    deletions: files.reduce((s, f) => s + (f.deletions || 0), 0),
    testFiles: files.filter((f) => f.test).length,
    patchBytes: Buffer.byteLength(patch),
  },
  files,
  untracked,
  patchFile: path.join(outDir, "diff.patch"),
};
writeJson(path.join(outDir, "packet.json"), packet);
process.stdout.write(`${files.length} changed files (${packet.stats.additions}+ ${packet.stats.deletions}-), ${untracked.length} untracked, packet at ${path.relative(cwd, outDir) || "."}\n`);
