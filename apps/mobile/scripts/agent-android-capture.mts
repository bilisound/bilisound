import { spawnSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const mobileRoot = fileURLToPath(new URL("../", import.meta.url));
const { values } = parseArgs({
  args: process.argv.slice(2).filter((argument, index) => index !== 0 || argument !== "--"),
  options: {
    label: { type: "string" },
    "local-id": { type: "string" },
    "cloud-id": { type: "string" },
    session: { type: "string", default: "bilisound-tablet" },
    device: { type: "string" },
  },
});

const { label, "local-id": localId, "cloud-id": cloudId, session, device } = values;
if (
  (label !== "before" && label !== "after") ||
  !/^[1-9]\d*$/.test(localId ?? "") ||
  !/^[1-9]\d*$/.test(cloudId ?? "")
) {
  console.error("Usage: pnpm run agent:android:capture --label <before|after> --local-id <id> --cloud-id <id>");
  process.exit(1);
}

const state = spawnSync("agent-device", ["session", "state-dir", "--json"], { encoding: "utf8" });
if (state.error || state.status !== 0) {
  throw state.error ?? new Error(state.stderr.trim() || "Could not locate agent-device session state.");
}
const { stateDir } = JSON.parse(state.stdout).data as { stateDir: string };

const output = path.resolve(mobileRoot, "../../.temp/ui-capture", label);
const scenarios = [
  ["playlist-detail-local", localId],
  ["playlist-actions-local", localId],
  ["playlist-actions-cloud", cloudId],
];
if (label === "after") {
  scenarios.push(["playlist-reorder-local", localId]);
}

mkdirSync(output, { recursive: true });
for (const [scenario, playlistId] of scenarios) {
  const screenshot = path.join(output, `${scenario}.png`);
  const result = spawnSync(
    "agent-device",
    [
      "replay",
      path.join(mobileRoot, "ui-capture/scenarios", `${scenario}.ad`),
      "--session",
      session,
      "--state-dir",
      stateDir,
      "--platform",
      "android",
      ...(device ? ["--serial", device] : []),
      "--env",
      `PLAYLIST_ID=${playlistId}`,
      "--env",
      `SCREENSHOT=${screenshot}`,
    ],
    { stdio: "inherit" },
  );
  if (result.error) {
    throw result.error;
  }
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
  console.log(screenshot);
}
