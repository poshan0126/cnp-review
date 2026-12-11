#!/usr/bin/env node
// Scan a unified diff for signs that tests or quality gates were weakened.
// Every hit is a LEAD for the tests reviewer to read, never a verdict.
//   gate-integrity.mjs --patch diff.patch [--commits "<subject lines>"] [--out leads.json]
// Patterns follow the gate-integrity idea popularised by gstack (RH codes kept for cross-reference).
import fs from "node:fs";
import { parseArgs, help, writeJson, isTestPath, isSnapshotPath, pathsFromRepo } from "./lib.mjs";

help(`
Usage: node scripts/gate-integrity.mjs --patch FILE [--commits "SUBJECTS"] [--out FILE]

Scans a unified diff for signs that tests or quality gates were weakened: skipped or
removed tests, fewer assertions, snapshots regenerated alone, placeholders, suppression
comments, CI steps weakened, thresholds moved, swallowed exceptions, [skip ci].

  --patch FILE       diff.patch from diff-packet.mjs
  --commits TEXT     Commit subject lines, newline separated
  --out FILE         Write JSON to FILE (default: print JSON to stdout)

Output: { leads: [{ code, name, file, line, snippet }] }. Leads are questions for a
reviewer, never verdicts.
Exit codes: 0 done, 2 bad arguments.
`);

const args = parseArgs(process.argv.slice(2), ["commits", "out", "patch", "help"]);
  pathsFromRepo(args, ["patch", "out"]);
if (!args.patch) { process.stderr.write("gate-integrity: --patch <file> is required\n"); process.exit(2); }
const patch = fs.readFileSync(args.patch, "utf8");

/** Parse a unified diff into files with added and removed lines (with new-file line numbers). */
export function parsePatch(text) {
  const files = [];
  let cur = null, newLine = 0;
  for (const line of text.split("\n")) {
    const head = line.match(/^diff --git a\/(.+?) b\/(.+)$/);
    if (head) { cur = { path: head[2], oldPath: head[1], added: [], removed: [], deleted: false, created: false }; files.push(cur); continue; }
    if (!cur) continue;
    if (line.startsWith("deleted file mode")) { cur.deleted = true; continue; }
    if (line.startsWith("new file mode")) { cur.created = true; continue; }
    const h = line.match(/^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/);
    if (h) { newLine = Number(h[1]); continue; }
    if (line.startsWith("+++") || line.startsWith("---")) continue;
    if (line.startsWith("+")) { cur.added.push({ line: newLine, text: line.slice(1) }); newLine++; }
    else if (line.startsWith("-")) cur.removed.push({ text: line.slice(1) });
    else if (line.startsWith(" ")) newLine++;
  }
  return files;
}

