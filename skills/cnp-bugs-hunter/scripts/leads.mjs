#!/usr/bin/env node
// Deterministic leads: dangerous code patterns, secret shapes, weak tests, and installed tools.
// A lead is a place to read, never a finding. A reviewer must confirm each one from the code.
import fs from "node:fs";
import path from "node:path";
import { parseArgs, help, writeJson, readJson, run, isTestPath, SECRET_PATTERNS, isPlaceholderSecret, mask, sha, resolveRepo, pathsFromRepo } from "./lib.mjs";

help(`
Usage: node scripts/leads.mjs (--patch FILE | --map FILE | --tools) [--repo DIR] [--out FILE]

Lists places a reviewer should read. Leads are not findings.

  --patch FILE   Scan the added lines of a unified diff (change mode)
  --map FILE     Scan every file in a repo-map map.json, and audit test files (full mode)
  --tools        List installed linters and scanners with a read-only command for each
  --repo DIR     Repository root (default: current directory)
  --out FILE     Write JSON to FILE; stdout then gets a one-line summary

Output: { leads: [{ kind, rule, file, line, snippet }], tools: [...] }
Exit codes: 0 done, 2 bad arguments or unreadable input.
`);

// Enough of the line to recognise the pattern without printing minified files whole.
const SNIPPET_CHARS = 180;
// `which` answers at once. Five seconds only guards against a hung network PATH entry.
const WHICH_TIMEOUT_MS = 5000;
const args = parseArgs(process.argv.slice(2), ["map", "out", "patch", "repo", "tools", "help"]);
const cwd = resolveRepo(args.repo);
pathsFromRepo(args, ["patch", "map", "out"], cwd);

