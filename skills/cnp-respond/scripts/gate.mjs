#!/usr/bin/env node
// Render reports from merged findings and decide pass, block or incomplete.
import fs from "node:fs";
import path from "node:path";
import { parseArgs, help, writeJson, readJson, run, redact, SEVERITIES, resolveRepo, pathsFromRepo } from "./lib.mjs";
import { loadFindings, validateFinding } from "./findings.mjs";

help(`
Usage: node scripts/gate.mjs --findings FILE [options]

Reports
  --markdown FILE         Write the Markdown report
  --sarif FILE            Write SARIF 2.1.0
  --json FILE             Write the machine result (pass, blocking ids, findings)
  --github-annotations    Print ::error / ::warning lines for GitHub Actions
  --title TEXT            Report title

Policy
  --fail-on LEVEL         Lowest severity that blocks: critical, high (default), medium, low, never
  --min-confidence N      Lowest confidence that blocks: 50, 75 (default), 100
  --scope any|file|hunk   A blocking finding must be anywhere (default), in a changed file,
                          or on a changed line. file and hunk need --packet.
  --baseline FILE         Findings from an earlier run. A finding with the same fingerprint is
                          marked known and never blocks.

Completeness
  --packet DIR            Packet folder from diff-packet.mjs
  --coverage FILE         JSON { "reviewed": ["path", ...] } written by the reviewer. With --packet,
                          any changed file missing from it makes the result incomplete.
  --ledger FILE           ledger.json from repo-map.mjs. Any pending unit makes the result incomplete.
  --repo DIR              Repository root, used to check that each finding's file and line exist

Exit codes
  0  pass
  1  blocked: at least one finding meets the policy
  2  did not run: findings missing or malformed, or a report could not be written
  3  incomplete: nothing blocks, but part of the change or repository was not reviewed
Treat 2 and 3 as failures in CI, never as a pass.
`);

const args = parseArgs(process.argv.slice(2), ["baseline", "block-on", "ci", "coverage", "fail-on", "findings", "github-annotations", "json", "ledger", "markdown", "min-confidence", "packet", "repo", "sarif", "scope", "title", "help"]);
const fail = (m) => { process.stderr.write(`Error: ${m}\n`); process.exit(2); };
const cwd = resolveRepo(args.repo);
pathsFromRepo(args, ["findings", "packet", "coverage", "baseline", "ledger", "markdown", "sarif", "json"], cwd);
if (!args.findings) fail("--findings FILE is required. Run with --help for usage.");

let findings;
try { findings = loadFindings(args.findings); } catch (e) { fail(e.message); }
const problems = findings.flatMap((f, i) => validateFinding(f, i));
// Caps below keep stdout and the report bounded: agent harnesses cut tool output past
// roughly 10 to 30 thousand characters, and a cut in the middle hides the verdict.
if (problems.length) fail(`findings file is malformed:\n  ${problems.slice(0, 20).join("\n  ")}`);

const failOn = String(args["fail-on"] || args["block-on"] || "high");
const failLevels = failOn === "never" ? [] : failOn.includes(",") ? failOn.split(",") : SEVERITIES.slice(0, SEVERITIES.indexOf(failOn) + 1);
if (failOn !== "never" && !failOn.includes(",") && !SEVERITIES.includes(failOn)) fail(`--fail-on must be one of: critical, high, medium, low, never. Received: "${failOn}"`);
const minConf = Number(args["min-confidence"] ?? 75);
const scope = String(args.scope || "any");
if (!["any", "file", "hunk"].includes(scope)) fail(`--scope must be one of: any, file, hunk. Received: "${scope}"`);

let packet = null, changedLines = new Map();
if (args.packet) {
  try { packet = readJson(path.join(args.packet, "packet.json")); } catch (e) { fail(`cannot read ${args.packet}/packet.json: ${e.message}`); }
  if (scope === "hunk") {
    let file = null, n = 0;
    for (const l of fs.readFileSync(path.join(args.packet, "diff.patch"), "utf8").split("\n")) {
      const h = l.match(/^diff --git a\/.+? b\/(.+)$/);
      if (h) { file = h[1]; changedLines.set(file, new Set()); continue; }
      const hunk = l.match(/^@@ -\d+(?:,\d+)? \+(\d+)/);
      if (hunk) { n = Number(hunk[1]); continue; }
      if (!file || l.startsWith("+++") || l.startsWith("---")) continue;
      if (l.startsWith("+")) { changedLines.get(file).add(n); n++; } else if (l.startsWith(" ")) n++;
    }
  }
} else if (scope !== "any") fail(`--scope ${scope} needs --packet DIR`);

