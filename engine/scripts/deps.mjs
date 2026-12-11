#!/usr/bin/env node
// Dependencies: list locked packages, find packages a change adds, and (opt-in, network)
// check that added packages exist on their registry and look up advisories on OSV.
import fs from "node:fs";
import path from "node:path";
import { parseArgs, help, readJson, writeJson, git, resolveRepo, pathsFromRepo } from "./lib.mjs";

help(`
Usage: node scripts/deps.mjs [--repo DIR] [--packet DIR] [--online] [--out FILE]

  --repo DIR     Repository root (default: current directory)
  --packet DIR   Also report packages the change adds (compares each manifest with its base version)
  --online       NETWORK. Sends package names and versions to the public registries and to
                 api.osv.dev. Ask the user first. Without it nothing leaves the machine.
  --out FILE     Write JSON to FILE; stdout then gets a one-line summary

Reads: package.json, package-lock.json, requirements*.txt, pyproject.toml, poetry.lock, uv.lock,
go.mod, Cargo.toml, Cargo.lock, Gemfile.lock.
Output: { packages: [...], added: [{ecosystem,name,spec,file,exists?,created?,note?}], advisories: [...] }
Registry lookups use fixed public URLs, so a project .npmrc or pip.conf cannot redirect them.
"unknown" means the lookup failed: never treat it as clean or as vulnerable.
Exit codes: 0 done, 2 bad arguments.
`);

const args = parseArgs(process.argv.slice(2), ["online", "out", "packet", "repo", "help"]);
const cwd = resolveRepo(args.repo);
pathsFromRepo(args, ["packet", "out"], cwd);

const MANIFEST = /(^|\/)(package\.json|package-lock\.json|requirements[^/]*\.txt|pyproject\.toml|poetry\.lock|uv\.lock|go\.mod|Cargo\.toml|Cargo\.lock|Gemfile\.lock)$/;
const SKIP = /(^|\/)(node_modules|vendor|\.venv|venv|dist|build|target|\.cnp)\//;

/** Parse one manifest or lockfile into [{ecosystem, name, version|spec, locked}] */
export function parseManifest(file, text) {
  const base = path.basename(file);
  const out = [];
  const add = (ecosystem, name, version, locked) => { if (name) out.push({ ecosystem, name, version: version || null, locked, file }); };
  try {
    if (base === "package-lock.json") {
      const j = JSON.parse(text);
      for (const [k, v] of Object.entries(j.packages || {})) {
        const i = k.lastIndexOf("node_modules/");
        if (i > -1 && v.version && !v.link) add("npm", k.slice(i + 13), v.version, true);
      }
    } else if (base === "package.json") {
      const j = JSON.parse(text);
      for (const sec of ["dependencies", "devDependencies", "optionalDependencies", "peerDependencies"]) for (const [n, spec] of Object.entries(j[sec] || {})) add("npm", n, String(spec), false);
    } else if (/^requirements.*\.txt$/.test(base)) {
      for (const raw of text.split("\n")) {
        const l = raw.split("#")[0].trim();
        if (!l || l.startsWith("-")) continue;
        const m = l.match(/^([A-Za-z0-9._-]+)(?:\[[^\]]*\])?\s*(?:(==)\s*([^\s;,]+)|([<>~!=].*))?/);
        if (m) add("PyPI", m[1].toLowerCase().replace(/[._]+/g, "-"), m[3] || m[4] || null, Boolean(m[2]));
      }
    } else if (base === "poetry.lock" || base === "uv.lock" || base === "Cargo.lock") {
      const eco = base === "Cargo.lock" ? "crates.io" : "PyPI";
      for (const block of text.split(/^\[\[package\]\]/m).slice(1)) {
        const n = block.match(/^name\s*=\s*"([^"]+)"/m), v = block.match(/^version\s*=\s*"([^"]+)"/m);
        if (n && v) add(eco, eco === "PyPI" ? n[1].toLowerCase().replace(/[._]+/g, "-") : n[1], v[1], true);
      }
    } else if (base === "pyproject.toml") {
      const sec = text.match(/^dependencies\s*=\s*\[([\s\S]*?)\]/m);
      for (const m of (sec ? sec[1] : "").matchAll(/["']([A-Za-z0-9._-]+)(?:\[[^\]]*\])?\s*([^"']*)["']/g)) add("PyPI", m[1].toLowerCase().replace(/[._]+/g, "-"), m[2].trim() || null, false);
      const poetry = text.match(/^\[tool\.poetry\.dependencies\]\n([\s\S]*?)(?=^\[|\Z)/m);
      for (const m of (poetry ? poetry[1] : "").matchAll(/^([A-Za-z0-9._-]+)\s*=\s*(.+)$/gm)) if (m[1] !== "python") add("PyPI", m[1].toLowerCase().replace(/[._]+/g, "-"), m[2].trim(), false);
    } else if (base === "go.mod") {
      for (const m of text.matchAll(/^\s*(?:require\s+)?([a-z0-9.-]+\.[a-z]{2,}\/[^\s]+)\s+(v[^\s]+)/gm)) add("Go", m[1], m[2], true);
    } else if (base === "Cargo.toml") {
      const sec = text.match(/^\[(?:dev-|build-)?dependencies\]\n([\s\S]*?)(?=^\[|\Z)/gm) || [];
      for (const s of sec) for (const m of s.matchAll(/^([A-Za-z0-9_-]+)\s*=\s*(.+)$/gm)) add("crates.io", m[1], m[2].trim(), false);
    } else if (base === "Gemfile.lock") {
      for (const m of text.matchAll(/^ {4}([A-Za-z0-9_.-]+) \(([^)]+)\)$/gm)) add("RubyGems", m[1], m[2], true);
    }
  } catch (e) {
    out.push({ ecosystem: "unknown", name: null, file, error: `could not parse: ${e.message}` });
  }
  return out;
}

