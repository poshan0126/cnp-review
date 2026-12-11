#!/usr/bin/env node
// The three review passes: write one prompt file per pass, then check and merge their results.
// Merging refuses until all three passes have written a valid result, so a review cannot skip them.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { parseArgs, help, readJson, writeJson, resolveRepo, pathsFromRepo } from "./lib.mjs";

help(`
Usage:
  node scripts/passes.mjs start [target] [--run DIR] [--scope TEXT]
  node scripts/passes.mjs prompt --run DIR --pass a|b|c [--scope TEXT]
  node scripts/passes.mjs check --run DIR
  node scripts/passes.mjs merge --run DIR
  node scripts/passes.mjs cover --run DIR [--findings FILE]

  start    Do all the setup in one command: resolve the change (diff-packet), run the lead,
           gate-integrity and blast-radius scripts, and write the three pass prompts. Prints the
           run folder and the exact subagent prompts to use next.
  prompt   Write DIR/pass-<x>.prompt.md: the brief, the pass question, the files to attach and the
           result format. Give a subagent only: "Read DIR/pass-<x>.prompt.md and do exactly what it says."
  check    Say which pass results exist and are valid.
  merge    Needs DIR/pass-a.json, pass-b.json and pass-c.json. Writes DIR/candidates.json: every
           candidate with an id (A1, B3, C2...), and hints about which ones touch the same lines.
  cover    Checks that every candidate id is in a finding's "candidates" list or in "set_aside"
           with a quoted line, in DIR/findings.json (or --findings FILE). Lists any that went missing.

  target        For start: --range A..B, --commit SHA, --pr N or --staged, as in diff-packet.mjs
  --run DIR     Run folder written by diff-packet.mjs, such as .cnp/runs/main..pr
  --pass X      a (inputs), b (callers) or c (behavior)
  --scope TEXT  Files or folders the user limited the review to
  --repo DIR    Repository root (default: current directory)

Exit codes: 0 done, 2 bad arguments, 4 a pass result is missing or invalid (merge, check), or a
candidate is not accounted for (cover).
`);

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PASSES = { a: "A: inputs", b: "B: callers", c: "C: behavior" };
const CONF = ["high", "medium", "low"];
// Candidates within 5 lines usually point at the same statement or block; wider groups merge unrelated bugs.
const NEAR_LINES = 5;

const TARGET = ["range", "commit", "pr", "staged", "base"];
const args = parseArgs(process.argv.slice(2), ["run", "pass", "scope", "repo", "help", "findings", ...TARGET]);
const [cmd] = args._;
if (!["start", "prompt", "check", "merge", "cover"].includes(cmd)) { process.stderr.write("Error: give a command: start, prompt, check, merge or cover. Run with --help for usage.\n"); process.exit(2); }
if (!args.run && cmd !== "start") { process.stderr.write("Error: --run DIR is required. Run with --help for usage.\n"); process.exit(2); }
const root = resolveRepo(args.repo);
pathsFromRepo(args, ["run", "findings"], root);
const node = (script, a) => spawnSync(process.execPath, [path.join(HERE, script), ...a], { cwd: root, encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });
let run = args.run ? path.resolve(args.run) : null;
const resultFile = (x) => path.join(run, `pass-${x}.json`);

if (cmd === "start") {
  const target = TARGET.flatMap((k) => (args[k] === undefined ? [] : args[k] === true ? [`--${k}`] : [`--${k}`, String(args[k])]));
  const dp = node("diff-packet.mjs", [...target, ...(run ? ["--out", run] : [])]);
  if (dp.status !== 0) { process.stderr.write(`Error: could not resolve the change: ${(dp.stderr || dp.stdout).trim()}\n`); process.exit(2); }
  if (!run) {
    const m = dp.stdout.match(/packet at (\S+)/);
    if (!m) { process.stderr.write(`Error: diff-packet did not say where it wrote the packet: ${dp.stdout.trim()}\n`); process.exit(2); }
    run = path.resolve(root, m[1]);
  }
  const rel = path.relative(root, run);
  const notes = [dp.stdout.trim()];
  const patch = path.join(run, "diff.patch");
  for (const [script, a] of [
    ["gate-integrity.mjs", ["--patch", patch, "--out", path.join(run, "gate-leads.json")]],
    ["leads.mjs", ["--patch", patch, "--out", path.join(run, "leads.json")]],
    ["blast-radius.mjs", ["--packet", run]],
  ]) {
    const r = node(script, a);
    notes.push(r.status === 0 ? r.stdout.trim().split("\n").pop() : `${script} failed, continue without it: ${(r.stderr || "").trim().split("\n")[0]}`);
  }
  for (const x of Object.keys(PASSES)) writePrompt(x);
  process.stdout.write(`${notes.join("\n")}

Run folder: ${rel}
Next, start three subagents in one message, one per pass. Give each exactly this prompt and nothing else:
  A: Read ${rel}/pass-a.prompt.md and do exactly what it says.
  B: Read ${rel}/pass-b.prompt.md and do exactly what it says.
  C: Read ${rel}/pass-c.prompt.md and do exactly what it says.
Then: node ${path.join(HERE, "passes.mjs")} merge --run ${rel}
`);
  process.exit(0);
}

