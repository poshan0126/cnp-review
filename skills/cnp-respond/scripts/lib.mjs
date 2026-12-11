// Shared helpers for cnp-review scripts. Zero dependencies, Node 18+.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export const SEVERITIES = ["critical", "high", "medium", "low", "info"];
export const CONFIDENCE = [0, 25, 50, 75, 100];
export const DOMAINS = ["review", "security", "bugs", "tests", "simplify"];
export const STATUSES = ["confirmed", "needs_validation", "unclear", "rejected"];

/**
 * Parse --key value and --flag arguments. Repeated keys become arrays.
 * Pass `known` to reject any other flag: a mistyped flag that is silently ignored
 * makes a script do something the caller did not ask for.
 */
export function parseArgs(argv, known) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith("--")) { out._.push(a); continue; }
    const eq = a.indexOf("=");
    let key, val;
    if (eq > -1) { key = a.slice(2, eq); val = a.slice(eq + 1); }
    else {
      key = a.slice(2);
      const next = argv[i + 1];
      if (next !== undefined && !next.startsWith("--")) { val = next; i++; } else val = true;
    }
    if (known && !known.includes(key)) {
      process.stderr.write(`Error: unknown flag --${key}. Valid flags: ${known.map((k) => `--${k}`).join(", ")}. Run with --help for usage.\n`);
      process.exit(2);
    }
    if (key in out) out[key] = [].concat(out[key], val); else out[key] = val;
  }
  return out;
}

// A full `git diff` of a large monorepo change can pass 100 MB; Node's 1 MB default
// would truncate it and the packet would silently miss files.
const MAX_OUTPUT_BYTES = 256 * 1024 * 1024;
// Git on a large repository answers in seconds. Two minutes covers a cold cache or a
// slow disk; past that the command is stuck and waiting longer will not help.
const DEFAULT_TIMEOUT_MS = 120000;

/** Run a command without a shell. Returns { status, stdout, stderr }. */
export function run(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, {
    encoding: "utf8",
    maxBuffer: MAX_OUTPUT_BYTES,
    timeout: opts.timeout ?? DEFAULT_TIMEOUT_MS,
    cwd: opts.cwd,
    input: opts.input,
    env: opts.env ?? process.env,
  });
  return { status: r.status, stdout: r.stdout ?? "", stderr: r.stderr ?? "", error: r.error, signal: r.signal };
}

export function git(args, opts = {}) {
  const r = run("git", args, opts);
  if (r.status !== 0 && !opts.allowFail) {
    const why = r.stderr.trim() || r.error?.message || "no output";
    if (r.error?.code === "ENOENT") throw new Error("git is not installed or not on PATH. Install git and run again.");
    if (/not a git repository/i.test(why)) throw new Error(`${opts.cwd || process.cwd()} is not a git repository. Run from the repository root or pass --repo DIR.`);
    throw new Error(`git ${args.join(" ")} failed: ${why}`);
  }
  return r.stdout;
}

/**
 * The repository a script works on: --repo if given, else the git repository that holds
 * the current directory. Agents differ in where they run a skill's scripts from. Some stay
 * in the project root, some change into a subfolder, some into the skill folder itself.
 * Resolving to the git top level gives the same paths in every case. A folder that is not
 * a git repository is returned unchanged, and the caller reports the error if it needs git.
 */
export function resolveRepo(repoArg) {
  const start = path.resolve(repoArg || process.cwd());
  const r = run("git", ["rev-parse", "--show-toplevel"], { cwd: start });
  const top = r.status === 0 ? r.stdout.trim() : "";
  return top ? path.resolve(top) : start;
}

/**
 * Resolve the path flags in `args` against the repository root, so `.cnp/runs/x` names the
 * same folder whether the script was started in the root, a subfolder or the skill folder.
 * Absolute paths are left alone.
 */
export function pathsFromRepo(args, keys, root = resolveRepo(args.repo), positional = false) {
  const fix = (p) => (typeof p === "string" && !path.isAbsolute(p) ? path.resolve(root, p) : p);
  for (const k of keys) if (args[k] !== undefined) args[k] = Array.isArray(args[k]) ? args[k].map(fix) : fix(args[k]);
  if (positional) args._ = args._.map((p, i) => (i === 0 ? p : fix(p)));
  return root;
}

export function readJson(file) {
  let text;
  try { text = fs.readFileSync(file, "utf8"); } catch (e) {
    throw new Error(e.code === "ENOENT" ? `${file} does not exist. Check the path, or run the step that writes it first.` : `cannot read ${file}: ${e.message}`);
  }
  try { return JSON.parse(text); } catch (e) {
    throw new Error(`${file} is not valid JSON (${e.message}). Rewrite the file as JSON only, with no text around it.`);
  }
}