async function getJson(url, init) {
  try {
    const r = await fetch(url, { ...init, signal: AbortSignal.timeout(15000), headers: { "user-agent": "cnp-review-deps", accept: "application/json", ...(init?.headers || {}) } });
    if (r.status === 404) return { status: 404 };
    if (!r.ok) return { status: r.status, error: `HTTP ${r.status}` };
    return { status: 200, body: await r.json() };
  } catch (e) { return { status: 0, error: e.message }; }
}

/** Does this package exist on its public registry, and since when? */
async function registryInfo(p) {
  const enc = encodeURIComponent(p.name);
  const urls = {
    npm: `https://registry.npmjs.org/${enc.replace(/^%40/, "@")}`,
    PyPI: `https://pypi.org/pypi/${enc}/json`,
    "crates.io": `https://crates.io/api/v1/crates/${enc}`,
    RubyGems: `https://rubygems.org/api/v1/gems/${enc}.json`,
    Go: `https://proxy.golang.org/${p.name.replace(/[A-Z]/g, (c) => "!" + c.toLowerCase())}/@v/list`,
  };
  if (!urls[p.ecosystem]) return { exists: "unknown", note: "no registry check for this ecosystem" };
  if (p.ecosystem === "Go") {
    try { const r = await fetch(urls.Go, { signal: AbortSignal.timeout(15000) }); return r.status === 200 ? { exists: true } : r.status === 404 || r.status === 410 ? { exists: false } : { exists: "unknown", note: `HTTP ${r.status}` }; }
    catch (e) { return { exists: "unknown", note: e.message }; }
  }
  const r = await getJson(urls[p.ecosystem]);
  if (r.status === 404) return { exists: false, note: "not on the public registry: private package, typo, or an invented name" };
  if (r.status !== 200) return { exists: "unknown", note: r.error };
  const b = r.body;
  const created = b.time?.created || b.crate?.created_at || b.created_at || (b.releases ? Object.values(b.releases).flat().map((x) => x.upload_time_iso_8601).filter(Boolean).sort()[0] : null) || null;
  const ageDays = created ? Math.floor((Date.now() - Date.parse(created)) / 86400000) : null;
  // 30 days: long enough for a malicious upload to be reported and pulled in most past incidents.
  return { exists: true, created, ageDays, note: ageDays !== null && ageDays < 30 ? "published under 30 days ago: check the author and repository" : undefined };
}

