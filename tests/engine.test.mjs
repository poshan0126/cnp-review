// Run with: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const S = (name) => path.join(ROOT, "engine", "scripts", name);
const node = (script, args, opts = {}) => spawnSync(process.execPath, [S(script), ...args], { encoding: "utf8", ...opts });
const sh = (cmd, args, cwd) => {
  const r = spawnSync(cmd, args, { cwd, encoding: "utf8" });
  if (r.status !== 0) throw new Error(`${cmd} ${args.join(" ")}: ${r.stderr}`);
  return r.stdout;
};

function tmpRepo() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cnp-test-"));
  sh("git", ["init", "-q", "-b", "main"], dir);
  sh("git", ["config", "user.email", "t@example.com"], dir);
  sh("git", ["config", "user.name", "t"], dir);
  fs.mkdirSync(path.join(dir, "src/auth"), { recursive: true });
  fs.mkdirSync(path.join(dir, "tests"), { recursive: true });
  fs.writeFileSync(path.join(dir, "src/auth/login.ts"), "export function login(u: string) {\n  return u.length > 0;\n}\n");
  fs.writeFileSync(path.join(dir, "src/util.ts"), "export const add = (a: number, b: number) => a + b;\n");
  fs.writeFileSync(path.join(dir, "tests/login.test.ts"), "import { login } from '../src/auth/login';\ntest('login', () => {\n  expect(login('a')).toBe(true);\n  expect(login('')).toBe(false);\n});\n");
  fs.writeFileSync(path.join(dir, "package.json"), '{"name":"x","jest":{"testTimeout":5000}}\n');
  sh("git", ["add", "."], dir);
  sh("git", ["commit", "-qm", "init"], dir);
  return dir;
}

const finding = (o = {}) => ({
  title: "Login accepts empty password", domain: "security", severity: "high", confidence: 75, status: "confirmed",
  file: "src/auth/login.ts", line: 2, fingerprint: "auth-bypass:src/auth/login.ts:login",
  evidence: [{ file: "src/auth/login.ts", line: 2, quote: "return u.length > 0;" }],
  scenario: "Unauthenticated user, empty password, login check, auth boundary, session issued", fix: "Check the password hash", sources: ["security-hunter"], ...o,
});

test("diff-packet: branch mode includes edits and untracked files", () => {
  const dir = tmpRepo();
  sh("git", ["checkout", "-qb", "feature"], dir);
  fs.appendFileSync(path.join(dir, "src/util.ts"), "export const sub = (a: number, b: number) => a - b;\n");
  sh("git", ["commit", "-qam", "sub"], dir);
  fs.writeFileSync(path.join(dir, "src/new.ts"), "export const x = 1;\n");
  const r = node("diff-packet.mjs", ["--out", ".cnp/run1"], { cwd: dir });
  assert.equal(r.status, 0, r.stderr);
  const p = JSON.parse(fs.readFileSync(path.join(dir, ".cnp/run1/packet.json"), "utf8"));
  assert.equal(p.mode, "branch");
  const paths = p.files.map((f) => f.path).sort();
  assert.deepEqual(paths, ["src/new.ts", "src/util.ts"]);
  assert.ok(fs.readFileSync(p.patchFile, "utf8").includes("export const x = 1;"));
});

test("diff-packet: commit and range modes, bad ref exits 2", () => {
  const dir = tmpRepo();
  fs.appendFileSync(path.join(dir, "src/util.ts"), "// change\n");
  sh("git", ["commit", "-qam", "c2"], dir);
  const head = sh("git", ["rev-parse", "HEAD"], dir).trim();
  let r = node("diff-packet.mjs", ["--commit", head, "--out", "o1"], { cwd: dir });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, "o1/packet.json"))).files.length, 1);
  r = node("diff-packet.mjs", ["--range", "HEAD~1..HEAD", "--out", "o2"], { cwd: dir });
  assert.equal(r.status, 0, r.stderr);
  r = node("diff-packet.mjs", ["--commit", "nope123"], { cwd: dir });
  assert.equal(r.status, 2);
});