// A script that dies with a stack trace tells the calling agent nothing it can act on.
// Print one line that says what is wrong, and exit 2 (did not run).
process.on("uncaughtException", (e) => {
  process.stderr.write(`Error: ${e?.message || e}\n`);
  process.exit(2);
});

export function writeJson(file, data) {
  fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(data, null, 2) + "\n");
}

export function sha(text, len = 12) {
  return createHash("sha256").update(text).digest("hex").slice(0, len);
}

export const FINGERPRINT_RE = /^[A-Za-z0-9][A-Za-z0-9._:/@+-]*$/;

/** Fallback fingerprint when an agent did not supply one: category + file + normalized title. */
export function fallbackFingerprint(f) {
  const norm = (s) => String(s ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const file = String(f.file ?? "unknown").replace(/[^A-Za-z0-9._/@+-]/g, "_");
  return `${norm(f.category || f.domain || "finding")}:${file}:${sha(norm(f.title), 8)}`;
}

export function die(msg, code = 2) {
  process.stderr.write(`Error: ${msg}\n`);
  process.exit(code);
}

/**
 * Folders where agents keep installed skills and their own config. Files there that git
 * does not track are tooling the user installed, not work to review.
 */
export const AGENT_DIR_RE = /^(\.agents?|\.claude|\.codex|\.cursor|\.gemini|\.kiro|\.opencode|\.windsurf|\.roo|\.qwen|\.junie|\.goose|\.kilo|\.factory|\.cnp)\//;

/** Classify a path. Used by repo-map and gate-integrity. */
export function isTestPath(p) {
  return /(^|\/)(tests?|spec|__tests__|e2e|testdata|fixtures?)\//i.test(p) ||
    /(^|\/)test_[^/]+\.py$/.test(p) ||
    /_test\.(go|py|rb|exs|rs)$/.test(p) ||
    /\.(test|spec)\.[cm]?[jt]sx?$/.test(p) ||
    /_spec\.rb$/.test(p) ||
    /Tests?\.(java|kt|cs|swift)$/.test(p);
}

export function isSnapshotPath(p) {
  return /(^|\/)__snapshots__\//.test(p) || /\.snap$/.test(p) || /(^|\/)(golden|goldens|testdata\/golden)\//i.test(p);
}

/** Print usage and exit 0 when --help or -h is present. Call first in every script. */
export function help(text) {
  if (process.argv.includes("--help") || process.argv.includes("-h")) {
    process.stdout.write(text.trim() + "\n");
    process.exit(0);
  }
}

// Secret shapes: provider key formats first, then generic assignments. Used to redact report text
// and to produce leads. Each entry: [id, regex]. Group 1, when present, is the secret itself.
export const SECRET_PATTERNS = [
  ["aws-access-key", /\b(A(?:KIA|SIA)[0-9A-Z]{16})\b/g],
  ["github-token", /\b((?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{50,})\b/g],
  ["slack-token", /\b(xox[baprs]-[A-Za-z0-9-]{10,})\b/g],
  ["stripe-live-key", /\b((?:sk|rk)_live_[A-Za-z0-9]{16,})\b/g],
  ["google-api-key", /\b(AIza[0-9A-Za-z_-]{35})\b/g],
  ["anthropic-key", /\b(sk-ant-[A-Za-z0-9_-]{20,})\b/g],
  ["openai-key", /\b(sk-(?:proj-)?[A-Za-z0-9_-]{32,})\b/g],
  ["private-key", /(-----BEGIN (?:RSA |EC |DSA |OPENSSH |PGP )?PRIVATE KEY-----)/g],
  ["jwt", /\b(eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,})\b/g],
  ["assigned-secret", /(?:secret|token|passwd|password|api[_-]?key|private[_-]?key)["']?\s*[:=]\s*["']([^"'\s${}<>]{12,})["']/gi],
];
const PLACEHOLDER = /^(x+|\*+|changeme|change-me|example|placeholder|your[-_].*|test.*|dummy.*|fake.*|none|null|todo|secret|password|<.*>)$/i;

/** Keep the first 4 and last 2 characters of a secret. */
export function mask(s) {
  return s.length <= 8 ? "[REDACTED]" : `${s.slice(0, 4)}...${s.slice(-2)} [REDACTED]`;
}

/** Replace every secret-shaped substring in text. */
export function redact(text) {
  let out = String(text ?? "");
  for (const [, re] of SECRET_PATTERNS) {
    out = out.replace(new RegExp(re.source, re.flags), (m, g1) => (g1 && !PLACEHOLDER.test(g1) ? m.replace(g1, mask(g1)) : m));
  }
  return out;
}

export function isPlaceholderSecret(s) { return PLACEHOLDER.test(s); }