const known = new Set();
if (args.baseline) {
  try { for (const f of loadFindings(args.baseline)) if (f.fingerprint && f.status !== "rejected") known.add(f.fingerprint); }
  catch (e) { fail(`cannot read --baseline: ${e.message}`); }
}

// A finding that points at a file or line that does not exist is a reviewer error, not a defect.
function locationExists(f) {
  const headIsCommit = packet && /^[0-9a-f]{40}$/.test(String(packet.head));
  let text = null;
  if (headIsCommit) { const r = run("git", ["show", `${packet.head}:${f.file}`], { cwd }); if (r.status === 0) text = r.stdout; }
  else { try { text = fs.readFileSync(path.join(cwd, f.file), "utf8"); } catch {} }
  if (text === null) return false;
  return !f.line || f.line <= text.split("\n").length;
}
const checkLocations = Boolean(args.repo || args.packet);
const changedFiles = packet ? new Set(packet.files.map((x) => x.path)) : null;

const shown = findings.filter((f) => f.status !== "rejected");
for (const f of shown) {
  f.known = Boolean(f.fingerprint && known.has(f.fingerprint));
  f.stale_location = checkLocations ? !locationExists(f) : false;
  const inScope = scope === "any" || (scope === "file" && changedFiles.has(f.file)) || (scope === "hunk" && f.line && changedLines.get(f.file)?.has(f.line));
  f.out_of_scope = !inScope;
  f.blocking = f.status === "confirmed" && failLevels.includes(f.severity) && f.confidence >= minConf && !f.known && !f.stale_location && Boolean(inScope);
}
const blocking = shown.filter((f) => f.blocking);

// Completeness: what was supposed to be reviewed and was not.
const gaps = [];
if (packet && args.coverage) {
  let reviewed;
  try { reviewed = new Set(readJson(args.coverage).reviewed || []); } catch (e) { fail(`cannot read --coverage: ${e.message}`); }
  for (const f of packet.files) if (!f.binary && f.status !== "deleted" && !reviewed.has(f.path)) gaps.push(`changed file not reviewed: ${f.path}`);
} else if (packet && args.ci) gaps.push("no --coverage file: the reviewer did not record which files it read");
if (args.ledger) {
  let ledger;
  try { ledger = readJson(args.ledger); } catch (e) { fail(`cannot read --ledger: ${e.message}`); }
  for (const [unit, domains] of Object.entries(ledger.units || {})) for (const [d, s] of Object.entries(domains)) if (s.status === "pending" || s.status === "blocked") gaps.push(`unit ${unit} ${d}: ${s.status}${s.reason ? ` (${s.reason})` : ""}`);
}
const verdict = blocking.length ? "blocked" : gaps.length ? "incomplete" : "pass";

