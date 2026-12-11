#!/usr/bin/env node
// Validate and merge findings.
//   findings.mjs validate <file.json>...       exit 0 valid, 1 invalid, 2 unreadable
//   findings.mjs merge --out merged.json <file.json>...
// A findings file is a JSON array of findings, or { "findings": [...] }.
// Merge is lossless: findings sharing a fingerprint become one record that keeps every
// location, source and piece of evidence. Two or more independent sources raise
// confidence by one anchor (never above 100). Nothing is dropped.
import { pathToFileURL } from "node:url";
import { help, parseArgs, readJson, writeJson, SEVERITIES, CONFIDENCE, DOMAINS, STATUSES, FINGERPRINT_RE, fallbackFingerprint, pathsFromRepo } from "./lib.mjs";

const USAGE = `
Usage:
  node scripts/findings.mjs validate FILE...
  node scripts/findings.mjs merge --out FILE FILE...

  validate   Check each findings file against the finding format. Errors name the finding and the rule.
  merge      Join findings by fingerprint (root cause). Nothing is dropped: locations, sources and
             evidence are kept. Two or more independent sources raise confidence one anchor.

A findings file is a JSON array, or { "findings": [...] }.
Exit codes: 0 valid or merged, 1 validation errors, 2 unreadable file or bad arguments.
`;

export function loadFindings(file) {
  const data = readJson(file);
  const list = Array.isArray(data) ? data : data.findings;
  if (!Array.isArray(list)) throw new Error(`${file}: expected an array or { findings: [] }`);
  return list;
}