async function osv(packages) {
  const locked = packages.filter((p) => p.locked && p.version && p.ecosystem !== "unknown");
  const uniq = [...new Map(locked.map((p) => [`${p.ecosystem}|${p.name}|${p.version}`, p])).values()];
  const advisories = [];
  let failed = 0;
  for (let i = 0; i < uniq.length; i += 500) { // OSV accepts up to 1000 queries per batch
    const batch = uniq.slice(i, i + 500);
    const r = await getJson("https://api.osv.dev/v1/querybatch", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ queries: batch.map((p) => ({ package: { ecosystem: p.ecosystem, name: p.name }, version: p.version.replace(/^v(?=\d)/, p.ecosystem === "Go" ? "v" : "") })) }) });
    if (r.status !== 200) { failed += batch.length; continue; }
    r.body.results.forEach((res, j) => { for (const v of res.vulns || []) advisories.push({ ecosystem: batch[j].ecosystem, name: batch[j].name, version: batch[j].version, id: v.id, file: batch[j].file, url: `https://osv.dev/vulnerability/${v.id}` }); });
  }
  return { advisories, checked: uniq.length - failed, unknown: failed };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname);
if (isMain) {
  const files = git(["ls-files", "-z"], { cwd }).split("\0").filter((f) => f && MANIFEST.test(f) && !SKIP.test(f));
  const packages = files.flatMap((f) => { try { return parseManifest(f, fs.readFileSync(path.join(cwd, f), "utf8")); } catch { return []; } });
  const out = { schema: "cnp.deps/1", online: Boolean(args.online), manifests: files, packageCount: packages.filter((p) => p.name).length, parseErrors: packages.filter((p) => p.error), added: [], advisories: [], osv: null };

  if (args.packet) {
    let packet;
    try { packet = readJson(path.join(args.packet, "packet.json")); } catch (e) { process.stderr.write(`Error: cannot read ${args.packet}/packet.json: ${e.message}\n`); process.exit(2); }
    for (const f of packet.files.filter((x) => MANIFEST.test(x.path) && x.status !== "deleted")) {
      let now = "", before = "";
      try { now = /^[0-9a-f]{40}$/.test(String(packet.head)) ? git(["show", `${packet.head}:${f.path}`], { cwd, allowFail: true }) : fs.readFileSync(path.join(cwd, f.path), "utf8"); } catch {}
      if (packet.base) before = git(["show", `${packet.base}:${f.path}`], { cwd, allowFail: true });
      const old = new Set(parseManifest(f.path, before).map((p) => `${p.ecosystem}|${p.name}`));
      for (const p of parseManifest(f.path, now)) if (p.name && !old.has(`${p.ecosystem}|${p.name}`)) out.added.push({ ecosystem: p.ecosystem, name: p.name, spec: p.version, file: p.file });
    }
    out.added = [...new Map(out.added.map((p) => [`${p.ecosystem}|${p.name}`, p])).values()];
    out.lockfileOnly = packet.files.some((x) => /lock|go\.sum/.test(x.path)) && !packet.files.some((x) => /(package\.json|pyproject\.toml|requirements[^/]*\.txt|go\.mod|Cargo\.toml|Gemfile)$/.test(x.path));
  }

  if (args.online) {
    for (const p of out.added) Object.assign(p, await registryInfo(p));
    const r = await osv(packages);
    out.advisories = r.advisories;
    out.osv = { checked: r.checked, unknown: r.unknown };
  } else {
    out.note = "Offline: existence and advisories were not checked. Re-run with --online after the user agrees to send package names to the public registries and api.osv.dev.";
  }
  const summary = `${out.packageCount} package entries in ${files.length} manifest(s); ${out.added.length} added by the change; ${args.online ? `${out.advisories.length} advisories, ${out.added.filter((p) => p.exists === false).length} added package(s) missing from the registry` : "offline (no lookups)"}`;
  if (args.out) { writeJson(args.out, { ...out, packages: packages.filter((p) => p.name) }); process.stdout.write(summary + `; wrote ${args.out}\n`); }
  else process.stdout.write(JSON.stringify(out, null, 2) + "\n");
}
