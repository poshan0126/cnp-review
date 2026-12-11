#!/usr/bin/env node
// Second-opinion adapters: find installed coding-agent CLIs, check sign-in, and run one read-only.
//   agents.mjs detect [--host <name>]                      list installed CLIs as JSON
//   agents.mjs ping --agent <id> [--model <m>]             tiny prompt to check sign-in and quota
//   agents.mjs run --agent <id> --brief <file> --out <file> [--model <m>] [--timeout 900] [--patch <file>]
//   agents.mjs config get | config set --json '<config>' [--scope user|repo]
//
// Safety rules enforced here, not left to prompts:
//  - Every run happens in a temporary detached git worktree, so no agent can touch your checkout.
//    Uncommitted work is applied there from --patch when given.
//  - Read-only flags are added where the CLI has them. Bypass flags are refused outright.
//  - The prompt is a short instruction that points at a brief file; output goes to a file.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs, help, run, git, readJson, writeJson, die, resolveRepo, pathsFromRepo } from "./lib.mjs";

const USAGE = `
Usage:
  node scripts/agents.mjs detect [--host NAME]
  node scripts/agents.mjs ping --agent ID [--model M] [--timeout SECONDS]
  node scripts/agents.mjs run --agent ID --brief FILE --out FILE [--model M] [--patch FILE] [--timeout SECONDS]
  node scripts/agents.mjs config get
  node scripts/agents.mjs config set --json CONFIG [--scope user|repo]

  detect   List supported agent CLIs found on PATH, as JSON
  ping     Send a one-word prompt to check sign-in and quota
  run      Run one read-only review in a throwaway git worktree; the reply goes to --out
  config   Read or save the second-opinion configuration (no keys are stored)

Agent IDs: codex, claude, gemini, cursor, opencode, kilo, copilot, antigravity, qwen, kiro, droid, amp, pi, goose
Failure reasons in the JSON result: not_installed, not_signed_in, quota, model_unavailable, timeout, error
Exit codes: 0 done, 1 the agent failed or is not ready, 2 bad arguments.
`;