// [rule, file-extension filter or null, regex, what to check]
const CODE_RULES = [
  ["eval", null, /\beval\s*\(|\bnew Function\s*\(|\bexec\s*\(\s*(f?["']|compile)/, "dynamic code from a value: where does the value come from?"],
  ["shell-interpolation", null, /child_process|\bexec(Sync)?\s*\(\s*[`"'].*(\$\{|["']\s*\+)|subprocess\.\w+\([^)]*shell\s*=\s*True|\bos\.(system|popen)\s*\(|exec\.Command\(\s*"(sh|bash)"\s*,\s*"-c"|Runtime\.getRuntime\(\)\.exec/, "shell command built from a value"],
  ["unsafe-deserialize", null, /\bpickle\.loads?\(|\bcPickle\.|\bmarshal\.loads\(|\bshelve\.open\(|yaml\.load\((?![^)]*Safe)|yaml\.unsafe_load|torch\.load\((?![^)]*weights_only\s*=\s*True)|ObjectInputStream|\bunserialize\s*\(|Marshal\.load/, "deserializing data: is the source trusted?"],
  ["sql-string", null, /(execute|query|raw|exec)\w*\(\s*(f["']|["'`][^"'`]*(\$\{|%s["'`]\s*%|["'`]\s*\+)|.*\.format\()/i, "query built by string formatting"],
  ["tls-verify-off", null, /verify\s*=\s*False|rejectUnauthorized\s*:\s*false|InsecureSkipVerify\s*:\s*true|NODE_TLS_REJECT_UNAUTHORIZED\s*=\s*['"]?0|CURLOPT_SSL_VERIFYPEER\s*,\s*(0|false)|check_hostname\s*=\s*False/, "certificate checking disabled"],
  ["weak-crypto", null, /\b(md5|sha1)\b.{0,40}(passw|secret|token)|(passw|secret|token).{0,40}\b(md5|sha1)\b|MODE_ECB|AES\/ECB|createCipher\(|\bDES\b|\bRC4\b|ssl\.PROTOCOL_(SSLv|TLSv1\b)/i, "weak or misused cryptography"],
  ["fixed-nonce", null, /\b(iv|nonce)\s*[:=]\s*(b?["'][^"']{8,}["']|bytes\(\d+\)|Buffer\.alloc\(\d+\)|new Uint8Array\(\d+\))/i, "constant IV or nonce"],
  ["jwt-unverified", null, /verify_signature["']?\s*:\s*False|jwt\.decode\([^)]*verify\s*=\s*False|algorithms?\s*[:=]\s*\[?\s*["']none["']|jwt\.decode\((?![^)]*(key|secret|algorithms))/i, "token accepted without signature check"],
  ["timing-compare", null, /(signature|hmac|digest|token|secret|api_?key)\w*\s*(===?|!==?)\s*\w|\w\s*(===?|!==?)\s*\w*(signature|hmac|digest)\b/i, "secret compared with ==: use a constant-time compare"],
  ["weak-random", null, /(Math\.random\(\)|\brandom\.(random|randint|choice)\().{0,60}(token|secret|password|otp|nonce|session|key)|(token|secret|password|otp|nonce|session|key).{0,60}(Math\.random\(\)|\brandom\.(random|randint|choice)\()/i, "non-cryptographic random for a secret"],
  ["html-sink", null, /dangerouslySetInnerHTML|\bv-html\b|\.innerHTML\s*=|document\.write\(|\|\s*safe\b|html_safe|mark_safe\(|bypassSecurityTrust/, "raw HTML sink: is the value escaped or sanitized?"],
  ["fallback-secret", null, /(getenv|environ\.get)\(\s*["'][A-Z0-9_]*(SECRET|KEY|TOKEN|PASSWORD)[A-Z0-9_]*["']\s*,\s*["'][^"']+["']|process\.env\.[A-Z0-9_]*(SECRET|KEY|TOKEN|PASSWORD)[A-Z0-9_]*\s*(\|\||\?\?)\s*["'`][^"'`]+["'`]/, "secret with a hardcoded fallback"],
  ["fail-open-default", null, /(getenv|environ\.get)\(\s*["'][A-Z0-9_]*(AUTH|VERIFY|SECURE|CSRF|TLS|SSL)[A-Z0-9_]*["']\s*,\s*["']?(false|0|no|off)/i, "security switch that defaults to off"],
  ["debug-on", null, /^\s*DEBUG\s*=\s*True|debug\s*[:=]\s*true|app\.run\([^)]*debug\s*=\s*True/, "debug mode enabled"],
  ["cors-wide", null, /Access-Control-Allow-Origin["']?\s*[:,]\s*["']\*|origin\s*:\s*(true|["']\*["'])|allow_origins\s*=\s*\[\s*["']\*/, "CORS allows any origin: are credentials allowed too?"],
  ["path-from-input", null, /(open|readFile(Sync)?|sendFile|send_file|createReadStream)\(\s*[^)]*(req\.|request\.|params|query|body)/, "file path from request data"],
  ["ssrf-candidate", null, /(fetch|axios\.\w+|requests\.\w+|urlopen|http\.Get|got)\(\s*[^)"'`]*(req\.|request\.|params|query|body|url\b)/, "outbound request to a caller-supplied URL"],
  ["stub-auth", null, /TODO:?\s*(implement|add)\s*(auth|permission|validation)|return\s+True\s*#.*(auth|perm)|def\s+(is_authorized|has_permission|check_auth)\w*\([^)]*\):\s*return\s+True/i, "placeholder access check"],
  ["workflow-injection", /\.github\/workflows\/.*\.ya?ml$/, /pull_request_target|workflow_run|\$\{\{\s*github\.event\.(issue|pull_request|comment|review|head_commit)\.[\w.]*(title|body|ref|name|message|label)|uses:\s*[\w./-]+@(main|master|v\d+)\s*$/, "workflow runs untrusted input or uses a mutable action ref"],
  ["pipe-to-shell", null, /(curl|wget)\s[^|\n]*\|\s*(sudo\s+)?(ba|z)?sh\b/, "downloads and runs a script"],
  ["wide-permissions", null, /chmod\s+(-R\s+)?0?777|0o?777\b|public-read|"Principal"\s*:\s*"\*"|"Action"\s*:\s*"\*"/, "overly broad permissions"],
  ["llm-output-sink", null, /(completion|response|message|llm|model)\w*(\.\w+)*\.(content|text)\b.{0,80}(execute|eval|exec|subprocess|query|fetch|requests\.)/i, "model output reaching a sink"],
];

const TEST_ASSERT = /\b(expect|assert\w*|should|must|refute\w*|XCTAssert\w*|t\.(Error|Fatal|Fail)\w*|require\.\w+)\b\s*[(.!]|^\s*assert\s|\.rejects|\.throws|toThrow|pytest\.raises|raise_error/m;
const READS_SOURCE = /(readFileSync|open)\([^)]*\.(ts|js|py|go|rb|rs)['"]|grep\s+-[a-zA-Z]*\s|inspect\.getsource/;

function scanLine(file, line, text, leads) {
  const test = isTestPath(file);
  for (const [rule, filter, re, note] of CODE_RULES) {
    if (filter && !filter.test(file)) continue;
    if (test && !["workflow-injection"].includes(rule)) continue; // test code is not a production sink
    if (re.test(text)) leads.push({ kind: "code", rule, file, line, snippet: text.trim().slice(0, SNIPPET_CHARS), check: note });
  }
  for (const [rule, re] of SECRET_PATTERNS) {
    for (const m of text.matchAll(new RegExp(re.source, re.flags))) {
      const secret = m[1] ?? m[0];
      if (isPlaceholderSecret(secret)) continue;
      if (rule === "assigned-secret" && (test || /\$\{|process\.env|getenv|environ|<|example|sample/i.test(text))) continue;
      leads.push({ kind: "secret", rule, file, line, snippet: mask(secret), check: test ? "test fixture or a real key?" : "revoke if real; move to a secret store" });
    }
  }
}

const out = { schema: "cnp.leads/1", leads: [], tools: [], note: "Leads only. Confirm each from the code before reporting." };

if (args.patch) {
  let text;
  try { text = fs.readFileSync(args.patch, "utf8"); } catch (e) { process.stderr.write(`Error: cannot read --patch ${args.patch}: ${e.message}\n`); process.exit(2); }
  let file = null, n = 0;
  for (const l of text.split("\n")) {
    const h = l.match(/^diff --git a\/.+? b\/(.+)$/);
    if (h) { file = h[1]; continue; }
    const hunk = l.match(/^@@ -\d+(?:,\d+)? \+(\d+)/);
    if (hunk) { n = Number(hunk[1]); continue; }
    if (!file || l.startsWith("+++") || l.startsWith("---")) continue;
    if (l.startsWith("+")) { scanLine(file, n, l.slice(1), out.leads); n++; }
    else if (l.startsWith(" ")) n++;
  }
} else if (args.map) {
  let map;
  try { map = readJson(args.map); } catch (e) { process.stderr.write(`Error: cannot read --map ${args.map}: ${e.message}\n`); process.exit(2); }
  const hashes = new Map();
  for (const f of map.files) {
    let text;
    try { text = fs.readFileSync(path.join(cwd, f.path), "utf8"); } catch { continue; }
    text.split("\n").forEach((l, i) => { if (l.length < 2000) scanLine(f.path, i + 1, l, out.leads); });
    if (f.test && /\.(m?[jt]sx?|py|go|rb|rs|java|kt|cs|php)$/.test(f.path)) {
      if (!TEST_ASSERT.test(text)) out.leads.push({ kind: "test", rule: "no-assertion", file: f.path, line: null, snippet: `${f.lines} lines, no assertion found`, check: "does this test check anything?" });
      if (READS_SOURCE.test(text)) out.leads.push({ kind: "test", rule: "reads-source-text", file: f.path, line: null, snippet: "reads source files as text", check: "does it run the code or only match its text?" });
      const h = sha(text.replace(/\s+/g, ""), 16);
      if (hashes.has(h)) out.leads.push({ kind: "test", rule: "duplicate-test-file", file: f.path, line: null, snippet: `same content as ${hashes.get(h)}`, check: "remove one copy" });
      else hashes.set(h, f.path);
    }
  }
} else if (!args.tools) {
  process.stderr.write("Error: give --patch FILE, --map FILE or --tools. Run with --help for usage.\n");
  process.exit(2);
}

if (args.tools || args.patch || args.map) {
  // Read-only commands. The reviewer runs them only with the user's yes; hits are leads.
  const TOOLS = [
    ["semgrep", "semgrep scan --config auto --json --quiet", "static analysis"],
    ["gitleaks", "gitleaks detect --no-banner --redact --report-format json", "secrets in history"],
    ["trufflehog", "trufflehog git file://. --json --no-update", "secrets in history"],
    ["osv-scanner", "osv-scanner scan --format json -r .", "known vulnerable dependencies"],
    ["trivy", "trivy fs --format json --scanners vuln,misconfig .", "dependencies and IaC"],
    ["bandit", "bandit -r . -f json -q", "Python security lint"],
    ["gosec", "gosec -fmt json ./...", "Go security lint"],
    ["brakeman", "brakeman -f json -q", "Rails security scan"],
    ["ruff", "ruff check --output-format json .", "Python lint"],
    ["mypy", "mypy .", "Python types"],
    ["shellcheck", "shellcheck -f json $(git ls-files '*.sh')", "shell lint"],
    ["actionlint", "actionlint -format '{{json .}}'", "GitHub Actions lint"],
    ["hadolint", "hadolint -f json Dockerfile", "Dockerfile lint"],
  ];
  for (const [bin, cmd, what] of TOOLS) {
    const r = run(process.platform === "win32" ? "where" : "which", [bin], { timeout: WHICH_TIMEOUT_MS });
    if (r.status === 0) out.tools.push({ tool: bin, what, command: cmd });
  }
  for (const [bin, cmd, what] of [["tsc", "npx --no-install tsc --noEmit", "TypeScript types"], ["eslint", "npx --no-install eslint . -f json", "JS and TS lint"]]) {
    if (fs.existsSync(path.join(cwd, "node_modules", ".bin", bin))) out.tools.push({ tool: bin, what, command: cmd });
  }
}

const counts = out.leads.reduce((m, l) => ((m[l.kind] = (m[l.kind] || 0) + 1), m), {});
if (args.out) {
  writeJson(args.out, out);
  process.stdout.write(`${out.leads.length} lead(s) ${JSON.stringify(counts)}, ${out.tools.length} tool(s) installed; wrote ${args.out}\n`);
} else process.stdout.write(JSON.stringify(out, null, 2) + "\n");
