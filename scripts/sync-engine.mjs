#!/usr/bin/env node
// Copy from engine/ into each skill only the files that skill uses, so every skill folder
// is self-contained and follows the Agent Skills layout (scripts/, references/, assets/).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ENGINE = path.join(ROOT, "engine");
const SKILLS = path.join(ROOT, "skills");
const DIRS = ["scripts", "references", "assets"];

if (process.argv.includes("--help")) {
  console.log(`Usage:
  node scripts/sync-engine.mjs           Copy the files each skill uses from engine/ into the skill
  node scripts/sync-engine.mjs --check   Report skills whose copies differ from engine/
  node scripts/sync-engine.mjs --list    Print the files each skill gets, as JSON

Exit codes: 0 in sync or copied, 1 out of sync (--check) or a referenced file is missing.`);
  process.exit(0);
}
const check = process.argv.includes("--check");
const list = process.argv.includes("--list");

const engineFiles = DIRS.flatMap((d) => fs.readdirSync(path.join(ENGINE, d)).map((f) => `${d}/${f}`)).sort();
const REF = /\b(scripts|references|assets)\/([A-Za-z0-9_.*-]+\.(?:mjs|md|json))/g;

export function mentions(text) {
  const out = new Set();
  for (const m of text.matchAll(REF)) {
    const pattern = `${m[1]}/${m[2]}`;
    if (pattern.includes("*")) {
      const re = new RegExp("^" + pattern.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, "[^/]*") + "$");
      for (const f of engineFiles) if (re.test(f)) out.add(f);
    } else out.add(pattern);
  }
  return out;
}

export function filesFor(skillMd) {
  const need = new Set();
  const missing = new Set();
  const queue = [...mentions(skillMd)];
  while (queue.length) {
    const f = queue.pop();
    if (need.has(f)) continue;
    if (!engineFiles.includes(f)) { missing.add(f); continue; }
    need.add(f);
    const text = fs.readFileSync(path.join(ENGINE, f), "utf8");
    if (f.endsWith(".mjs")) {
      for (const m of text.matchAll(/from\s+["']\.\/([A-Za-z0-9_.-]+\.mjs)["']/g)) queue.push(`scripts/${m[1]}`);
    } else if (f.endsWith(".md")) queue.push(...mentions(text));
  }
  return { need: [...need].sort(), missing: [...missing].sort() };
}

function walk(dir) {
  return DIRS.flatMap((d) => (fs.existsSync(path.join(dir, d)) ? fs.readdirSync(path.join(dir, d)).map((f) => `${d}/${f}`) : [])).sort();
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let bad = 0;
  const plan = {};
  for (const skill of fs.readdirSync(SKILLS).sort()) {
    const dir = path.join(SKILLS, skill);
    const mdPath = path.join(dir, "SKILL.md");
    if (!fs.existsSync(mdPath)) continue;
    const { need, missing } = filesFor(fs.readFileSync(mdPath, "utf8"));
    plan[skill] = need;
    for (const m of missing) { bad++; console.error(`${skill}: refers to ${m}, which is not in engine/`); }
    if (list) continue;
    if (check) {
      const have = walk(dir);
      const same = have.length === need.length && need.every((f, i) => have[i] === f && fs.readFileSync(path.join(ENGINE, f)).equals(fs.readFileSync(path.join(dir, f))));
      if (!same) { bad++; console.error(`out of sync: skills/${skill}`); }
      continue;
    }
    for (const d of DIRS) fs.rmSync(path.join(dir, d), { recursive: true, force: true });
    for (const f of need) {
      fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true });
      fs.copyFileSync(path.join(ENGINE, f), path.join(dir, f));
      if (f.endsWith(".mjs")) fs.chmodSync(path.join(dir, f), 0o755);
    }
  }
  if (list) console.log(JSON.stringify(plan, null, 2));
  else if (check && !bad) console.log("all skills in sync with engine/");
  else if (!check) console.log(Object.entries(plan).map(([s, f]) => `${s}: ${f.length} files`).join("\n"));
  if (bad) { if (check) console.error("Run: node scripts/sync-engine.mjs"); process.exit(1); }
}