// Sources for these invocations: roborev's agent adapters and Trail of Bits' second-opinion
// references (checked against Codex CLI 0.154 and Gemini CLI 0.59, Sept 2026). Flags drift;
// `detect` re-checks each CLI's --help and marks unverified flags.
// `--version` and `--help` print and exit. Some CLIs check for updates first, so allow
// 15 seconds before treating the CLI as not usable.
const PROBE_TIMEOUT_MS = 15000;
export const ADAPTERS = {
  codex: {
    label: "Codex CLI", bins: ["codex"], readOnly: "sandbox",
    args: (p, m) => ["exec", "--sandbox", "read-only", "--ephemeral", "--skip-git-repo-check", ...(m ? ["-c", `model="${m}"`] : []), p],
    checkFlags: ["--sandbox", "--ephemeral"],
  },
  claude: {
    label: "Claude Code", bins: ["claude"], readOnly: "tool allowlist",
    args: (p, m) => ["-p", p, "--output-format", "text", "--permission-mode", "dontAsk", "--allowedTools", "Read,Glob,Grep", "--disallowedTools", "Edit,Write,NotebookEdit,Bash,WebFetch,WebSearch,mcp__*", ...(m ? ["--model", m] : [])],
    checkFlags: ["--allowedTools", "--disallowedTools", "--permission-mode"],
  },
  gemini: {
    label: "Gemini CLI", bins: ["gemini"], readOnly: "plan mode",
    args: (p, m) => ["--approval-mode", "plan", "--output-format", "text", ...(m ? ["-m", m] : []), "-p", p],
    checkFlags: ["--approval-mode", "--output-format"],
  },
  cursor: {
    label: "Cursor CLI", bins: ["cursor-agent", "agent"], readOnly: "plan mode",
    args: (p, m) => ["-p", "--mode", "plan", "--output-format", "text", ...(m ? ["--model", m] : []), p],
    checkFlags: ["--mode", "--output-format"],
  },
  opencode: {
    label: "OpenCode", bins: ["opencode"], readOnly: "plan agent",
    args: (p, m) => ["run", "--agent", "plan", ...(m ? ["--model", m] : []), p],
    checkFlags: ["--agent"],
  },
  kilo: {
    label: "Kilo Code CLI", bins: ["kilo"], readOnly: "plan agent",
    args: (p, m) => ["run", "--agent", "plan", ...(m ? ["--model", m] : []), p],
    checkFlags: ["--agent"],
  },
  copilot: {
    label: "GitHub Copilot CLI", bins: ["copilot"], readOnly: "worktree only",
    args: (p, m) => ["-p", p, "-s", ...(m ? ["--model", m] : [])],
    checkFlags: ["-p"],
  },
  antigravity: {
    label: "Antigravity CLI", bins: ["agy"], readOnly: "worktree only",
    args: (p, m) => ["--disable-slash-commands", "--output-format", "text", ...(m ? ["--model", m] : []), `-p=${p}`],
    checkFlags: ["--disable-slash-commands"],
  },
  qwen: {
    label: "Qwen Code", bins: ["qwen"], readOnly: "plan mode",
    args: (p, m) => ["--approval-mode", "plan", ...(m ? ["-m", m] : []), "-p", p],
    checkFlags: ["--approval-mode"],
  },
  kiro: {
    label: "Kiro CLI", bins: ["kiro-cli"], readOnly: "worktree only",
    args: (p) => ["chat", "--no-interactive", p],
    checkFlags: ["--no-interactive"],
  },
  droid: {
    label: "Factory Droid", bins: ["droid"], readOnly: "worktree only",
    args: (p, m) => ["exec", ...(m ? ["--model", m] : []), p],
    checkFlags: [],
  },
  amp: {
    label: "Amp", bins: ["amp"], readOnly: "worktree only",
    args: (p) => ["-x", p],
    checkFlags: ["-x"],
  },
  pi: {
    label: "Pi", bins: ["pi"], readOnly: "worktree only",
    args: (p, m) => ["-p", ...(m ? ["--model", m] : []), p],
    checkFlags: ["-p"],
  },
  goose: {
    label: "Goose", bins: ["goose"], readOnly: "worktree only",
    args: (p) => ["run", "--no-session", "-t", p],
    checkFlags: ["run"],
  },
};

// Never pass these. A config or model string containing one is rejected.
export const FORBIDDEN = /--dangerously|--yolo|--full-auto|--trust-all-tools|--allow-all-tools|bypassPermissions|--approval-mode[= ]yolo|--auto\b|--force\b|--no-sandbox|danger-full-access/i;

export function findBin(names, envPath = process.env.PATH || "") {
  const exts = process.platform === "win32" ? ["", ".exe", ".cmd", ".bat"] : [""];
  for (const name of names) {
    for (const dir of envPath.split(path.delimiter)) {
      if (!dir) continue;
      for (const ext of exts) {
        const p = path.join(dir, name + ext);
        try { if (fs.statSync(p).isFile()) return p; } catch {}
      }
    }
  }
  return null;
}

export function buildArgs(id, prompt, model) {
  const a = ADAPTERS[id];
  if (!a) throw new Error(`unknown agent '${id}'`);
  if (model && FORBIDDEN.test(model)) throw new Error("model string contains a forbidden flag");
  const argv = a.args(prompt, model);
  for (const x of argv) if (x !== prompt && FORBIDDEN.test(x)) throw new Error(`adapter for ${id} produced a forbidden flag: ${x}`);
  return argv;
}

