#!/usr/bin/env node
// Check every skill against the Agent Skills specification and this repo's writing rules.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { mentions, filesFor } from "./sync-engine.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SKILLS = path.join(ROOT, "skills");
const ENGINE = path.join(ROOT, "engine");

if (process.argv.includes("--help")) {
  console.log(`Usage: node scripts/lint-skills.mjs

Checks, per skill:
  frontmatter   only name, description, license, compatibility, metadata, allowed-tools
  name          1-64 chars, a-z 0-9 hyphen, no leading, trailing or double hyphen, equals the folder name
  description   1-1024 chars, third person, says when to use the skill
  body          under 500 lines; no host-specific variables
  references    every file exists; every reference file is linked directly from SKILL.md
  long files    a reference over 100 lines has a "## Contents" section
  sections      a Gotchas section; a Scripts section that lists every bundled script
  wording       no em dashes, no filler words, no all-caps directives
  portability   size limits of other agents, short descriptions with a "Not for" clause, YAML-safe
                values, linked references, no single-agent tool names, agents/openai.yaml

Exit codes: 0 clean, 1 problems found.`);
  process.exit(0);
}

const ALLOWED = new Set(["name", "description", "license", "compatibility", "metadata", "allowed-tools"]);
const FILLER = /\b(actually|basically|simply|just|really|very|quite|carefully|obviously|clearly|of course|in order to|make sure|please note|it is important to|keep in mind|needless to say)\b/i;
const problems = [];
const add = (where, msg) => problems.push(`${where}: ${msg}`);

function frontmatter(text) {
  const m = text.match(/^---\n([\s\S]*?)\n---\n/);
  if (!m) return null;
  const out = {};
  let parent = null;
  for (const line of m[1].split("\n")) {
    const top = line.match(/^([A-Za-z-]+):\s*(.*)$/);
    const sub = line.match(/^\s+([A-Za-z-]+):\s*(.*)$/);
    if (top) { parent = top[1]; out[parent] = top[2] === "" ? {} : top[2].replace(/^"(.*)"$/, "$1"); }
    else if (sub && parent && typeof out[parent] === "object") out[parent][sub[1]] = sub[2].replace(/^"(.*)"$/, "$1");
    else if (line.trim()) return { __error: `cannot parse line: ${line}` };
  }
  return { fields: out, body: text.slice(m[0].length) };
}

