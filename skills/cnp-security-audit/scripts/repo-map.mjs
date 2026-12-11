#!/usr/bin/env node
// Map a repository for full mode: list source files, score risk, split into review units,
// and start a coverage ledger.
//   --out <dir>        output folder (default .cnp/scans/<date>)
//   --path <dir>       limit to a subfolder
//   --unit-size <n>    files per unit (default 12)
//   --since <ref|last> only files changed since a ref (or since the last scan's commit)
// Writes map.json (all files with risk), units.json, ledger.json.
import fs from "node:fs";
import path from "node:path";
import { parseArgs, help, git, writeJson, readJson, isTestPath, die, resolveRepo, pathsFromRepo } from "./lib.mjs";

help(`
Usage: node scripts/repo-map.mjs [--path DIR] [--since last|REF] [--unit-size N] [--repo DIR] [--out DIR]

Lists source files, scores risk from path names and size, splits the repository into
review units (highest risk first) and starts a coverage ledger.

  --path DIR       Only this folder
  --since last     Only files changed since the previous scan under .cnp/scans
  --since REF      Only files changed since a git ref
  --unit-size N    Files per unit (default 12: one reviewer reads a unit in full)
  --repo DIR       Repository root (default: current directory)
  --out DIR        Output folder (default: .cnp/scans/<timestamp>)

Writes map.json, units.json, ledger.json.
Exit codes: 0 done, 2 bad arguments.
`);

const args = parseArgs(process.argv.slice(2), ["out", "path", "repo", "since", "unit-size", "help"]);
const cwd = resolveRepo(args.repo);
pathsFromRepo(args, ["out"], cwd);
const unitSize = Number(args["unit-size"] || 12);
const scope = args.path ? String(args.path).replace(/\/+$/, "") : "";

const SOURCE = /\.(c|cc|cpp|cxx|h|hh|hpp|hxx|m|mm|rs|go|java|kt|kts|scala|cs|fs|swift|dart|py|pyi|rb|php|js|jsx|mjs|cjs|ts|tsx|mts|cts|vue|svelte|astro|ex|exs|erl|clj|lua|pl|pm|r|jl|zig|nim|sol|vy|move|cairo|sh|bash|zsh|ps1|sql|graphql|gql|proto|tf|hcl|yaml|yml|toml|json|xml|html|htm|ejs|hbs|jinja|j2|twig|erb|liquid)$/i;
const ALWAYS = /(^|\/)(Dockerfile[^/]*|Makefile|Jenkinsfile|Procfile|\.env\.example|nginx\.conf|\.htaccess|web\.config)$/;
// Agent folders hold installed skills and agent config, not the project's code. A scan
// that maps them would review this tool's own scripts as part of the target.
const SKIP = /(^|\/)(node_modules|vendor|third_party|dist|build|out|target|\.next|\.nuxt|coverage|\.venv|venv|__pycache__|\.git|\.cnp|\.agents?|\.claude|\.codex|\.cursor|\.gemini|\.kiro|\.opencode|\.windsurf|\.roo|\.qwen|\.junie|\.goose|\.kilo|\.factory|bower_components|Pods|\.gradle|\.idea|\.vscode)(\/|$)|\.min\.(js|css)$|\.map$|(^|\/)(package-lock\.json|yarn\.lock|pnpm-lock\.yaml|poetry\.lock|Cargo\.lock|go\.sum|composer\.lock|Gemfile\.lock|uv\.lock)$/;
const MANIFEST = /(^|\/)(package\.json|requirements[^/]*\.txt|pyproject\.toml|Pipfile|go\.mod|Cargo\.toml|pom\.xml|build\.gradle(\.kts)?|Gemfile|composer\.json|.*\.csproj|package-lock\.json|yarn\.lock|pnpm-lock\.yaml|poetry\.lock|Cargo\.lock|go\.sum|uv\.lock)$/;

const RISK_WORDS = [
  [/auth|login|logout|session|token|jwt|oauth|saml|sso|password|credential|permission|rbac|acl|policy|role/i, 5],
  [/crypto|cipher|encrypt|decrypt|sign|verify|hash|hmac|secret|key(s|store)?\b/i, 4],
  [/payment|billing|invoice|charge|checkout|wallet|refund|ledger|transfer/i, 5],
  [/admin|internal|tenant|org(anization)?s?\b|account|user/i, 3],
  [/api|route|router|handler|controller|endpoint|view|resolver|middleware|webhook|graphql|rpc|grpc/i, 3],
  [/upload|download|file|path|archive|zip|import|export|parse|parser|serial|deserial|pickle|yaml|xml/i, 3],
  [/sql|query|db|database|repo(sitory)?|model|migration|schema|orm/i, 2],
  [/exec|shell|spawn|process|command|subprocess|eval|template|render/i, 4],
  [/config|settings|env|secret/i, 2],
  [/\.github\/workflows\/|Dockerfile|\.tf$|k8s|helm|deploy/i, 3],
  [/llm|prompt|agent|mcp|tool/i, 3],
];