function section(md, heading) {
  const start = md.indexOf(`\n## ${heading}`);
  if (start < 0) return "";
  const body = md.slice(start + 1);
  const next = body.indexOf("\n## ", 4);
  return (next < 0 ? body : body.slice(0, next)).trim();
}

export function validatePass(data, x) {
  const errs = [];
  if (!data || typeof data !== "object") return ["not a JSON object"];
  if (String(data.pass || "").toLowerCase() !== x) errs.push(`"pass" must be "${x.toUpperCase()}"`);
  if (!Array.isArray(data.read) || !data.read.length) errs.push(`"read" must list the files the pass read`);
  if (!Array.isArray(data.checked) || !data.checked.length) errs.push(`"checked" must list what the pass checked`);
  if (!Array.isArray(data.candidates)) errs.push(`"candidates" must be a list (empty when nothing was found)`);
  else data.candidates.forEach((c, i) => {
    for (const k of ["file", "what", "trigger"]) if (!c || !c[k]) errs.push(`candidate ${i + 1}: missing "${k}"`);
    if (c && !CONF.includes(String(c.confidence))) errs.push(`candidate ${i + 1}: "confidence" must be high, medium or low`);
  });
  return errs;
}

function load(x) {
  const f = resultFile(x);
  if (!fs.existsSync(f)) return { x, missing: true, errs: [`pass ${x.toUpperCase()} has not run: ${path.relative(root, f)} does not exist`] };
  let data;
  try { data = readJson(f); } catch (e) { return { x, errs: [`pass ${x.toUpperCase()}: ${e.message}`] }; }
  const errs = validatePass(data, x).map((e) => `pass ${x.toUpperCase()}: ${e}`);
  return { x, data, errs };
}

