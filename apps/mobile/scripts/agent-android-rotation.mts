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
    scene: { type: "string", default: "now-playing" },
    "playlist-id": { type: "string" },
    "video-id": { type: "string" },
    "theme-id": { type: "string" },
    session: { type: "string", default: "bilisound-tablet" },
    device: { type: "string" },
  },
});

// 每个场景对应 ui-capture/scenarios/<scene>-rotation.ad：负责打开页面并拍竖屏起始截图。
// requires 是场景需要的命令行参数，会以 PLAYLIST_ID / VIDEO_ID / THEME_ID 传给场景；
// teardown 是录完以后恢复现场需要的操作。
type Param = "playlist-id" | "video-id" | "theme-id";
const scenes: Record<string, { requires?: Param[]; teardown?: string[][] }> = {
  "now-playing": { teardown: [["press", 'label="收起播放器"']] },
  home: {},
  playlist: {},
  "playlist-detail": { requires: ["playlist-id"] },
  "playlist-detail-menu": { requires: ["playlist-id"], teardown: [["press", 'label="取消"']] },
  "cover-picker": { requires: ["playlist-id"], teardown: [["back"]] },
  "video-detail": { requires: ["video-id"], teardown: [["back"]] },
  description: { requires: ["video-id"], teardown: [["back"]] },
  "theme-editor": { requires: ["theme-id"], teardown: [["back"]] },
  "theme-editor-mascot": { requires: ["theme-id"], teardown: [["press", 'label="取消"'], ["back"]] },
};

const { label, scene, session, device } = values;
const sceneConfig = scenes[scene];
const params: Record<Param, string | undefined> = {
  "playlist-id": values["playlist-id"],
  "video-id": values["video-id"],
  "theme-id": values["theme-id"],
};
if (
  !label ||
  !/^[\w-]+$/.test(label) ||
  !sceneConfig ||
  (sceneConfig.requires ?? []).some(param => !/^\w+$/.test(params[param] ?? ""))
) {
  console.error(
    "Usage: pnpm run agent:android:rotation --label <before|after|...> " +
      `[--scene <${Object.keys(scenes).join("|")}>] [--playlist-id <id>] [--video-id <BV id>] [--theme-id <id>]`,
  );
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

// 场景只负责打开页面；录屏必须由脚本直接调用，agent-device replay 里执行 record start 会报设备锁错误。
agentDevice(
  "replay",
  path.join(mobileRoot, "ui-capture/scenarios", `${scene}-rotation.ad`),
  "--env",
  `SCREENSHOT=${path.join(output, `${scene}-portrait-start.png`)}`,
  "--env",
  `PLAYLIST_ID=${params["playlist-id"] ?? ""}`,
  "--env",
  `VIDEO_ID=${params["video-id"] ?? ""}`,
  "--env",
  `THEME_ID=${params["theme-id"] ?? ""}`,
);
const video = path.join(output, `${scene}-rotation.mp4`);
agentDevice("record", "start", video);
agentDevice("wait", "500");
agentDevice("orientation", "landscape-left");
agentDevice("wait", "2500");
agentDevice("orientation", "portrait");
agentDevice("wait", "2500");
agentDevice("record", "stop");
agentDevice("screenshot", path.join(output, `${scene}-portrait-end.png`));
agentDevice("orientation", "landscape-left");
agentDevice("wait", "2500");
agentDevice("screenshot", path.join(output, `${scene}-landscape.png`));
agentDevice("orientation", "portrait");
agentDevice("wait", "1500");
for (const step of sceneConfig.teardown ?? []) {
  agentDevice(...step);
}

// 旋转过渡只持续几百毫秒，静态截图拍不到；把录屏按 20fps 拆帧并用 mpdecimate 去掉和上一帧几乎相同的帧，
// 剩下的就是旋转过程中画面真正变化的那些帧，拼成一张总览图逐帧看。
// 录屏中途会换方向，每帧先缩放进同一个正方形格子，横竖帧才能排在同一张网格里。
const frames = path.join(output, `${scene}-rotation-frames`);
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
  path.join(output, `${scene}-rotation-sheet.png`),
]);

console.log(output);