function listFiles() {
  const tracked = git(["ls-files", "-z"], { cwd }).split("\0").filter(Boolean);
  const untracked = git(["ls-files", "--others", "--exclude-standard", "-z"], { cwd }).split("\0").filter(Boolean);
  return [...new Set([...tracked, ...untracked])];
}

let files = listFiles();
if (scope) files = files.filter((f) => f === scope || f.startsWith(scope + "/"));

let since = null;
if (args.since) {
  let ref = String(args.since);
  if (ref === "last") {
    const scansDir = path.join(cwd, ".cnp", "scans");
    const prev = fs.existsSync(scansDir) ? fs.readdirSync(scansDir).filter((d) => fs.existsSync(path.join(scansDir, d, "map.json"))).sort() : [];
    if (!prev.length) die("--since last: no earlier scan found under .cnp/scans");
    ref = readJson(path.join(scansDir, prev[prev.length - 1], "map.json")).commit;
  }
  const changed = new Set(git(["diff", "--name-only", ref, "--"], { cwd }).split("\n").filter(Boolean));
  for (const f of git(["ls-files", "--others", "--exclude-standard"], { cwd }).split("\n").filter(Boolean)) changed.add(f);
  since = ref;
  files = files.filter((f) => changed.has(f));
}

const manifests = files.filter((f) => MANIFEST.test(f));
const entries = [];
for (const f of files) {
  if (SKIP.test(f)) continue;
  if (!SOURCE.test(f) && !ALWAYS.test(f)) continue;
  let size = 0, lines = 0;
  try {
    const st = fs.statSync(path.join(cwd, f));
    if (!st.isFile() || st.size > 2_000_000) continue;
    size = st.size;
    lines = fs.readFileSync(path.join(cwd, f), "utf8").split("\n").length;
  } catch { continue; }
  const test = isTestPath(f);
  let risk = 0;
  const reasons = [];
  for (const [re, w] of RISK_WORDS) if (re.test(f)) { risk += w; reasons.push(re.source.split("|")[0].replace(/[^a-z]/gi, "")); }
  if (test) risk = Math.max(0, risk - 4);
  risk += Math.min(3, Math.floor(lines / 400));
  entries.push({ path: f, lines, bytes: size, test, risk, reasons });
}

// Units: group by directory, keep risk order inside, cap by file count and ~4000 lines.
const byDir = new Map();
for (const e of entries) {
  const d = path.posix.dirname(e.path);
  if (!byDir.has(d)) byDir.set(d, []);
  byDir.get(d).push(e);
}
const units = [];
for (const [dir, list] of byDir) {
  list.sort((a, b) => b.risk - a.risk || a.path.localeCompare(b.path));
  let cur = [];
  let curLines = 0;
  const flush = () => {
    if (!cur.length) return;
    units.push({
      id: `U${String(units.length + 1).padStart(3, "0")}`,
      dir,
      files: cur.map((e) => e.path),
      lines: curLines,
      risk: Math.max(...cur.map((e) => e.risk)),
      tests: cur.filter((e) => e.test).map((e) => e.path),
    });
    cur = []; curLines = 0;
  };
  for (const e of list) {
    if (cur.length >= unitSize || (curLines + e.lines > 4000 && cur.length)) flush();
    cur.push(e); curLines += e.lines;
  }
  flush();
}
units.sort((a, b) => b.risk - a.risk || a.id.localeCompare(b.id));
units.forEach((u, i) => { u.order = i + 1; });

const commit = git(["rev-parse", "HEAD"], { cwd, allowFail: true }).trim() || null;
const outDir = path.resolve(cwd, args.out || path.join(".cnp", "scans", new Date().toISOString().replace(/[:.]/g, "-")));
const totals = { files: entries.length, lines: entries.reduce((s, e) => s + e.lines, 0), units: units.length, testFiles: entries.filter((e) => e.test).length };
writeJson(path.join(outDir, "map.json"), { schema: "cnp.map/1", repo: cwd, commit, scope: scope || ".", since, created: new Date().toISOString(), totals, manifests, files: entries });
writeJson(path.join(outDir, "units.json"), { schema: "cnp.units/1", unitSize, units });
writeJson(path.join(outDir, "ledger.json"), {
  schema: "cnp.ledger/1",
  units: Object.fromEntries(units.map((u) => [u.id, Object.fromEntries(["review", "security", "bugs", "tests", "simplify"].map((d) => [d, { status: "pending" }]))])),
});
process.stdout.write(`${totals.files} files, ${totals.lines} lines, ${totals.units} units${since ? ` (changed since ${since.slice(0, 10)})` : ""}; map at ${path.relative(cwd, outDir)}\n`);
