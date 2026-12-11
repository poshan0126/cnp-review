#!/usr/bin/env node
// Coverage ledger for full scans: record what each unit pass covered, and show what is left.
// The ledger is what lets a stopped scan resume and what stops a partial scan claiming to be complete.
import path from "node:path";
import { parseArgs, help, readJson, writeJson, DOMAINS, pathsFromRepo } from "./lib.mjs";

help(`
Usage:
  node scripts/ledger.mjs set --scan DIR --unit ID --domain NAME --status STATUS [--reason TEXT] [--findings N]
  node scripts/ledger.mjs status --scan DIR [--domains a,b]

  set      Record one unit pass. STATUS: covered, partial, blocked, skipped. partial, blocked
           and skipped need --reason.
  status   Print counts and the next pending units (highest risk first) as JSON.
           Use it to resume a stopped scan: pending units are the work left.
  --domains  Limit status to these domains (default: all five)

Exit codes: 0 done, 2 bad arguments, 3 status found pending or blocked units.
`);

const args = parseArgs(process.argv.slice(2), ["domain", "domains", "findings", "reason", "scan", "status", "unit", "help"]);
  pathsFromRepo(args, ["scan"]);
const [cmd] = args._;
const die = (m) => { process.stderr.write(`Error: ${m}\n`); process.exit(2); };
if (!args.scan) die("--scan DIR is required. Run with --help for usage.");
const file = path.join(args.scan, "ledger.json");
let ledger, units;
try { ledger = readJson(file); units = readJson(path.join(args.scan, "units.json")).units; } catch (e) { die(`cannot read ledger or units in ${args.scan}: ${e.message}`); }

if (cmd === "set") {
  const STATUS = ["covered", "partial", "blocked", "skipped"];
  if (!ledger.units[args.unit]) die(`unknown unit "${args.unit}". Units: ${Object.keys(ledger.units).slice(0, 8).join(", ")}...`);
  if (!DOMAINS.includes(args.domain)) die(`--domain must be one of: ${DOMAINS.join(", ")}. Received: "${args.domain}"`);
  if (!STATUS.includes(args.status)) die(`--status must be one of: ${STATUS.join(", ")}. Received: "${args.status}"`);
  if (args.status !== "covered" && !args.reason) die(`--status ${args.status} needs --reason`);
  ledger.units[args.unit][args.domain] = { status: args.status, ...(args.reason ? { reason: String(args.reason) } : {}), ...(args.findings !== undefined ? { findings: Number(args.findings) } : {}), at: new Date().toISOString() };
  writeJson(file, ledger);
  process.stdout.write(`${args.unit} ${args.domain}: ${args.status}\n`);
} else if (cmd === "status") {
  const domains = args.domains ? String(args.domains).split(",") : DOMAINS;
  const counts = { covered: 0, partial: 0, blocked: 0, skipped: 0, pending: 0 };
  const pending = [];
  for (const u of units) for (const d of domains) {
    const s = ledger.units[u.id]?.[d]?.status || "pending";
    counts[s]++;
    if (s === "pending") pending.push({ unit: u.id, domain: d, risk: u.risk, files: u.files.length });
  }
  process.stdout.write(JSON.stringify({ counts, next: pending.slice(0, 20), pendingTotal: pending.length }, null, 2) + "\n");
  process.exit(counts.pending || counts.blocked ? 3 : 0);
} else die('first argument must be "set" or "status". Run with --help for usage.');