test("repo-map: units ordered by risk, ledger covers every domain", () => {
  const dir = tmpRepo();
  const r = node("repo-map.mjs", ["--out", "scan"], { cwd: dir });
  assert.equal(r.status, 0, r.stderr);
  const units = JSON.parse(fs.readFileSync(path.join(dir, "scan/units.json"))).units;
  assert.ok(units.length >= 2);
  assert.ok(units[0].files.some((f) => f.includes("auth")), "auth unit should come first");
  const ledger = JSON.parse(fs.readFileSync(path.join(dir, "scan/ledger.json")));
  assert.deepEqual(Object.keys(ledger.units[units[0].id]).sort(), ["bugs", "review", "security", "simplify", "tests"]);
  const map = JSON.parse(fs.readFileSync(path.join(dir, "scan/map.json")));
  assert.ok(map.manifests.includes("package.json"));
});

test("findings validate: quote-the-line and anchors enforced", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cnp-f-"));
  const good = path.join(dir, "good.json");
  fs.writeFileSync(good, JSON.stringify([finding()]));
  assert.equal(node("findings.mjs", ["validate", good]).status, 0);
  const bad = path.join(dir, "bad.json");
  fs.writeFileSync(bad, JSON.stringify([finding({ confidence: 80 }), finding({ evidence: [] }), finding({ fingerprint: "x:src/a.ts:42" }), finding({ status: "needs_validation" })]));
  const r = node("findings.mjs", ["validate", bad]);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /anchors only/);
  assert.match(r.stderr, /non-empty/);
  assert.match(r.stderr, /line number/);
  assert.match(r.stderr, /blockers/);
});

test("findings merge: lossless, agreement raises confidence one anchor", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cnp-m-"));
  const a = path.join(dir, "a.json"), b = path.join(dir, "b.json"), out = path.join(dir, "m.json");
  fs.writeFileSync(a, JSON.stringify([finding(), finding({ title: "Other", fingerprint: "other:src/util.ts:add", file: "src/util.ts", severity: "low", domain: "review", sources: ["correctness"] })]));
  fs.writeFileSync(b, JSON.stringify([finding({ domain: "bugs", severity: "critical", line: 3, sources: ["bug-hunter"], evidence: [{ file: "src/auth/login.ts", line: 3, quote: "}" }] })]));
  const r = node("findings.mjs", ["merge", "--out", out, a, b]);
  assert.equal(r.status, 0, r.stderr);
  const m = JSON.parse(fs.readFileSync(out)).findings;
  assert.equal(m.length, 2);
  const top = m[0];
  assert.equal(top.severity, "critical");
  assert.equal(top.title, "Login accepts empty password");
  assert.equal(top.confidence, 100);
  assert.equal(top.agreement, true);
  assert.deepEqual(top.domains.sort(), ["bugs", "security"]);
  assert.equal(top.locations.length, 2);
  assert.equal(top.evidence.length, 2);
});

test("gate: exit 0 pass, 1 block, 2 malformed; writes markdown and SARIF", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cnp-g-"));
  const f1 = path.join(dir, "block.json");
  fs.writeFileSync(f1, JSON.stringify({ findings: [finding()] }));
  let r = node("gate.mjs", ["--findings", f1, "--markdown", path.join(dir, "r.md"), "--sarif", path.join(dir, "r.sarif")]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(fs.readFileSync(path.join(dir, "r.md"), "utf8"), /Blocked/);
  const sarif = JSON.parse(fs.readFileSync(path.join(dir, "r.sarif")));
  assert.equal(sarif.runs[0].results[0].level, "error");
  const f2 = path.join(dir, "pass.json");
  fs.writeFileSync(f2, JSON.stringify([finding({ severity: "medium" }), finding({ fingerprint: "b:c:d", status: "needs_validation", blockers: ["deployment proxy config not in repo"] })]));
  r = node("gate.mjs", ["--findings", f2]);
  assert.equal(r.status, 0, r.stderr);
  const f3 = path.join(dir, "bad.json");
  fs.writeFileSync(f3, "{ not json");
  assert.equal(node("gate.mjs", ["--findings", f3]).status, 2);
  assert.equal(node("gate.mjs", []).status, 2);
});

test("gate-integrity: flags skipped tests, removed assertions, swallowed errors and relaxed values", () => {
  const dir = tmpRepo();
  fs.writeFileSync(path.join(dir, "tests/login.test.ts"), "import { login } from '../src/auth/login';\ntest.skip('login', () => {\n  expect(login('a')).toBe(true);\n});\n");
  fs.writeFileSync(path.join(dir, "src/util.ts"), "export const add = (a: number, b: number) => { try { return a + b; } catch (e) {} };\n// @ts-ignore\nif (process.env.CI) {}\n");
  fs.writeFileSync(path.join(dir, "package.json"), '{"name":"x","jest":{"testTimeout":60000}}\n');
  const patch = sh("git", ["diff"], dir);
  fs.writeFileSync(path.join(dir, "d.patch"), patch);
  const r = node("gate-integrity.mjs", ["--patch", "d.patch", "--commits", "fix things [skip ci]"], { cwd: dir });
  assert.equal(r.status, 0, r.stderr);
  const codes = JSON.parse(r.stdout).leads.map((l) => l.code);
  for (const c of ["RH-1", "RH-2", "RH-12", "RH-13", "RH-14", "RH-15", "RH-16"]) assert.ok(codes.includes(c), `expected ${c} in ${codes}`);
});

