import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

// 对比 agent:android:rotation 拍出的两组产物（例如 before / after）：
// - 每个场景生成竖转横、横转竖两张过渡帧对比图，上排是 --before，下排是 --after；
// - 打印三张静态截图的差异像素占比（去掉顶部状态栏，避免时间、通知图标干扰）。
const mobileRoot = fileURLToPath(new URL("../", import.meta.url));
const { values } = parseArgs({
  args: process.argv.slice(2).filter((argument, index) => index !== 0 || argument !== "--"),
  options: {
    before: { type: "string" },
    after: { type: "string" },
    scene: { type: "string", multiple: true },
    "status-bar": { type: "string", default: "150" },
  },
});

const { before, after, scene: scenes = [] } = values;
const statusBar = Number(values["status-bar"]);
if (!before || !after || scenes.length === 0 || !Number.isInteger(statusBar)) {
  console.error(
    "Usage: pnpm run agent:rotation:compare --before <label> --after <label> --scene <scene> [--scene <scene> ...] [--status-bar <px>]",
  );
  process.exit(1);
}

const captureRoot = path.resolve(mobileRoot, "../../.temp/ui-capture");
const output = path.join(captureRoot, "compare");
mkdirSync(output, { recursive: true });

function run(command: string, args: string[]) {
  const result = spawnSync(command, args, { encoding: "utf8" });
  if (result.error) {
    throw result.error;
  }
  if (result.status !== 0) {
    throw new Error(`${command} ${args.join(" ")}\n${result.stderr}`);
  }
  return result;
}

function videoSize(video: string) {
  const { stdout } = run("ffprobe", [
    "-v",
    "error",
    "-select_streams",
    "v:0",
    "-show_entries",
    "stream=width,height",
    "-of",
    "csv=p=0",
    video,
  ]);
  const [width, height] = stdout.trim().split(",").map(Number);
  return { width, height };
}

// 用 mpdecimate 找出画面在变化的时间段，再挑出两次旋转：第一段是竖转横，
// 第二段是至少 2.5 秒之后开始的那段（中间零散的变化来自图片加载等页面自身行为）。
function findRotations(video: string): [number, number] {
  const { stderr } = run("ffmpeg", [
    "-hide_banner",
    "-i",
    video,
    "-vf",
    "mpdecimate=hi=64*48:lo=64*24:frac=0.5,showinfo",
    "-f",
    "null",
    "-",
  ]);
  const times = [...stderr.matchAll(/showinfo.*?pts_time:([\d.]+)/g)].map(match => Number(match[1]));
  const clusters: [number, number][] = [];
  for (const time of times) {
    const last = clusters.at(-1);
    if (last && time - last[1] <= 0.5) {
      last[1] = time;
    } else {
      clusters.push([time, time]);
    }
  }
  const starts = clusters.filter(([start, end]) => end - start > 0.2 && start > 0.3).map(([start]) => start);
  const first = starts[0];
  const second = starts.find(start => start > first + 2.5);
  if (first === undefined || second === undefined) {
    throw new Error(`Could not find two rotations in ${video}`);
  }
  return [first, second];
}

// 录屏画布固定是设备的自然方向，另一个方向的画面会被缩小放在画布中间，
// 拆帧时先裁掉黑边，横竖帧才能各自放大到看得清的尺寸。
function strip(video: string, start: number, landscape: boolean, file: string, tmp: string) {
  const { width, height } = videoSize(video);
  const portraitCanvas = width < height;
  const crop =
    landscape === portraitCanvas
      ? portraitCanvas
        ? `crop=${width}:${Math.round((width * width) / height)}:0:${Math.round((height - (width * width) / height) / 2)},`
        : `crop=${Math.round((height * height) / width)}:${height}:${Math.round((width - (height * height) / width) / 2)}:0,`
      : "";
  const [cellWidth, cellHeight] = landscape ? [560, 252] : [252, 560];
  const cell = `${crop}scale=w=${cellWidth}:h=${cellHeight}:force_original_aspect_ratio=decrease,pad=${cellWidth}:${cellHeight}:(ow-iw)/2:(oh-ih)/2:color=0x222222`;
  for (let index = 0; index < 9; index++) {
    const time = (start + 0.1 + index * 0.07).toFixed(3);
    run("ffmpeg", [
      "-loglevel",
      "error",
      "-y",
      "-i",
      video,
      "-ss",
      time,
      "-frames:v",
      "1",
      "-vf",
      cell,
      path.join(tmp, `${index}.png`),
    ]);
  }
  run("ffmpeg", [
    "-loglevel",
    "error",
    "-y",
    "-i",
    path.join(tmp, "%d.png"),
    "-vf",
    "tile=9x1:padding=6:color=0x222222",
    "-frames:v",
    "1",
    "-update",
    "1",
    file,
  ]);
}

function staticDiff(scene: string, shot: string) {
  const files = [before, after].map(label => path.join(captureRoot, label!, `${scene}-${shot}.png`));
  if (!files.every(existsSync)) {
    return "missing";
  }
  // -metric AE 的 %[distortion] 是差异像素占比
  const { stdout } = run("magick", [
    ...files,
    "-gravity",
    "north",
    "-chop",
    `0x${statusBar}`,
    "-fuzz",
    "2%",
    "-metric",
    "AE",
    "-compare",
    "-format",
    "%[distortion]",
    "info:",
  ]);
  return `${(Number(stdout.trim()) * 100).toFixed(3)}%`;
}

for (const scene of scenes) {
  const videos = [before, after].map(label => path.join(captureRoot, label!, `${scene}-rotation.mp4`));
  const rotations = videos.map(findRotations);
  const tmp = mkdtempSync(path.join(captureRoot, ".compare-"));
  try {
    for (const [index, direction] of ["p2l", "l2p"].entries()) {
      const rows = videos.map((video, row) => {
        const file = path.join(tmp, `row-${row}.png`);
        strip(video, rotations[row][index], direction === "p2l", file, tmp);
        return file;
      });
      run("magick", [...rows, "-append", path.join(output, `${scene}-${direction}.png`)]);
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
  const diffs = ["portrait-start", "portrait-end", "landscape"].map(shot => `${shot} ${staticDiff(scene, shot)}`);
  console.log(`${scene}: ${diffs.join(", ")}`);
}
console.log(output);