export function detect({ host } = {}) {
  const found = [];
  for (const [id, a] of Object.entries(ADAPTERS)) {
    const bin = findBin(a.bins);
    if (!bin) continue;
    const v = run(bin, ["--version"], { timeout: PROBE_TIMEOUT_MS });
    const h = run(bin, ["--help"], { timeout: PROBE_TIMEOUT_MS });
    const help = `${h.stdout}\n${h.stderr}`;
    const missing = a.checkFlags.filter((f) => !help.includes(f));
    found.push({
      id, label: a.label, bin,
      version: (v.stdout || v.stderr).trim().split("\n")[0].slice(0, 80) || null,
      readOnly: a.readOnly,
      flagsVerified: missing.length === 0,
      missingFlags: missing,
      isHost: host ? host.toLowerCase().includes(id) : false,
    });
  }
  return found;
}

function configPaths(cwd) {
  const user = path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), ".config"), "cnp-review", "config.json");
  const repo = path.join(cwd, ".cnp", "config.json");
  return { user, repo };
}

export function loadConfig(cwd = process.cwd()) {
  const { user, repo } = configPaths(cwd);
  let cfg = {};
  for (const p of [user, repo]) if (fs.existsSync(p)) cfg = { ...cfg, ...readJson(p), _from: p };
  return cfg;
}