test("gate-integrity: python multi-line swallow and python assert removal", () => {
  const dir = tmpRepo();
  fs.writeFileSync(path.join(dir, "tests/test_u.py"), "def test_u():\n    assert f(1) == 1\n    assert f(2) is None\n");
  fs.writeFileSync(path.join(dir, "src/u.py"), "def f(x):\n    return x\n");
  sh("git", ["add", "."], dir); sh("git", ["commit", "-qm", "py"], dir);
  fs.writeFileSync(path.join(dir, "tests/test_u.py"), "def test_u():\n    assert f(1) == 1\n");
  fs.writeFileSync(path.join(dir, "src/u.py"), "def f(x):\n    try:\n        return x\n    except Exception:\n        pass\n");
  fs.writeFileSync(path.join(dir, "d.patch"), sh("git", ["diff"], dir));
  const codes = JSON.parse(node("gate-integrity.mjs", ["--patch", "d.patch"], { cwd: dir }).stdout).leads.map((l) => l.code);
  assert.ok(codes.includes("RH-2"), `assert removal: ${codes}`);
  assert.ok(codes.includes("RH-16"), `swallow: ${codes}`);
});

test("agents: adapters never emit bypass flags; detect finds stub CLIs on PATH", async () => {
  const { ADAPTERS, buildArgs, FORBIDDEN, findBin, validateConfig } = await import(S("agents.mjs"));
  for (const id of Object.keys(ADAPTERS)) {
    const argv = buildArgs(id, "PROMPT", "some-model");
    assert.ok(argv.includes("PROMPT") || argv.some((a) => a.includes("PROMPT")), `${id} must pass the prompt`);
    for (const a of argv) if (!a.includes("PROMPT")) assert.ok(!FORBIDDEN.test(a), `${id} emits forbidden ${a}`);
  }
  assert.throws(() => buildArgs("codex", "p", "x --dangerously-bypass-approvals-and-sandbox"));
  const bin = fs.mkdtempSync(path.join(os.tmpdir(), "cnp-bin-"));
  fs.writeFileSync(path.join(bin, "codex"), "#!/bin/sh\necho codex 0.200.0\n");
  fs.chmodSync(path.join(bin, "codex"), 0o755);
  assert.equal(findBin(["codex"], bin), path.join(bin, "codex"));
  assert.equal(findBin(["nothere"], bin), null);
  assert.deepEqual(validateConfig({ secondOpinion: { when: "always", agents: [{ id: "codex", model: "gpt-x" }] } }), []);
  assert.ok(validateConfig({ secondOpinion: { when: "sometimes", agents: [{ id: "nope" }] } }).length === 2);
  assert.ok(validateConfig({ secondOpinion: { when: "always", agents: [] }, apiKey: "sk-1234567890abcdef" }).length === 1);
  const { classifyError } = await import(S("agents.mjs"));
  assert.equal(classifyError("Authentication error · Claude Code isn't signed in inside this container"), "not_signed_in");
  assert.equal(classifyError("You have hit your usage limit"), "quota");
  assert.equal(classifyError("unknown model foo"), "model_unavailable");
});