const loc = (f) => (f.line ? `${f.file}:${f.line}` : f.file);
const LABEL = { critical: "Blocker", high: "Blocker", medium: "Fix", low: "Consider", info: "Nit" };
function md() {
  const counts = Object.fromEntries(SEVERITIES.map((s) => [s, shown.filter((f) => f.severity === s && f.status === "confirmed").length]));
  const L = [`# ${args.title || "cnp-review report"}`, ""];
  L.push({ blocked: `**Blocked:** ${blocking.length} finding(s) meet the policy (${failOn}, confidence ${minConf}+${scope !== "any" ? `, scope ${scope}` : ""}).`, incomplete: `**Incomplete:** nothing blocks, but ${gaps.length} part(s) were not reviewed. This is not a pass.`, pass: "**Pass:** no blocking findings." }[verdict], "");
  L.push(`Confirmed: ${SEVERITIES.map((s) => `${counts[s]} ${s}`).join(", ")}. Needs validation: ${shown.filter((f) => f.status === "needs_validation").length}. Unclear: ${shown.filter((f) => f.status === "unclear").length}. Known from baseline: ${shown.filter((f) => f.known).length}.`, "");
  if (gaps.length) L.push("## Not reviewed", "", ...gaps.slice(0, 100).map((g) => `- ${g}`), "");
  for (const [name, pred] of [["Confirmed", (f) => f.status === "confirmed"], ["Unclear after second check", (f) => f.status === "unclear"], ["Needs validation", (f) => f.status === "needs_validation"]]) {
    const list = shown.filter(pred);
    if (!list.length) continue;
    L.push(`## ${name}`, "");
    for (const f of list) {
      const tags = [f.severity, `confidence ${f.confidence}`, ...(f.domains || [f.domain]), f.pre_existing ? "pre-existing" : "introduced", f.agreement ? "independent agreement" : null, f.known ? "known" : null, f.stale_location ? "location not found: verify" : null, f.out_of_scope ? `outside changed ${scope === "hunk" ? "lines" : "files"}: does not block` : null, f.fix_class ? `fix: ${f.fix_class}` : null].filter(Boolean);
      L.push(`### ${f.id ? f.id + " " : ""}${f.label || (f.status === "confirmed" ? LABEL[f.severity] : "Question")}: ${redact(f.title)}`, "", `\`${loc(f)}\` (${tags.join(", ")})`, "");
      if (f.locations?.length > 1) L.push(`Also at: ${f.locations.slice(1).map((l) => `\`${l.line ? `${l.file}:${l.line}` : l.file}\``).join(", ")}`, "");
      if (f.scenario) L.push(`**What goes wrong:** ${redact(f.scenario)}`, "");
      if (f.evidence?.length) L.push("**Evidence:**", "", ...f.evidence.slice(0, 6).map((e) => `- \`${e.line ? `${e.file}:${e.line}` : e.file}\`: \`${redact(String(e.quote)).replace(/`/g, "'").slice(0, 200)}\``), "");
      if (f.fix) L.push(`**Fix:** ${redact(f.fix)}`, "");
      if (f.blockers?.length) L.push(`**Blocked on:** ${f.blockers.join("; ")}`, "");
      if (f.second_check?.verdict) L.push(`Second check: ${f.second_check.verdict}${f.second_check.by ? ` (${f.second_check.by})` : ""}`, "");
    }
  }
  if (!shown.length) L.push("No findings.", "");
  return L.join("\n");
}

const LEVEL = { critical: "error", high: "error", medium: "warning", low: "note", info: "note" };
function sarif() {
  const rules = new Map();
  const results = shown.filter((f) => f.status === "confirmed" || f.status === "unclear").map((f) => {
    const ruleId = (f.category || f.domain || "finding").replace(/[^A-Za-z0-9._-]/g, "-");
    if (!rules.has(ruleId)) rules.set(ruleId, { id: ruleId, shortDescription: { text: ruleId } });
    return {
      ruleId, level: LEVEL[f.severity] || "warning",
      message: { text: redact(`${f.title}${f.scenario ? `: ${f.scenario}` : ""}`).slice(0, 2000) },
      partialFingerprints: { cnpFingerprint: f.fingerprint || "" },
      locations: (f.locations || [{ file: f.file, line: f.line }]).map((l) => ({ physicalLocation: { artifactLocation: { uri: l.file }, ...(l.line ? { region: { startLine: l.line } } : {}) } })),
      properties: { severity: f.severity, confidence: f.confidence, status: f.status, domains: f.domains || [f.domain], known: f.known },
    };
  });
  return { $schema: "https://json.schemastore.org/sarif-2.1.0.json", version: "2.1.0", runs: [{ tool: { driver: { name: "cnp-review", informationUri: "https://github.com/poshan0126/cnp-review", rules: [...rules.values()] } }, results }] };
}

try {
  if (args.markdown) { fs.mkdirSync(path.dirname(path.resolve(args.markdown)), { recursive: true }); fs.writeFileSync(args.markdown, md()); }
  if (args.sarif) writeJson(args.sarif, sarif());
  if (args.json) writeJson(args.json, { schema: "cnp.result/2", verdict, pass: verdict === "pass", policy: { failOn, minConfidence: minConf, scope }, blocking: blocking.map((f) => f.id || f.fingerprint), gaps, findings: shown });
} catch (e) { fail(`could not write report: ${e.message}`); }

if (args["github-annotations"]) {
  const esc = (s) => redact(String(s)).replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A");
  for (const f of shown.filter((x) => x.status === "confirmed" && !x.stale_location)) {
    const lvl = ["critical", "high"].includes(f.severity) ? "error" : f.severity === "medium" ? "warning" : "notice";
    process.stdout.write(`::${lvl} file=${f.file}${f.line ? `,line=${f.line}` : ""},title=${esc(f.title).replace(/[,:]/g, " ")}::${esc(f.scenario || f.title)}\n`);
  }
}
process.stdout.write(`${verdict.toUpperCase()}: ${blocking.length} blocking, ${shown.length} reported, ${gaps.length} gap(s)\n`);
process.exit(verdict === "blocked" ? 1 : verdict === "incomplete" ? 3 : 0);