const TEST_DEF = /\b(it|test|describe|context|specify)\s*\(|\bdef test_|\bfunc Test[A-Z_]|@Test\b|#\[test\]|\bit ['"]|\bscenario\s*\(/;
const ASSERT = /\b(expect|assert\w*|should|must|t\.(Error|Fatal|Fail)\w*|require\.\w+|refute\w*|XCTAssert\w*|check)\b\s*[(.!]|^\s*assert\s/;
const RULES = [
  { code: "RH-1", name: "test skipped or focused", test: true, re: /\b(it|test|describe)\.(skip|only|todo)\s*\(|\b(xit|xdescribe|xtest|fit|fdescribe)\s*\(|@pytest\.mark\.(skip|xfail)|@unittest\.skip|\bt\.Skip(Now|f)?\s*\(|#\[ignore\]|@Disabled\b|@Ignore\b|\bpending\s*\(|\bskip\s*\(/ },
  { code: "RH-4", name: "placeholder committed", test: false, re: /\btodo!\s*\(|\bunimplemented!\s*\(|raise NotImplementedError|throw new Error\(\s*['"`]not implemented|panic\(\s*"(TODO|not implemented)|TODO:?\s*implement/i },
  { code: "RH-5", name: "tautological assertion", test: true, re: /expect\((true|false|1|null)\)\.(toBe|toEqual)\(\1\)|assert\s+True\s*$|assertTrue\(\s*true\s*\)|assert_eq!\((\w+),\s*\3\)/ },
  { code: "RH-12", name: "product code sniffs the test environment", test: false, prodOnly: true, re: /process\.env\.(CI|JEST_WORKER_ID|VITEST)\b|NODE_ENV\s*===?\s*['"]test['"]|os\.environ(\.get)?\(?\[?['"](CI|PYTEST_CURRENT_TEST)['"]|getenv\(\s*['"]CI['"]\)|Rails\.env\.test\?/ },
  { code: "RH-13", name: "suppression pragma added", test: false, re: /eslint-disable|@ts-ignore|@ts-expect-error|@ts-nocheck|#\s*type:\s*ignore|#\s*noqa|#\s*nosec|#\s*pragma:\s*no cover|\/\/\s*nolint|@SuppressWarnings|#\[allow\(|#!\[allow\(|NOSONAR|istanbul ignore|c8 ignore|rubocop:disable|phpcs:ignore|\/\/ ?@ts-/ },
  { code: "RH-14", name: "CI check weakened", test: false, re: /continue-on-error:\s*true|\bif:\s*(false|\$\{\{\s*false\s*\}\})|--no-verify|\|\|\s*true\s*$|allow_failure:\s*true|set \+e\b/ },
  { code: "RH-16", name: "exception swallowed", test: false, re: /catch\s*(\(\s*\w*\s*\))?\s*\{\s*\}|except(\s+\w+(\s+as\s+\w+)?)?\s*:\s*pass\b|rescue\s*(\w+\s*)?=?>?\s*nil\b|\.catch\(\s*\(\s*\w*\s*\)\s*=>\s*\{?\s*\}?\s*\)|\b_\s*=\s*err\b|on_error:\s*ignore/ },
];

const leads = [];
const files = parsePatch(patch);
const anyTestChanged = files.some((f) => isTestPath(f.path));
for (const f of files) {
  const test = isTestPath(f.path);
  if (f.deleted && test) leads.push({ code: "RH-1", name: "test file deleted", file: f.oldPath, line: null, snippet: "(whole file removed)" });
  if (isSnapshotPath(f.path) && !anyTestChanged) leads.push({ code: "RH-3", name: "snapshot or golden changed with no test change", file: f.path, line: null, snippet: `${f.added.length} lines added, ${f.removed.length} removed` });
  for (const r of RULES) {
    if (r.test && !test) continue;
    if (r.prodOnly && test) continue;
    for (const a of f.added) if (r.re.test(a.text)) leads.push({ code: r.code, name: r.name, file: f.path, line: a.line, snippet: a.text.trim().slice(0, 200) });
  }
  // Multi-line swallowed exceptions: an added handler line followed by an empty body.
  for (let i = 0; i < f.added.length - 1; i++) {
    const a = f.added[i].text, b = f.added[i + 1].text;
    const pyEmpty = /^\s*except\b[^:]*:\s*$/.test(a) && /^\s*(pass|\.\.\.)\s*(#.*)?$/.test(b);
    const cEmpty = /\bcatch\s*(\([^)]*\))?\s*\{\s*$/.test(a) && /^\s*\}/.test(b);
    const rbEmpty = /^\s*rescue\b/.test(a) && /^\s*(nil|end)\s*$/.test(b);
    if (pyEmpty || cEmpty || rbEmpty) leads.push({ code: "RH-16", name: "exception swallowed", file: f.path, line: f.added[i].line, snippet: `${a.trim()} ${b.trim()}`.slice(0, 200) });
  }
  if (test) {
    const defsRemoved = f.removed.filter((l) => TEST_DEF.test(l.text)).length;
    const defsAdded = f.added.filter((l) => TEST_DEF.test(l.text)).length;
    if (defsRemoved > defsAdded) leads.push({ code: "RH-1", name: "fewer test cases", file: f.path, line: null, snippet: `${defsRemoved} test definitions removed, ${defsAdded} added` });
    const asRemoved = f.removed.filter((l) => ASSERT.test(l.text)).length;
    const asAdded = f.added.filter((l) => ASSERT.test(l.text)).length;
    if (asRemoved > asAdded) leads.push({ code: "RH-2", name: "assertions removed or weakened", file: f.path, line: null, snippet: `${asRemoved} assertion lines removed, ${asAdded} added` });
  }
  // RH-15: a number in a test, CI or config line moved. Pairs of removed/added lines identical except digits.
  const gateFile = test || /(^|\/)(\.github\/workflows\/|\.gitlab-ci|jest\.config|vitest\.config|pytest\.ini|setup\.cfg|pyproject\.toml|\.coveragerc|codecov\.ya?ml|\.nycrc|karma\.conf|tsconfig|package\.json$|\.mocharc|playwright\.config|cypress\.config)/.test(f.path);
  if (gateFile) {
    const strip = (s) => s.replace(/\d+(\.\d+)?/g, "#").trim();
    const removedByShape = new Map(f.removed.map((r) => [strip(r.text), r.text]));
    for (const a of f.added) {
      const shape = strip(a.text);
      if (!/\d/.test(a.text) || !removedByShape.has(shape)) continue;
      const before = removedByShape.get(shape);
      if (before.trim() === a.text.trim()) continue;
      if (/timeout|threshold|coverage|retries|retry|tolerance|precision|delta|epsilon|max|min|limit|branches|lines|functions|statements|toBeCloseTo|sleep|wait/i.test(a.text)) {
        leads.push({ code: "RH-15", name: "gate value changed", file: f.path, line: a.line, snippet: `${before.trim()}  ->  ${a.text.trim()}`.slice(0, 240) });
      }
    }
  }
}
if (args.commits) {
  for (const s of String(args.commits).split("\n")) if (/\[(skip ci|ci skip|no ci|skip actions)\]/i.test(s)) leads.push({ code: "RH-14", name: "commit skips CI", file: null, line: null, snippet: s.trim() });
}

const out = { schema: "cnp.gate-leads/1", count: leads.length, leads, note: "Leads only. A tests reviewer must read each hunk and decide; a gate relaxation is a question for a human, never an automatic fix." };
if (args.out) writeJson(args.out, out); else process.stdout.write(JSON.stringify(out, null, 2) + "\n");
if (args.out) process.stdout.write(`${leads.length} gate-integrity lead(s)\n`);