function wording(where, text) {
  text.split("\n").forEach((line, i) => {
    if (line.includes("—")) add(`${where}:${i + 1}`, "em dash");
    const prose = line.replace(/`[^`]*`/g, "").replace(/"[^"]*"/g, "");
    const f = prose.match(FILLER);
    if (f && !line.startsWith(">") && !line.trim().startsWith("#!")) add(`${where}:${i + 1}`, `filler "${f[0]}"`);
  });
}

const names = [];
for (const skill of fs.readdirSync(SKILLS).sort()) {
  const dir = path.join(SKILLS, skill);
  const mdPath = path.join(dir, "SKILL.md");
  if (!fs.existsSync(mdPath)) { add(skill, "no SKILL.md"); continue; }
  const text = fs.readFileSync(mdPath, "utf8");
  const fm = frontmatter(text);
  if (!fm || fm.__error) { add(skill, fm ? fm.__error : "no YAML frontmatter"); continue; }
  const { fields, body } = fm;
  for (const k of Object.keys(fields)) if (!ALLOWED.has(k)) add(skill, `frontmatter key "${k}" is not in the specification`);
  const name = fields.name || "";
  names.push(name);
  if (name !== skill) add(skill, `name "${name}" does not match the folder`);
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(name) || name.length > 64) add(skill, "name breaks the naming rules");
  if (/claude|anthropic/.test(name)) add(skill, "name contains a reserved word");
  const desc = typeof fields.description === "string" ? fields.description : "";
  if (!desc || desc.length > 1024) add(skill, `description is ${desc.length} characters (1 to 1024 allowed)`);
  if (!/\bUse (when|after|before)\b/.test(desc)) add(skill, "description does not say when to use the skill");
  if (/\b(I|you|your|we)\b/.test(desc)) add(skill, "description is not in the third person");
  if (/[<>]/.test(desc)) add(skill, "description contains angle brackets");
  if (fields.compatibility && String(fields.compatibility).length > 500) add(skill, "compatibility is over 500 characters");
  if (fields.metadata && Object.values(fields.metadata).some((v) => typeof v !== "string")) add(skill, "metadata values must be strings");
  const lines = text.split("\n").length;
  if (lines >= 500) add(skill, `SKILL.md has ${lines} lines (limit 500)`);
  if (/SKILL_DIR|\$\{?CLAUDE_|\$ARGUMENTS/.test(body)) add(skill, "host-specific variable in the body");
  wording(`${skill}/SKILL.md`, body);
  wording(`${skill} description`, desc);

  const direct = mentions(text);
  const { need, missing } = filesFor(text);
  for (const m of missing) add(skill, `refers to ${m}, which does not exist`);
  // Limits below come from agents other than Claude. Each one is the strictest published value.
  // Antigravity preloads at most 24,000 bytes of a SKILL.md body and cuts the rest from the bottom.
  if (Buffer.byteLength(text) > 24000) add(skill, `SKILL.md is ${Buffer.byteLength(text)} bytes (Antigravity cuts bodies past 24,000)`);
  // Codex shortens descriptions when the skills list passes 2% of context (8,000 characters when the
  // window is unknown), and Antigravity evicts the largest entries first. Keep each one short.
  if (desc.length > 450) add(skill, `description is ${desc.length} characters (project limit 450, so 13 skills fit a shared listing budget)`);
  if (skill !== "cnp-setup" && !/\bNot for\b/.test(desc)) add(skill, 'description has no "Not for ..." clause naming the skill to use instead');
  // Unquoted ": " or " #" in a YAML value breaks strict parsers; some agents then drop the skill.
  for (const [k, v] of Object.entries(fields)) for (const val of typeof v === "object" ? Object.values(v) : [v]) if (/: | #/.test(String(val))) add(skill, `frontmatter ${k} contains ": " or " #"`);
  if (/\b(AskUserQuestion|TodoWrite|Task tool|activate_skill|invoke_agent|spawn_agent|\$ARGUMENTS|[A-Z]+_SKILL_DIR)\b/.test(body)) add(skill, "names a tool or variable that exists in one agent only");
  for (const f of direct) if (f.startsWith("references/") && !text.includes(`](${f})`)) add(skill, `${f} is not a Markdown link (VS Code and the specification document links for bundled files)`);
  for (const extra of ["README.md", "CHANGELOG.md", "INSTALL.md", "QUICK_REFERENCE.md"]) if (fs.existsSync(path.join(dir, extra))) add(skill, `${extra} does not belong in a skill folder`);
  const ui = path.join(dir, "agents", "openai.yaml");
  if (!fs.existsSync(ui)) add(skill, "no agents/openai.yaml (Codex and ChatGPT display metadata)");
  else {
    const y = fs.readFileSync(ui, "utf8");
    const get = (k) => (y.match(new RegExp(`^  ${k}: "(.*)"$`, "m")) || [])[1];
    if (get("display_name") !== skill) add(skill, "agents/openai.yaml display_name must be the skill name, lowercase with hyphens");
    const sd = get("short_description") || "";
    if (sd.length < 25 || sd.length > 64) add(skill, `agents/openai.yaml short_description is ${sd.length} characters (25 to 64)`);
    if (!(get("default_prompt") || "").includes(`$${skill}`)) add(skill, "agents/openai.yaml default_prompt must mention $" + skill);
  }
  if (!/^## Gotchas$/m.test(body)) add(skill, 'no "## Gotchas" section');
  if (need.some((f) => f.startsWith("scripts/")) && !/^## Scripts$/m.test(body) && need.some((f) => f.startsWith("scripts/") && direct.has(f))) add(skill, 'uses scripts and has no "## Scripts" section');
  if (/^## (When to use|Trigger)/im.test(body)) add(skill, "when-to-use guidance belongs in the description, not the body");
  if (/\b(ALWAYS|NEVER|MUST)\b/.test(body)) add(skill, "all-caps directive: give the reason instead");
  if (desc.includes(": ")) add(skill, 'description contains ": ", which breaks unquoted YAML');
  for (const f of need) {
    if (f.startsWith("scripts/") && f !== "scripts/lib.mjs" && !direct.has(f)) add(skill, `${f} is copied and not listed in SKILL.md`);
    if (!fs.existsSync(path.join(dir, f))) add(skill, `${f} is not copied into the skill (run sync)`);
    if (f.startsWith("references/") && !direct.has(f)) add(skill, `${f} is reached only through another reference; link it from SKILL.md`);
  }
}
if (new Set(names).size !== names.length) add("skills", "duplicate skill names");
const totalDesc = fs.readdirSync(SKILLS).reduce((n, d) => n + ((frontmatter(fs.readFileSync(path.join(SKILLS, d, "SKILL.md"), "utf8"))?.fields?.description || "").length), 0);
if (totalDesc > 6000) add("skills", `descriptions total ${totalDesc} characters (keep under 6,000 so names, paths and other skills fit an 8,000-character listing)`);

for (const f of fs.readdirSync(path.join(ENGINE, "references")).sort()) {
  const text = fs.readFileSync(path.join(ENGINE, "references", f), "utf8");
  const lines = text.split("\n").length;
  // Antigravity returns at most 800 lines or 45 KiB per file read.
  if (lines > 800 || Buffer.byteLength(text) > 46080) add(`engine/references/${f}`, "over 800 lines or 45 KiB: split it");
  if (/\b(AskUserQuestion|TodoWrite|Task tool|activate_skill|invoke_agent|spawn_agent|\$ARGUMENTS|[A-Z]+_SKILL_DIR)\b/.test(text)) add(`engine/references/${f}`, "names a tool or variable that exists in one agent only");
  if (lines > 100 && !/^## Contents$/m.test(text)) add(`engine/references/${f}`, `${lines} lines and no "## Contents" section`);
  if (/SKILL_DIR|cnp-[a-z-]+\/|\.\.\//.test(text.replace(/\.cnp\//g, "").replace(/cnp-scan-pr\/scripts/g, ""))) add(`engine/references/${f}`, "points outside the skill folder");
  wording(`engine/references/${f}`, text);
}

if (problems.length) { console.error(problems.join("\n")); console.error(`\n${problems.length} problem(s)`); process.exit(1); }
console.log(`${names.length} skills and ${fs.readdirSync(path.join(ENGINE, "references")).length} references pass`);
