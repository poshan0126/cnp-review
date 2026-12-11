#!/usr/bin/env node
// Blast radius: which code outside the change depends on the symbols the change touches.
// Text-based (git grep on whole words), so it lists candidates to read, not a proven call graph.
import fs from "node:fs";
import path from "node:path";
import { parseArgs, help, readJson, writeJson, run, isTestPath, resolveRepo, pathsFromRepo } from "./lib.mjs";

help(`
Usage: node scripts/blast-radius.mjs --packet DIR [--repo DIR] [--max-refs N] [--out FILE]

For each function, class, type or constant defined on a changed line, lists references
in files the change did not touch.

  --packet DIR   Folder written by diff-packet.mjs (needs packet.json and diff.patch)
  --repo DIR     Repository root (default: current directory)
  --max-refs N   References listed per symbol (default 15; the count is always complete)
  --out FILE     Write JSON to FILE (default: DIR/blast-radius.json)

Output: { symbols: [{ name, file, signatureChanged, removed, refCount, refs: [{file, line, text}] }] }
Exit codes: 0 done, 2 bad arguments or unreadable packet.
`);

// One `git grep` for a fixed word over a very large repository finishes well under a
// minute. A longer run means a pathological symbol (a one-letter name); skip it.
const GREP_TIMEOUT_MS = 60000;
// Enough of the line to recognise the call. Minified or generated lines would
// otherwise fill the output.
const SNIPPET_CHARS = 160;
const args = parseArgs(process.argv.slice(2), ["max-refs", "out", "packet", "repo", "help"]);
if (!args.packet) { process.stderr.write("Error: --packet DIR is required. Run with --help for usage.\n"); process.exit(2); }
const cwd = resolveRepo(args.repo);
pathsFromRepo(args, ["packet", "out"], cwd);
const maxRefs = Number(args["max-refs"] || 15);
let packet, patch;
try {
  packet = readJson(path.join(args.packet, "packet.json"));
  patch = fs.readFileSync(path.join(args.packet, "diff.patch"), "utf8");
} catch (e) { process.stderr.write(`Error: cannot read packet in ${args.packet}: ${e.message}\n`); process.exit(2); }

// Definition shapes across common languages. Group 1 is the symbol name.
const DEFS = [
  /^\s*(?:export\s+)?(?:default\s+)?(?:async\s+)?function\s*\*?\s+([A-Za-z_$][\w$]*)/,
  /^\s*(?:export\s+)?(?:abstract\s+)?(?:class|interface|type|enum|struct|trait|protocol|module)\s+([A-Za-z_$][\w$]*)/,
  /^\s*(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*(?::[^=]+)?=\s*(?:async\s*)?(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*=>/,
  /^\s*(?:export\s+)(?:const|let|var)\s+([A-Za-z_$][\w$]*)/,
  /^\s*(?:async\s+)?def\s+([A-Za-z_]\w*)/,
  /^\s*func\s+(?:\([^)]*\)\s*)?([A-Za-z_]\w*)/,
  /^\s*(?:pub(?:\([^)]*\))?\s+)?(?:async\s+)?(?:unsafe\s+)?fn\s+([A-Za-z_]\w*)/,
  /^\s*(?:public|private|protected|internal|static|final|override|virtual|abstract|async|suspend|\s)+[\w<>\[\],.?\s]+?\s+([A-Za-z_]\w*)\s*\([^;]*\)\s*(?:\{|throws|where|:)/,
  /^\s*(?:fun|sub)\s+([A-Za-z_]\w*)/,
  /^\s*([A-Z][A-Z0-9_]{3,})\s*=/,
];
const NOISE = new Set(["main", "init", "test", "setup", "index", "default", "self", "this", "constructor", "render", "handler", "get", "set", "run", "new", "toString", "name", "value", "data", "type", "error", "props", "state"]);

function defName(line) {
  for (const re of DEFS) { const m = line.match(re); if (m && m[1].length >= 3 && !NOISE.has(m[1])) return m[1]; }
  return null;
}

const symbols = new Map(); // name -> { file, added:[], removed:[] }
let file = null;
for (const l of patch.split("\n")) {
  const h = l.match(/^diff --git a\/.+? b\/(.+)$/);
  if (h) { file = h[1]; continue; }
  if (!file || isTestPath(file) || l.startsWith("+++") || l.startsWith("---")) continue;
  const hunk = l.match(/^@@ [^@]+ @@\s*(.*)$/);
  let name = null, side = null, text = "";
  if (hunk) { name = defName(hunk[1]); side = "context"; text = hunk[1]; }
  else if (l.startsWith("+")) { name = defName(l.slice(1)); side = "added"; text = l.slice(1); }
  else if (l.startsWith("-")) { name = defName(l.slice(1)); side = "removed"; text = l.slice(1); }
  if (!name) continue;
  if (!symbols.has(name)) symbols.set(name, { file, added: [], removed: [], context: [] });
  symbols.get(name)[side].push(text.trim());
}

const changed = packet.files.map((f) => f.path);
const result = [];
for (const [name, s] of symbols) {
  const isNew = s.added.length > 0 && s.removed.length === 0 && s.context.length === 0;
  const pathspec = [".", ...changed.map((p) => `:(exclude)${p}`)];
  const g = run("git", ["grep", "-nwF", "--untracked", "-I", "-e", name, "--", ...pathspec], { cwd, timeout: GREP_TIMEOUT_MS });
  const lines = g.status === 0 ? g.stdout.split("\n").filter(Boolean) : [];
  const refs = lines.map((x) => { const m = x.match(/^(.+?):(\d+):(.*)$/); return m ? { file: m[1], line: Number(m[2]), text: m[3].trim().slice(0, SNIPPET_CHARS) } : null; }).filter(Boolean);
  if (isNew && refs.length === 0) continue; // brand-new symbol nobody else uses yet
  result.push({
    name, file: s.file,
    signatureChanged: s.added.length > 0 && s.removed.length > 0 && s.added[0] !== s.removed[0],
    removed: s.removed.length > 0 && s.added.length === 0,
    bodyChangedOnly: s.context.length > 0 && s.added.length === 0 && s.removed.length === 0,
    refCount: refs.length,
    testRefs: refs.filter((r) => isTestPath(r.file)).length,
    refs: refs.filter((r) => !isTestPath(r.file)).slice(0, maxRefs),
  });
}
result.sort((a, b) => (Number(b.removed) - Number(a.removed)) || (Number(b.signatureChanged) - Number(a.signatureChanged)) || (b.refCount - a.refCount));
const outFile = args.out || path.join(args.packet, "blast-radius.json");
writeJson(outFile, {
  schema: "cnp.blast-radius/1",
  method: "whole-word text search; read each reference to confirm it is a real use",
  symbols: result,
  untested: result.filter((s) => s.testRefs === 0 && !s.removed).map((s) => s.name),
});
const risky = result.filter((s) => (s.removed || s.signatureChanged) && s.refCount > 0);
process.stdout.write(`${result.length} changed symbol(s) with outside references; ${risky.length} removed or re-signed with callers; wrote ${outFile}\n`);