export function validateConfig(cfg) {
  const errs = [];
  const so = cfg.secondOpinion;
  if (!so) return errs;
  if (!["always", "high-only", "on-demand", "off"].includes(so.when)) errs.push("secondOpinion.when must be always, high-only, on-demand or off");
  if (!Array.isArray(so.agents)) errs.push("secondOpinion.agents must be an array");
  else for (const a of so.agents) {
    if (!ADAPTERS[a.id]) errs.push(`unknown agent id '${a.id}'`);
    if (a.model && FORBIDDEN.test(a.model)) errs.push(`model for ${a.id} contains a forbidden flag`);
  }
  if (JSON.stringify(cfg).match(/(api[_-]?key|token|secret)"\s*:\s*"[^"]{8,}/i)) errs.push("config must not contain keys or tokens");
  return errs;
}

/** Make a throwaway detached worktree at HEAD and apply a patch of uncommitted work if given. */
function makeWorktree(cwd, patchFile) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cnp-wt-"));
  git(["worktree", "add", "--detach", dir, "HEAD"], { cwd });
  if (patchFile && fs.existsSync(patchFile) && fs.statSync(patchFile).size > 0) {
    const r = run("git", ["apply", "--whitespace=nowarn", path.resolve(patchFile)], { cwd: dir });
    if (r.status !== 0) process.stderr.write(`cnp: could not apply the patch in the worktree (${r.stderr.trim().slice(0, 200)}); the second opinion sees HEAD plus the brief only\n`);
  }
  return dir;
}

function removeWorktree(cwd, dir) {
  run("git", ["worktree", "remove", "--force", dir], { cwd });
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch {}
}

// 15 minutes: a second model reading a large change finishes in 2 to 10. Past 15 it is
// stuck on a prompt or a quota retry, and the review should continue without it.
export function runAgent({ id, model, brief, out, timeout = 900, cwd = process.cwd(), patch }) {
  const a = ADAPTERS[id];
  if (!a) throw new Error(`unknown agent '${id}'`);
  const bin = findBin(a.bins);
  if (!bin) return { ok: false, reason: "not_installed" };
  const wt = makeWorktree(cwd, patch);
  try {
    const briefInTree = path.join(wt, ".cnp-brief.md");
    fs.copyFileSync(brief, briefInTree);
    const prompt = "You are giving an independent, read-only second opinion. Read the file .cnp-brief.md in the current directory and follow it exactly. Do not modify any file. Return only the findings in the format the brief asks for.";
    const argv = buildArgs(id, prompt, model);
    const started = Date.now();
    const r = run(bin, argv, { cwd: wt, timeout: timeout * 1000, env: { ...process.env, CI: "1", NO_COLOR: "1" } });
    const text = `${r.stdout}`.trim();
    fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
    fs.writeFileSync(out, text + "\n");
    const changed = run("git", ["status", "--porcelain"], { cwd: wt }).stdout.split("\n").filter((l) => l && !l.includes(".cnp-brief.md"));
    const reason = r.signal === "SIGTERM" ? "timeout" : r.status !== 0 ? classifyError(`${r.stderr}\n${r.stdout}`) : null;
    return { ok: r.status === 0, reason, seconds: Math.round((Date.now() - started) / 1000), outputBytes: text.length, attemptedEdits: changed.length, stderr: r.stderr.slice(-2000) };
  } finally {
    removeWorktree(cwd, wt);
  }
}

export function classifyError(text) {
  if (/(not|n't) (logged|signed) in|sign(ed)? in required|unauthori[sz]ed|login required|authenticat(e|ion) (error|failed|required)|401/i.test(text)) return "not_signed_in";
  if (/quota|rate.?limit|usage limit|429|exhausted/i.test(text)) return "quota";
  if (/model.*(not (found|supported|available))|unknown model|invalid model/i.test(text)) return "model_unavailable";
  return "error";
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  help(USAGE);
  const args = parseArgs(process.argv.slice(2), ["agent", "brief", "host", "json", "model", "out", "patch", "scope", "timeout", "help"]);
  pathsFromRepo(args, ["brief", "out", "patch"]);
  const [cmd, sub] = args._;
  const cwd = resolveRepo();
  if (cmd === "detect") {
    process.stdout.write(JSON.stringify({ host: args.host || null, agents: detect({ host: args.host }) }, null, 2) + "\n");
  } else if (cmd === "ping") {
    if (!args.agent) die("ping needs --agent");
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "cnp-ping-"));
    const brief = path.join(tmp, "brief.md");
    fs.writeFileSync(brief, "Reply with exactly the word READY and nothing else.\n");
    let res;
    try { res = runAgent({ id: args.agent, model: args.model, brief, out: path.join(tmp, "out.txt"), timeout: Number(args.timeout || 120), cwd }); }
    catch (e) { res = { ok: false, reason: "error", stderr: e.message }; }
    const reply = fs.existsSync(path.join(tmp, "out.txt")) ? fs.readFileSync(path.join(tmp, "out.txt"), "utf8") : "";
    const ready = res.ok && /READY/.test(reply);
    process.stdout.write(JSON.stringify({ agent: args.agent, model: args.model || null, ready, ...res, reply: reply.slice(0, 200) }, null, 2) + "\n");
    process.exit(ready ? 0 : 1);
  } else if (cmd === "run") {
    for (const k of ["agent", "brief", "out"]) if (!args[k]) die(`run needs --${k}`);
    try {
      const res = runAgent({ id: args.agent, model: args.model, brief: args.brief, out: args.out, timeout: Number(args.timeout || 900), cwd, patch: args.patch });
      process.stdout.write(JSON.stringify(res, null, 2) + "\n");
      process.exit(res.ok ? 0 : 1);
    } catch (e) { die(e.message); }
  } else if (cmd === "config" && sub === "get") {
    process.stdout.write(JSON.stringify(loadConfig(cwd), null, 2) + "\n");
  } else if (cmd === "config" && sub === "set") {
    if (!args.json) die("config set needs --json");
    let cfg;
    try { cfg = JSON.parse(args.json); } catch { die("--json is not valid JSON"); }
    const errs = validateConfig(cfg);
    if (errs.length) die(errs.join("; "));
    const target = configPaths(cwd)[args.scope === "repo" ? "repo" : "user"];
    writeJson(target, { schema: "cnp.config/1", ...cfg, updated: new Date().toISOString() });
    process.stdout.write(`saved ${target}\n`);
  } else {
    process.stderr.write("usage: agents.mjs detect | ping --agent <id> | run --agent <id> --brief <f> --out <f> | config get | config set --json <cfg>\n");
    process.exit(2);
  }
}
