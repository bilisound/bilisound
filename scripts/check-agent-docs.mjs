// Guards the agent-facing text (AGENTS.md, symlinked as CLAUDE.md) against drift and growth.
// Every repo path and pnpm script it names must exist, and it must stay under its byte budget:
// rules that a lint or test can check belong in eslint.config.js / __tests__, not here.
import { existsSync, lstatSync, readFileSync, readlinkSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const BUDGET_BYTES = 3072;
const errors = [];

const agentsPath = join(root, "AGENTS.md");
const text = readFileSync(agentsPath, "utf8");
const size = Buffer.byteLength(text);
if (size > BUDGET_BYTES) {
  errors.push(`AGENTS.md is ${size} bytes (budget ${BUDGET_BYTES}). Move enforceable rules into lint/tests instead.`);
}

const claude = join(root, "CLAUDE.md");
if (!lstatSync(claude).isSymbolicLink() || readlinkSync(claude) !== "AGENTS.md") {
  errors.push("CLAUDE.md must be a symlink to AGENTS.md.");
}

// Backticked tokens that look like repo paths: resolve from the root or from apps/mobile.
for (const [, token] of text.matchAll(/`([^`\s]+)`/g)) {
  // Package names (@scope/pkg) and build/temp outputs are not repo paths.
  if (!/\//.test(token) || /^(https?:|\/|@|\.temp\/|dist\/|\.\.?\/)/.test(token) || /[<>*{}]/.test(token)) continue;
  const path = token.replace(/^~\//, "apps/mobile/");
  if (![join(root, path), join(root, "apps/mobile", path)].some(existsSync)) {
    errors.push(`AGENTS.md references \`${token}\`, which does not exist.`);
  }
}

// pnpm scripts: `pnpm <script>` and `pnpm -C <dir> [run] <script>` must be defined.
const scriptsOf = dir => JSON.parse(readFileSync(join(root, dir, "package.json"), "utf8")).scripts ?? {};
const PNPM_BUILTINS = new Set(["exec", "install", "add", "dlx", "run"]);
for (const [, dir, script] of text.matchAll(/`pnpm (?:-C (\S+) )?(?:run )?([\w:-]+)/g)) {
  if (PNPM_BUILTINS.has(script)) continue;
  if (!(script in scriptsOf(dir ?? ".")))
    errors.push(`AGENTS.md runs \`pnpm ${dir ? `-C ${dir} ` : ""}${script}\`, which is not a script.`);
}

if (errors.length) {
  console.error(errors.map(error => `✖ ${error}`).join("\n"));
  process.exit(1);
}
console.log(`agent docs ok (AGENTS.md ${size}/${BUDGET_BYTES} bytes)`);
