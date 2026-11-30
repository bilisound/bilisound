// 自动初始化 AI agent skill。
// 在 `pnpm install` 的 prepare 生命周期里运行，把项目 skill 安装进各 agent 目录
// （claude-code → .claude/skills/；其余 → .agents/skills/）。
//
// 真实来源：
//   - 外部 skill：根 package.json 的 `skills` 字段（见 agent-doc/skills.md）
//   - 本地 skill：agent-doc/skills/<name>/SKILL.md
// 安装产物（.claude/skills、.agents/skills、skills-lock.json）均被 gitignore。

import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const isWindows = process.platform === "win32";

// skills CLI（截至 1.5.12）的缺陷：多 agent「软链接模式」下，它会把 .claude/skills/<name>
// 软链到 .agents/skills/<name>，但若 .claude 父目录尚不存在则静默跳过——CLI 仍打印
// “symlink → Claude Code”，实际却什么都没装。fresh checkout / git worktree 里没有 .claude，
// 于是 Claude Code 一个项目 skill 都拿不到。这里提前把目录建好，绕过该缺陷。
mkdirSync(join(repoRoot, ".claude", "skills"), { recursive: true });

// 覆盖的 agent。换工具时改这里即可。
const AGENTS = ["claude-code", "opencode", "codex", "gemini-cli"];

// `skills experimental_sync` 的采纳范围：根项目自己的 `skills` 声明（"."）和内部包
// 内置的 skill。第三方依赖即便带了 SKILL.md 也不会被安装（供应链安全）。
const SYNC_INCLUDE = [".", "@bilisound/*"];

const LOCAL_SKILLS_DIR = join(repoRoot, "agent-doc", "skills");

// CI 不需要 skill，且会带来不必要的联网与克隆开销。
if (process.env.CI) {
  console.log("[install-skills] CI 环境，跳过 skill 安装");
  process.exit(0);
}

function run(bin, args) {
  const command = ["pnpm", "exec", bin, ...args].join(" ");
  const result = spawnSync(
    isWindows ? "cmd.exe" : "pnpm",
    isWindows ? ["/d", "/s", "/c", command] : ["exec", bin, ...args],
    {
      cwd: repoRoot,
      stdio: "inherit",
      env: { ...process.env, DISABLE_TELEMETRY: "1" },
    },
  );
  // skill 只是增强项，安装失败不应阻断整个 pnpm install。
  if (result.status !== 0) {
    console.warn(`[install-skills] 安装失败（已忽略）: ${bin} ${args.join(" ")}`);
  }
}

function hasLocalSkills() {
  if (!existsSync(LOCAL_SKILLS_DIR)) return false;
  // 仅当存在至少一个 <name>/SKILL.md 时才安装，避免对空目录调用导致报错。
  return readdirSync(LOCAL_SKILLS_DIR, { withFileTypes: true }).some(
    entry => entry.isDirectory() && existsSync(join(LOCAL_SKILLS_DIR, entry.name, "SKILL.md")),
  );
}

// 1) 本地 skill（agent-doc/skills/）。本地路径不在 `skills` 字段的语法内，走 add。
if (hasLocalSkills()) {
  run("skills", ["add", "./agent-doc/skills", "--agent", ...AGENTS, "--yes"]);
}

// 2) 根 package.json 的 `skills` 字段（外部来源）与依赖内置 skill。
const syncArgs = ["experimental_sync", "--recursive", "--agent", ...AGENTS, "--yes"];
for (const include of SYNC_INCLUDE) syncArgs.push("--include", include);
run("skills", syncArgs);