export function validateFinding(f, i = 0) {
  const errs = [];
  const at = (m) => errs.push(`finding[${i}]${f?.title ? ` "${String(f.title).slice(0, 50)}"` : ""}: ${m}`);
  if (typeof f !== "object" || f === null) { at("not an object"); return errs; }
  const allowed = { domain: DOMAINS, severity: SEVERITIES, confidence: CONFIDENCE, status: STATUSES };
  for (const k of ["title", "domain", "severity", "confidence", "status", "file", "evidence"]) {
    if (f[k] === undefined) at(`missing ${k}${allowed[k] ? ` (one of ${allowed[k].join(", ")})` : k === "evidence" ? " (an array of { file, line, quote })" : ""}`);
  }
  if (f.domain !== undefined && !DOMAINS.includes(f.domain)) at(`domain must be one of ${DOMAINS.join(", ")}`);
  if (f.severity !== undefined && !SEVERITIES.includes(f.severity)) at(`severity must be one of ${SEVERITIES.join(", ")}`);
  if (f.confidence !== undefined && !CONFIDENCE.includes(f.confidence)) at(`confidence must be one of ${CONFIDENCE.join(", ")} (anchors only)`);
  if (f.status !== undefined && !STATUSES.includes(f.status)) at(`status must be one of ${STATUSES.join(", ")}`);
  if (f.fix_class !== undefined && !["auto", "manual", "advisory"].includes(f.fix_class)) at("fix_class must be auto, manual or advisory");
  if (f.line !== undefined && !(Number.isInteger(f.line) && f.line > 0)) at("line must be a positive integer");
  if (f.fingerprint !== undefined && !FINGERPRINT_RE.test(f.fingerprint)) at("fingerprint may contain only letters, digits and . _ : / @ + - (format: category:file:symbol)");
  if (f.fingerprint && /(:\d+|[#:]L\d+(-L?\d+)?)$/.test(f.fingerprint)) at("fingerprint must not end in a line number: lines move and the same defect would stop matching. Use category:file:symbol");
  if (f.evidence !== undefined) {
    if (!Array.isArray(f.evidence) || f.evidence.length === 0) at("evidence must be a non-empty array");
    else f.evidence.forEach((e, j) => {
      if (typeof e !== "object" || !e.file || !e.quote) at(`evidence[${j}] needs file and quote`);
      if (e.line !== undefined && !(Number.isInteger(e.line) && e.line > 0)) at(`evidence[${j}].line must be a positive integer`);
    });
  }
  // Three characters is the shortest quote that can identify a line ("x++" does, "}" does not).
  if (f.confidence >= 75 && Array.isArray(f.evidence) && !f.evidence.some((e) => e.quote && String(e.quote).trim().length >= 3)) {
    at("confidence 75 or 100 needs a quote copied from the file in evidence. Add the quote, or lower confidence to 50");
  }
  if (f.status === "needs_validation" && !(Array.isArray(f.blockers) && f.blockers.length)) at("needs_validation needs blockers: an array naming each fact outside the repository that would settle it");
  if (f.status === "confirmed" && f.domain === "security" && !f.scenario) at("confirmed security findings need a scenario (who, input, control, boundary, result)");
  return errs;
}

const SEV_RANK = Object.fromEntries(SEVERITIES.map((s, i) => [s, i]));
const STATUS_RANK = { confirmed: 0, unclear: 1, needs_validation: 2, rejected: 3 };

export function merge(lists) {
  const byFp = new Map();
  for (const f of lists.flat()) {
    const fp = f.fingerprint && FINGERPRINT_RE.test(f.fingerprint) ? f.fingerprint : fallbackFingerprint(f);
    const src = [].concat(f.sources || f.source || []).map(String);
    if (!byFp.has(fp)) {
      byFp.set(fp, { ...f, fingerprint: fp, sources: [...new Set(src)], domains: [f.domain], locations: [{ file: f.file, line: f.line }], evidence: [...(f.evidence || [])] });
      continue;
    }
    const m = byFp.get(fp);
    if (SEV_RANK[f.severity] < SEV_RANK[m.severity]) { m.severity = f.severity; m.title = f.title; if (f.scenario) m.scenario = f.scenario; if (f.fix) m.fix = f.fix; }
    if ((STATUS_RANK[f.status] ?? 9) < (STATUS_RANK[m.status] ?? 9)) m.status = f.status;
    if (f.confidence > m.confidence) m.confidence = f.confidence;
    m.sources = [...new Set([...m.sources, ...src])];
    if (!m.domains.includes(f.domain)) m.domains.push(f.domain);
    const key = (l) => `${l.file}:${l.line}`;
    if (!m.locations.some((l) => key(l) === key(f))) m.locations.push({ file: f.file, line: f.line });
    for (const e of f.evidence || []) if (!m.evidence.some((x) => x.file === e.file && x.line === e.line && x.quote === e.quote)) m.evidence.push(e);
    for (const k of ["scenario", "fix", "category"]) if (!m[k] && f[k]) m[k] = f[k];
    m.duplicates = (m.duplicates || 0) + 1;
  }
  const out = [...byFp.values()];
  for (const m of out) {
    if (m.sources.length >= 2 && m.status !== "rejected") {
      const i = CONFIDENCE.indexOf(m.confidence);
      if (i > -1 && i < CONFIDENCE.length - 1) { m.confidence = CONFIDENCE[i + 1]; m.agreement = true; }
    }
  }
  out.sort((a, b) => (STATUS_RANK[a.status] - STATUS_RANK[b.status]) || (SEV_RANK[a.severity] - SEV_RANK[b.severity]) || (b.confidence - a.confidence));
  out.forEach((f, i) => { f.id = `F${String(i + 1).padStart(3, "0")}`; });
  return out;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  help(USAGE);
  const args = parseArgs(process.argv.slice(2), ["out", "help"]);
  pathsFromRepo(args, ["out"], undefined, true);
  const [cmd, ...files] = args._;
  if (cmd === "validate") {
    let bad = 0;
    for (const file of files) {
      let list;
      try { list = loadFindings(file); } catch (e) { process.stderr.write(`${e.message}\n`); process.exit(2); }
      const errs = list.flatMap((f, i) => validateFinding(f, i));
      if (errs.length) { bad++; process.stderr.write(`${file}: ${errs.length} problem(s)\n  ${errs.join("\n  ")}\n`); }
      else process.stdout.write(`${file}: ${list.length} finding(s) valid\n`);
    }
    process.exit(bad ? 1 : 0);
  } else if (cmd === "merge") {
    if (!args.out) { process.stderr.write("merge needs --out <file>\n"); process.exit(2); }
    let lists;
    try { lists = files.map(loadFindings); } catch (e) { process.stderr.write(`${e.message}\n`); process.exit(2); }
    const merged = merge(lists);
    writeJson(args.out, { schema: "cnp.findings/1", merged: true, count: merged.length, findings: merged });
    const total = lists.reduce((s, l) => s + l.length, 0);
    process.stdout.write(`${total} findings in, ${merged.length} after merging by root cause\n`);
  } else {
    process.stderr.write("usage: findings.mjs validate <files...> | merge --out <file> <files...>\n");
    process.exit(2);
  }
}