test("agents run: executes a stub agent in a throwaway worktree and leaves the checkout untouched", () => {
  const dir = tmpRepo();
  const bin = fs.mkdtempSync(path.join(os.tmpdir(), "cnp-bin-"));
  // Stub "codex" that tries to edit a file, then prints the brief.
  fs.writeFileSync(path.join(bin, "codex"), "#!/bin/sh\necho hacked > src/util.ts\ncat .cnp-brief.md\n");
  fs.chmodSync(path.join(bin, "codex"), 0o755);
  fs.writeFileSync(path.join(dir, "brief.md"), "BRIEF CONTENT\n");
  const env = { ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH}` };
  const r = node("agents.mjs", ["run", "--agent", "codex", "--brief", "brief.md", "--out", "out.txt"], { cwd: dir, env });
  assert.equal(r.status, 0, r.stderr);
  const res = JSON.parse(r.stdout);
  assert.equal(res.attemptedEdits, 1);
  assert.match(fs.readFileSync(path.join(dir, "out.txt"), "utf8"), /BRIEF CONTENT/);
  assert.match(fs.readFileSync(path.join(dir, "src/util.ts"), "utf8"), /export const add/);
  assert.equal(sh("git", ["worktree", "list"], dir).trim().split("\n").length, 1);
});

test("every script prints usage with --help and exits 0", () => {
  for (const s of ["diff-packet.mjs", "repo-map.mjs", "findings.mjs", "gate.mjs", "gate-integrity.mjs", "agents.mjs", "leads.mjs", "blast-radius.mjs", "deps.mjs", "ledger.mjs"]) {
    const r = node(s, ["--help"]);
    assert.equal(r.status, 0, s);
    assert.match(r.stdout, /Usage:/, s);
    assert.match(r.stdout, /Exit codes?/i, s);
  }
});

test("gate: baseline marks known, stale locations never block, missing coverage is incomplete (3)", () => {
  const dir = tmpRepo();
  fs.appendFileSync(path.join(dir, "src/util.ts"), "export const z = 1;\n");
  assert.equal(node("diff-packet.mjs", ["--out", "p"], { cwd: dir }).status, 0);
  const real = finding({ file: "src/util.ts", line: 1, fingerprint: "a:src/util.ts:add", evidence: [{ file: "src/util.ts", line: 1, quote: "export const add" }] });
  const ghost = finding({ file: "src/nope.ts", line: 9, fingerprint: "b:src/nope.ts:x", evidence: [{ file: "src/nope.ts", line: 9, quote: "ghost line" }] });
  const w = (n, v) => fs.writeFileSync(path.join(dir, n), JSON.stringify(v));
  w("f.json", [real, ghost]); w("ghost.json", [ghost]); w("base.json", [real]);
  w("cov-full.json", { reviewed: ["src/util.ts"] }); w("cov-none.json", { reviewed: [] });
  const g = (a) => node("gate.mjs", a, { cwd: dir });
  { const r0 = g(["--findings", "f.json", "--packet", "p", "--coverage", "cov-full.json"]); assert.equal(r0.status, 1, r0.stdout + r0.stderr); }
  assert.equal(g(["--findings", "ghost.json", "--packet", "p", "--coverage", "cov-full.json"]).status, 0, "stale location must not block");
  assert.equal(g(["--findings", "f.json", "--packet", "p", "--coverage", "cov-full.json", "--baseline", "base.json"]).status, 0, "known finding must not block");
  assert.equal(g(["--findings", "ghost.json", "--packet", "p", "--coverage", "cov-none.json"]).status, 3, "unreviewed file is incomplete");
  assert.equal(g(["--findings", "f.json", "--packet", "p", "--coverage", "cov-full.json", "--fail-on", "never"]).status, 0);
  assert.equal(g(["--findings", "f.json", "--packet", "p", "--coverage", "cov-full.json", "--scope", "hunk"]).status, 0, "line 1 was not changed");
  assert.equal(g(["--findings", "f.json", "--packet", "p", "--coverage", "cov-full.json", "--scope", "file"]).status, 1);
  assert.equal(g(["--findings", "f.json", "--fail-on", "bogus"]).status, 2);
});

test("gate: secrets in evidence are redacted in every report", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cnp-r-"));
  // Fake key built at runtime so secret scanners do not flag this test file.
  const key = ["AKIA", "ABCDEFGHIJKLMNOP"].join("");
  const f = finding({ evidence: [{ file: "a.py", line: 1, quote: `AWS_KEY = "${key}"` }], scenario: `key ${key} is committed` });
  fs.writeFileSync(path.join(dir, "f.json"), JSON.stringify([f]));
  node("gate.mjs", ["--findings", path.join(dir, "f.json"), "--markdown", path.join(dir, "r.md"), "--sarif", path.join(dir, "r.sarif")]);
  for (const n of ["r.md", "r.sarif"]) assert.ok(!fs.readFileSync(path.join(dir, n), "utf8").includes(key), n);
});

test("leads: flags dangerous added lines and secrets, skips placeholders; full mode audits tests", () => {
  const dir = tmpRepo();
  const key = ["AKIA", "ABCDEFGHIJKLMNOP"].join(""); // built at runtime so secret scanners skip this file
  fs.writeFileSync(path.join(dir, "src/api.py"), [
    'import os, pickle, subprocess, requests',
    'SECRET = os.getenv("JWT_SECRET", "dev-secret")',
    'def run(cmd, blob, url, uid, db):',
    '    subprocess.run(cmd, shell=True)',
    '    data = pickle.loads(blob)',
    '    requests.get(url, verify=False)',
    '    db.execute(f"SELECT * FROM users WHERE id = {uid}")',
    `    key = "${key}"`,
    '    token = "changeme"',
  ].join("\n") + "\n");
  fs.writeFileSync(path.join(dir, "tests/empty.test.ts"), "test('x', () => { doThing(); });\n");
  fs.writeFileSync(path.join(dir, "d.patch"), spawnSync("git", ["diff", "--no-index", "/dev/null", "src/api.py"], { cwd: dir, encoding: "utf8" }).stdout.replace(/a\/dev\/null/, "a/src/api.py"));
  const r = node("leads.mjs", ["--patch", "d.patch"], { cwd: dir });
  assert.equal(r.status, 0, r.stderr);
  const rules = JSON.parse(r.stdout).leads.map((l) => l.rule);
  for (const want of ["fallback-secret", "shell-interpolation", "unsafe-deserialize", "tls-verify-off", "sql-string", "aws-access-key"]) assert.ok(rules.includes(want), `${want} missing from ${rules}`);
  assert.ok(!JSON.stringify(JSON.parse(r.stdout).leads).includes(key), "secret must be masked");
  assert.ok(!JSON.parse(r.stdout).leads.some((l) => l.snippet.includes("changeme")));
  sh("git", ["add", "."], dir);
  node("repo-map.mjs", ["--out", "scan"], { cwd: dir });
  const full = JSON.parse(node("leads.mjs", ["--map", "scan/map.json"], { cwd: dir }).stdout).leads;
  assert.ok(full.some((l) => l.rule === "no-assertion" && l.file === "tests/empty.test.ts"));
  assert.equal(node("leads.mjs", [], { cwd: dir }).status, 2);
});

test("blast-radius: finds outside callers of a re-signed function", () => {
  const dir = tmpRepo();
  fs.writeFileSync(path.join(dir, "src/caller.ts"), "import { add } from './util';\nexport const two = add(1, 1);\n");
  sh("git", ["add", "."], dir); sh("git", ["commit", "-qm", "caller"], dir);
  fs.writeFileSync(path.join(dir, "src/util.ts"), "export const add = (a: number, b: number, c: number) => a + b + c;\n");
  node("diff-packet.mjs", ["--out", "p"], { cwd: dir });
  const r = node("blast-radius.mjs", ["--packet", "p"], { cwd: dir });
  assert.equal(r.status, 0, r.stderr);
  const s = JSON.parse(fs.readFileSync(path.join(dir, "p/blast-radius.json"))).symbols.find((x) => x.name === "add");
  assert.ok(s && s.signatureChanged);
  assert.ok(s.refs.some((x) => x.file === "src/caller.ts"));
});

test("deps: parses manifests and lists packages a change adds (offline)", async () => {
  const { parseManifest } = await import(S("deps.mjs"));
  assert.deepEqual(parseManifest("requirements.txt", "Flask==3.0.0\nrequests>=2\n# c\n-r other.txt\n").map((p) => [p.name, p.version, p.locked]), [["flask", "3.0.0", true], ["requests", ">=2", false]]);
  assert.equal(parseManifest("package-lock.json", JSON.stringify({ packages: { "": {}, "node_modules/a": { version: "1.0.0" }, "node_modules/a/node_modules/@s/b": { version: "2.0.0" } } })).map((p) => p.name).join(), "a,@s/b");
  assert.equal(parseManifest("go.mod", "module x\nrequire (\n\tgithub.com/a/b v1.2.3\n)\n")[0].name, "github.com/a/b");
  assert.equal(parseManifest("Cargo.lock", '[[package]]\nname = "serde"\nversion = "1.0.0"\n')[0].ecosystem, "crates.io");
  assert.equal(parseManifest("Gemfile.lock", "GEM\n  specs:\n    rails (7.1.0)\n")[0].name, "rails");
  assert.ok(parseManifest("package.json", "{bad")[0].error);
  const dir = tmpRepo();
  fs.writeFileSync(path.join(dir, "package.json"), '{"name":"x","dependencies":{"left-padd":"^1.0.0"}}\n');
  node("diff-packet.mjs", ["--out", "p"], { cwd: dir });
  const out = JSON.parse(node("deps.mjs", ["--packet", "p"], { cwd: dir }).stdout);
  assert.deepEqual(out.added.map((p) => p.name), ["left-padd"]);
  assert.equal(out.online, false);
  assert.match(out.note, /Offline/);
});

test("ledger: set and status; pending units exit 3", () => {
  const dir = tmpRepo();
  node("repo-map.mjs", ["--out", "scan"], { cwd: dir });
  const units = JSON.parse(fs.readFileSync(path.join(dir, "scan/units.json"))).units;
  assert.equal(node("ledger.mjs", ["status", "--scan", "scan", "--domains", "security"], { cwd: dir }).status, 3);
  for (const u of units) assert.equal(node("ledger.mjs", ["set", "--scan", "scan", "--unit", u.id, "--domain", "security", "--status", "covered"], { cwd: dir }).status, 0);
  assert.equal(node("ledger.mjs", ["status", "--scan", "scan", "--domains", "security"], { cwd: dir }).status, 0);
  assert.equal(node("ledger.mjs", ["set", "--scan", "scan", "--unit", units[0].id, "--domain", "bugs", "--status", "partial"], { cwd: dir }).status, 2, "partial needs a reason");
  assert.equal(node("gate.mjs", ["--findings", (fs.writeFileSync(path.join(dir, "e.json"), "[]"), "e.json"), "--ledger", "scan/ledger.json"], { cwd: dir }).status, 3);
});

test("package: every skill is in sync, passes the spec lint, and its copied scripts run", () => {
  const sync = spawnSync("node", [path.join(ROOT, "scripts/sync-engine.mjs"), "--check"], { encoding: "utf8" });
  assert.equal(sync.status, 0, sync.stderr);
  const lint = spawnSync("node", [path.join(ROOT, "scripts/lint-skills.mjs")], { encoding: "utf8" });
  assert.equal(lint.status, 0, lint.stderr);
  const skillsDir = path.join(ROOT, "skills");
  let ran = 0;
  for (const skill of fs.readdirSync(skillsDir)) {
    const dir = path.join(skillsDir, skill, "scripts");
    if (!fs.existsSync(dir)) continue;
    for (const f of fs.readdirSync(dir)) {
      if (f === "lib.mjs") continue;
      const r = spawnSync("node", [path.join(dir, f), "--help"], { encoding: "utf8" });
      assert.equal(r.status, 0, `${skill}/scripts/${f}: ${r.stderr}`);
      ran++;
    }
  }
  assert.ok(ran > 30);
});

test("scripts: an unknown flag, a missing file and a non-repository give one-line errors and exit 2", () => {
  const a = node("deps.mjs", ["--nope"]);
  assert.equal(a.status, 2);
  assert.match(a.stderr, /unknown flag --nope\. Valid flags:/);
  const b = node("gate.mjs", ["--findings", "/nonexistent/f.json"]);
  assert.equal(b.status, 2);
  assert.match(b.stderr, /does not exist/);
  const c = node("diff-packet.mjs", ["--repo", os.tmpdir()]);
  assert.equal(c.status, 2);
  assert.match(c.stderr, /not a git repository/);
  for (const r of [a, b, c]) assert.doesNotMatch(r.stderr, /\n\s+at /, "no stack trace");
});

test("gate: a finding outside the changed lines is tagged and does not block under --scope hunk", () => {
  const repo = tmpRepo();
  fs.appendFileSync(path.join(repo, "src/auth/login.ts"), "// tail\n");
  const run = path.join(repo, ".cnp", "runs", "s");
  node("diff-packet.mjs", ["--repo", repo, "--out", run]);
  fs.writeFileSync(path.join(run, "findings.json"), JSON.stringify([finding({ confidence: 100 })]));
  const md = path.join(run, "R.md");
  const r = node("gate.mjs", ["--findings", path.join(run, "findings.json"), "--packet", run, "--repo", repo, "--scope", "hunk", "--markdown", md]);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(fs.readFileSync(md, "utf8"), /outside changed lines: does not block/);
});

test("scripts: run from a subfolder or from the skill folder, they still work on the repository root", () => {
  const repo = tmpRepo();
  fs.appendFileSync(path.join(repo, "src/auth/login.ts"), "// change\n");
  // An agent that changed into a subfolder: relative paths still mean the repository root.
  const sub = path.join(repo, "src", "auth");
  const a = node("diff-packet.mjs", ["--out", ".cnp/runs/x"], { cwd: sub });
  assert.equal(a.status, 0, a.stderr);
  assert.ok(fs.existsSync(path.join(repo, ".cnp/runs/x/packet.json")), "packet lands under the repository root");
  const packet = JSON.parse(fs.readFileSync(path.join(repo, ".cnp/runs/x/packet.json"), "utf8"));
  assert.deepEqual(packet.files.map((f) => f.path), ["src/auth/login.ts"]);
  const b = node("blast-radius.mjs", ["--packet", ".cnp/runs/x"], { cwd: sub });
  assert.equal(b.status, 0, b.stderr);
  fs.writeFileSync(path.join(repo, ".cnp/runs/x/findings.json"), JSON.stringify([finding()]));
  const c = node("gate.mjs", ["--findings", ".cnp/runs/x/findings.json", "--packet", ".cnp/runs/x", "--markdown", ".cnp/runs/x/R.md"], { cwd: sub });
  assert.equal(c.status, 1, c.stdout + c.stderr);
  assert.ok(fs.existsSync(path.join(repo, ".cnp/runs/x/R.md")));
  // Skills installed into the project are untracked files. They are not part of the change.
  fs.mkdirSync(path.join(repo, ".agents/skills/other"), { recursive: true });
  fs.writeFileSync(path.join(repo, ".agents/skills/other/SKILL.md"), "---\nname: other\ndescription: x\n---\n");
  fs.writeFileSync(path.join(repo, "notes.txt"), "new untracked work\n");
  node("diff-packet.mjs", ["--repo", repo, "--out", ".cnp/runs/y"]);
  const p2 = JSON.parse(fs.readFileSync(path.join(repo, ".cnp/runs/y/packet.json"), "utf8"));
  assert.ok(p2.files.some((f) => f.path === "notes.txt"), "untracked project work is included");
  assert.ok(!p2.files.some((f) => f.path.startsWith(".agents/")), "untracked installed skills are not");
  // A skill installed in the project, with the agent's working directory set to the skill folder.
  const skillDir = path.join(repo, ".agents", "skills", "cnp-scan-repo");
  fs.mkdirSync(skillDir, { recursive: true });
  fs.cpSync(path.join(ROOT, "skills", "cnp-scan-repo", "scripts"), path.join(skillDir, "scripts"), { recursive: true });
  const d = spawnSync(process.execPath, ["scripts/repo-map.mjs", "--out", ".cnp/scans/s"], { cwd: skillDir, encoding: "utf8" });
  assert.equal(d.status, 0, d.stderr);
  assert.ok(fs.existsSync(path.join(repo, ".cnp/scans/s/map.json")));
  const map = JSON.parse(fs.readFileSync(path.join(repo, ".cnp/scans/s/map.json"), "utf8"));
  assert.ok(map.files.some((f) => (f.path || f) === "src/auth/login.ts"), "maps the repository, with root-relative paths");
  assert.ok(!map.files.some((f) => String(f.path || f).startsWith(".agents/")), "installed skills are not mapped as project code");
});

test("passes: prompts carry the pass question, merge refuses until all three valid results exist", () => {
  const repo = tmpRepo();
  fs.writeFileSync(path.join(repo, "src/auth/login.ts"), "export function login(u: string) {\n  return u.split(',')[0].length > 0;\n}\n");
  const run = ".cnp/runs/t";
  assert.equal(node("diff-packet.mjs", ["--out", run], { cwd: repo }).status, 0);
  for (const x of ["a", "b", "c"]) assert.equal(node("passes.mjs", ["prompt", "--run", run, "--pass", x], { cwd: path.join(repo, "src") }).status, 0);
  const pa = fs.readFileSync(path.join(repo, run, "pass-a.prompt.md"), "utf8");
  assert.match(pa, /## Pass A: inputs/);
  assert.match(pa, /contains the delimiter/);
  assert.match(pa, new RegExp(path.join(repo, run, "pass-a.json").replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  assert.doesNotMatch(pa, /## Pass B/);
  assert.match(fs.readFileSync(path.join(repo, run, "pass-b.prompt.md"), "utf8"), /Environments are callers too/);
  assert.match(fs.readFileSync(path.join(repo, run, "pass-c.prompt.md"), "utf8"), /early return/);

  let r = node("passes.mjs", ["merge", "--run", run], { cwd: repo });
  assert.equal(r.status, 4);
  assert.match(r.stderr, /pass A has not run/);
  assert.ok(!fs.existsSync(path.join(repo, run, "candidates.json")));

  const res = (p, cands, extra = {}) => fs.writeFileSync(path.join(repo, run, `pass-${p.toLowerCase()}.json`), JSON.stringify({ pass: p, by: "subagent", read: ["src/auth/login.ts"], checked: ["split on comma"], candidates: cands, ...extra }));
  const cand = (line) => ({ file: "src/auth/login.ts", line, what: "comma inside name drops the rest", trigger: "u = 'a,b'", confidence: "medium" });
  res("A", [cand(2)]);
  res("B", [cand(3)]);
  res("C", [], { read: [] });
  r = node("passes.mjs", ["merge", "--run", run], { cwd: repo });
  assert.equal(r.status, 4);
  assert.match(r.stderr, /pass C: "read" must list/);
  res("C", []);
  r = node("passes.mjs", ["merge", "--run", run], { cwd: repo });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /Passes: A 1, B 1, C 0 \(subagents\)/);
  const out = JSON.parse(fs.readFileSync(path.join(repo, run, "candidates.json"), "utf8"));
  assert.deepEqual(out.candidates.map((c) => c.id), ["A1", "B1"]);
  assert.deepEqual(out.same_lines, [{ file: "src/auth/login.ts", ids: ["A1", "B1"] }]);

  // cover: every candidate must land in a finding or be set aside with a quoted line
  const fpath = path.join(repo, run, "findings.json");
  fs.writeFileSync(fpath, JSON.stringify({ findings: [{ title: "x", candidates: ["A1"] }], set_aside: [] }));
  r = node("passes.mjs", ["cover", "--run", run], { cwd: repo });
  assert.equal(r.status, 4);
  assert.match(r.stderr, /B1 \(pass B, src\/auth\/login.ts:3, medium\) is not in any finding/);
  fs.writeFileSync(fpath, JSON.stringify({ findings: [{ title: "x", candidates: ["A1"] }], set_aside: [{ candidate: "B1", reason: "unlikely" }] }));
  r = node("passes.mjs", ["cover", "--run", run], { cwd: repo });
  assert.equal(r.status, 4);
  assert.match(r.stderr, /needs "quote"/);
  res("B", [cand(3), cand(3)]);
  assert.equal(node("passes.mjs", ["merge", "--run", run], { cwd: repo }).status, 0);
  fs.writeFileSync(fpath, JSON.stringify({ findings: [{ title: "x", candidates: ["A1", "B1", "B2"] }] }));
  r = node("passes.mjs", ["cover", "--run", run], { cwd: repo });
  assert.equal(r.status, 4);
  assert.match(r.stderr, /merges B1\+B2, which one pass reported as separate problems/);
  fs.writeFileSync(fpath, JSON.stringify({ findings: [{ title: "x", candidates: ["A1", "B1", "B2"], same_fix: "Splitting on the first comma only fixes both." }] }));
  r = node("passes.mjs", ["cover", "--run", run], { cwd: repo });
  assert.equal(r.status, 0, r.stderr);
  fs.writeFileSync(fpath, JSON.stringify({ findings: [{ title: "x", candidates: ["A1", "B1", "B2"], same_fix: "Splitting on the first comma only fixes both." }] }));
  r = node("passes.mjs", ["cover", "--run", run], { cwd: repo });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /All 3 candidates accounted for/);
});

test("passes start: one command resolves the change, runs the lead scripts and writes all three prompts", () => {
  const repo = tmpRepo();
  sh("git", ["checkout", "-qb", "feature"], repo);
  fs.writeFileSync(path.join(repo, "src/auth/login.ts"), "export function login(u: string) {\n  return u.split(',')[0].length > 0;\n}\n");
  sh("git", ["commit", "-qam", "change"], repo);
  const r = node("passes.mjs", ["start", "--range", "main..feature"], { cwd: path.join(repo, "src") });
  assert.equal(r.status, 0, r.stderr);
  const rel = r.stdout.match(/Run folder: (\S+)/)[1];
  for (const f of ["packet.json", "diff.patch", "leads.json", "gate-leads.json", "blast-radius.json", "pass-a.prompt.md", "pass-b.prompt.md", "pass-c.prompt.md"]) assert.ok(fs.existsSync(path.join(repo, rel, f)), f);
  assert.match(r.stdout, /A: Read \S+pass-a\.prompt\.md and do exactly what it says\./);
  const bad = node("passes.mjs", ["start", "--commit", "nope"], { cwd: repo });
  assert.equal(bad.status, 2);
});
