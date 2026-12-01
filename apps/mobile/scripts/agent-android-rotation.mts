import { spawnSync } from "node:child_process";
import { mkdirSync, readdirSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const mobileRoot = fileURLToPath(new URL("../", import.meta.url));
const { values } = parseArgs({
  args: process.argv.slice(2).filter((argument, index) => index !== 0 || argument !== "--"),
  options: {
    label: { type: "string" },
    session: { type: "string", default: "bilisound-tablet" },
    device: { type: "string" },
  },
});

const { label, session, device } = values;
if (!label || !/^[\w-]+$/.test(label)) {
  console.error("Usage: pnpm run agent:android:rotation --label <before|after|...>");
  process.exit(1);
}

function run(command: string, args: string[]) {
  const result = spawnSync(command, args, { stdio: "inherit" });
  if (result.error) {
    throw result.error;
  }
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

const state = spawnSync("agent-device", ["session", "state-dir", "--json"], { encoding: "utf8" });
if (state.error || state.status !== 0) {
  throw state.error ?? new Error(state.stderr.trim() || "Could not locate agent-device session state.");
}
const { stateDir } = JSON.parse(state.stdout).data as { stateDir: string };

const output = path.resolve(mobileRoot, "../../.temp/ui-capture", label);
mkdirSync(output, { recursive: true });

const target = ["--session", session, "--state-dir", stateDir, "--platform", "android"];
if (device) {
  target.push("--serial", device);
}
function agentDevice(...args: string[]) {
  run("agent-device", [...args, ...target]);
}

// 场景只负责打开播放页；录屏必须由脚本直接调用，agent-device replay 里执行 record start 会报设备锁错误。
agentDevice(
  "replay",
  path.join(mobileRoot, "ui-capture/scenarios/now-playing-rotation.ad"),
  "--env",
  `OUT_DIR=${output}`,
);
const video = path.join(output, "now-playing-rotation.mp4");
agentDevice("record", "start", video);
agentDevice("wait", "500");
agentDevice("orientation", "landscape-left");
agentDevice("wait", "2500");
agentDevice("orientation", "portrait");
agentDevice("wait", "2500");
agentDevice("record", "stop");
agentDevice("screenshot", path.join(output, "now-playing-portrait-end.png"));
agentDevice("orientation", "landscape-left");
agentDevice("wait", "2500");
agentDevice("screenshot", path.join(output, "now-playing-landscape.png"));
agentDevice("orientation", "portrait");
agentDevice("wait", "1500");
agentDevice("press", 'label="收起播放器"');

// 旋转过渡只持续几百毫秒，静态截图拍不到；把录屏按 20fps 拆帧并用 mpdecimate 去掉和上一帧几乎相同的帧，
// 剩下的就是旋转过程中画面真正变化的那些帧，拼成一张总览图逐帧看。
// 录屏中途会换方向，每帧先缩放进同一个正方形格子，横竖帧才能排在同一张网格里。
const frames = path.join(output, "now-playing-rotation-frames");
rmSync(frames, { recursive: true, force: true });
mkdirSync(frames);
const cell = "scale=w=400:h=400:force_original_aspect_ratio=decrease,pad=400:400:(ow-iw)/2:(oh-ih)/2:color=black";
run("ffmpeg", [
  "-loglevel",
  "error",
  "-i",
  video,
  "-vf",
  `fps=20,mpdecimate=hi=64*48:lo=64*24:frac=0.5,${cell}`,
  "-fps_mode",
  "vfr",
  path.join(frames, "%03d.png"),
]);
const frameCount = readdirSync(frames).filter(name => name.endsWith(".png")).length;
const columns = 8;
run("ffmpeg", [
  "-loglevel",
  "error",
  "-y",
  "-i",
  path.join(frames, "%03d.png"),
  "-vf",
  `tile=${columns}x${Math.ceil(frameCount / columns)}`,
  "-frames:v",
  "1",
  "-update",
  "1",
  path.join(output, "now-playing-rotation-sheet.png"),
]);

console.log(output);