function writePrompt(x) {
  const md = fs.readFileSync(path.join(HERE, "..", "references", "passes.md"), "utf8");
  const brief = section(md, "Brief for every pass").replace(/^## .*\n+/, "").replace(/^> ?/gm, "");
  const question = section(md, `Pass ${PASSES[x]}`);
  const format = section(md, "Result file").replace(/^## .*\n+/, "").replace(/^Each pass writes one JSON file.*\n+/, "");
  const attach = ["packet.json", "diff.patch", "leads.json", "gate-leads.json", "blast-radius.json"]
    .map((f) => path.join(run, f)).filter((f) => fs.existsSync(f));
  const text = [
    `# Review pass ${PASSES[x]}`, "",
    `Repository: ${root}`, `Change: ${path.join(run, "diff.patch")} (read it first, then the changed files in full)`,
    args.scope ? `Scope: only report findings in ${args.scope}. Read outside it only to confirm a finding inside it.` : "",
    attach.length ? `Script output to use:\n${attach.map((f) => `- ${f}`).join("\n")}` : "No script output. Use `git diff` for the change.",
    "", brief, "", question, "",
    "## When you are done", "",
    `Write your result to ${resultFile(x)} as JSON in this format, then reply with one line: the number of candidates.`, "",
    format.replace(/"pass": "A"/, `"pass": "${x.toUpperCase()}"`), "",
    'Set "by" to "subagent" when you were started only for this pass, or "self" when you are the main reviewer running the passes in turn.', "",
  ].filter((l, i, a) => l !== "" || a[i - 1] !== "").join("\n");
  const out = path.join(run, `pass-${x}.prompt.md`);
  fs.mkdirSync(run, { recursive: true });
  fs.writeFileSync(out, text);
  return out;
}

if (cmd === "prompt") {
  const x = String(args.pass || "").toLowerCase();
  if (!PASSES[x]) { process.stderr.write("Error: --pass must be a, b or c.\n"); process.exit(2); }
  const out = writePrompt(x);
  process.stdout.write(`Wrote ${path.relative(root, out)}. Subagent prompt: Read ${path.relative(root, out)} and do exactly what it says.\n`);
  process.exit(0);
}

const all = Object.keys(PASSES).map(load);
const bad = all.filter((p) => p.errs.length);
if (cmd === "check") {
  for (const p of all) process.stdout.write(p.errs.length ? `${p.errs.join("\n")}\n` : `pass ${p.x.toUpperCase()}: ok, ${p.data.candidates.length} candidates\n`);
  process.exit(bad.length ? 4 : 0);
}

if (bad.length) {
  process.stderr.write(`${bad.flatMap((p) => p.errs).join("\n")}\nRun the missing passes (node <skill folder>/scripts/passes.mjs prompt --run ${path.relative(root, run)} --pass <x>), then merge again.\n`);
  process.exit(4);
}

// Every candidate gets an id so the report can be checked against it. Candidates near the same
// lines are listed as hints only: two candidates on one line are often two different bugs.
export function number(passes) {
  const list = [];
  for (const p of passes) p.data.candidates.forEach((c, i) => list.push({ id: `${p.x.toUpperCase()}${i + 1}`, pass: p.x.toUpperCase(), ...c }));
  const near = [];
  for (const c of list) {
    const line = Number(c.line) || null;
    const g = near.find((g) => g.file === c.file && g.lines.some((l) => line !== null && l !== null && Math.abs(l - line) <= NEAR_LINES));
    if (g) { g.ids.push(c.id); g.lines.push(line); } else near.push({ file: c.file, lines: [line], ids: [c.id] });
  }
  return { list, near: near.filter((g) => new Set(g.ids.map((id) => id[0])).size > 1).map((g) => ({ file: g.file, ids: g.ids })) };
}

if (cmd === "merge") {
  const { list, near } = number(all);
  const counts = Object.fromEntries(all.map((p) => [p.x.toUpperCase(), p.data.candidates.length]));
  const by = [...new Set(all.map((p) => p.data.by || "self"))];
  const summary = `Passes: A ${counts.A}, B ${counts.B}, C ${counts.C} (${by.length === 1 ? (by[0] === "subagent" ? "subagents" : "one after another") : "mixed"})`;
  writeJson(path.join(run, "candidates.json"), { schema: "cnp.candidates/2", summary, counts, by, candidates: list, same_lines: near });
  process.stdout.write(`${summary}. ${list.length} candidates, ids ${list.map((c) => c.id).join(" ")}. Wrote ${path.relative(root, path.join(run, "candidates.json"))}
Every id must end up in a finding's "candidates" list or in "set_aside" with the quoted line that shows it cannot happen. Merge two ids into one finding only when one fix fixes both. Check with: node ${path.join(HERE, "passes.mjs")} cover --run ${path.relative(root, run)}
`);
  process.exit(0);
}

// cover
const candFile = path.join(run, "candidates.json");
if (!fs.existsSync(candFile)) { process.stderr.write(`Error: ${path.relative(root, candFile)} does not exist. Run merge first.\n`); process.exit(4); }
const cands = readJson(candFile).candidates || [];
const findingsFile = args.findings ? path.resolve(args.findings) : path.join(run, "findings.json");
let report;
try { report = readJson(findingsFile); } catch (e) { process.stderr.write(`Error: cannot read ${path.relative(root, findingsFile)}: ${e.message}\n`); process.exit(2); }
const findings = Array.isArray(report) ? report : report.findings || [];
const aside = Array.isArray(report) ? [] : report.set_aside || [];
const covered = new Set(findings.flatMap((f) => [].concat(f.candidates || []).map(String)));
const problems = [];
for (const a of aside) {
  if (!a || !a.candidate) { problems.push(`set_aside entry without "candidate": ${JSON.stringify(a).slice(0, 120)}`); continue; }
  if (!a.quote || String(a.quote).trim().length < 3) { problems.push(`set_aside ${a.candidate}: needs "quote", the line that shows it cannot happen. "Unlikely" is not a reason to set aside: report it at confidence 50`); continue; }
  covered.add(String(a.candidate));
}
// A pass that listed two candidates separately thought they were different. Merging them needs
// a stated reason: in testing, a real bug was folded into a ten-candidate finding and lost.
for (const f of findings) {
  const ids = [].concat(f.candidates || []).map(String);
  const perPass = {};
  for (const id of ids) (perPass[id[0]] ||= []).push(id);
  const same = Object.values(perPass).filter((v) => v.length > 1);
  if (same.length && !(f.same_fix && String(f.same_fix).trim().length >= 20)) {
    problems.push(`finding "${String(f.title || "").slice(0, 60)}" merges ${same.map((v) => v.join("+")).join(", ")}, which one pass reported as separate problems. Split them into their own findings, or add "same_fix": one sentence naming the single change that fixes all of them`);
  }
}
const missing = cands.filter((c) => !covered.has(c.id));
for (const c of missing) problems.push(`${c.id} (pass ${c.pass}, ${c.file}${c.line ? `:${c.line}` : ""}, ${c.confidence}) is not in any finding or set_aside: ${c.what} Trigger: ${c.trigger}`);
if (problems.length) {
  process.stderr.write(`${problems.join("\n")}\nAdd each missing id to the finding it belongs to, report it as its own finding (confidence 50 and needs_validation are fine), or set it aside with a quoted line. Then run cover again.\n`);
  process.exit(4);
}
process.stdout.write(`All ${cands.length} candidates accounted for: ${findings.length} findings, ${aside.length} set aside.\n`);
