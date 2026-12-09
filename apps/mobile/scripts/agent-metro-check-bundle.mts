// 确认运行中的 Metro 实际打出的 bundle 是否包含当前改动，以及是否混入了两份 react-native-css。
// 用法：pnpm -C apps/mobile run agent:metro:check-bundle -- [--port 8081] [--platform android] [--expect <源码片段>]...
//
// 背景：watchman 反复 recrawl 时 Metro 会拿到旧的转换缓存，表现为 className 大面积失效、a11y 树错位，
// 看起来像代码修复无效；改了 patches/ 后旧 hash 目录里的 react-native-css 也可能被一起打包，
// 启动时报 "Maximum call stack size exceeded"（栈里全是 get NativeModules）。
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const { values } = parseArgs({
  args: process.argv.slice(2).filter((argument, index) => index !== 0 || argument !== "--"),
  options: {
    port: { type: "string", default: "8081" },
    platform: { type: "string", default: "android" },
    expect: { type: "string", multiple: true, default: [] },
  },
});

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const url = `http://127.0.0.1:${values.port}/.expo/.virtual-metro-entry.bundle?platform=${values.platform}&dev=true&minify=false`;

const REMEDY = `Fix (stale Metro / watchman state, unrelated to app code):
  watchman watch-del ${repoRoot} && watchman watch-project ${repoRoot}
  stop the old Metro, then start it in the background with a clean cache:
  pnpm -C apps/mobile exec expo start --dev-client --clear --port ${values.port}
  (do not set CI=1: Expo stops watching files in CI mode)`;

const response = await fetch(url).catch((error: unknown) => {
  console.error(`Cannot reach Metro at ${url}: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});
if (!response.ok) {
  console.error(`Metro returned HTTP ${response.status} for ${url}`);
  process.exit(1);
}
const bundle = await response.text();
const outFile = path.join(repoRoot, ".temp", `bundle-${values.platform}.js`);
mkdirSync(path.dirname(outFile), { recursive: true });
writeFileSync(outFile, bundle);
console.log(`Bundle saved to ${path.relative(repoRoot, outFile)} (${(bundle.length / 1024 / 1024).toFixed(1)} MiB)`);

let failed = false;

const cssCopies = new Set(bundle.match(/node_modules\/\.pnpm\/react-native-css@[^/]+/g) ?? []);
if (cssCopies.size > 1) {
  failed = true;
  console.error(`\nThe bundle contains ${cssCopies.size} copies of react-native-css:`);
  cssCopies.forEach(copy => console.error(`  ${copy}`));
}

for (const marker of values.expect) {
  if (!bundle.includes(marker)) {
    failed = true;
    console.error(`\nNot in bundle: ${JSON.stringify(marker)} (your edit has not been compiled).`);
  }
}

if (failed) {
  console.error(`\n${REMEDY}`);
  process.exit(1);
}
console.log("Bundle looks current.");
