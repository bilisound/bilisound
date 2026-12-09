/**
 * MMKV 实例 ID 和 Zustand persist 名都是已发布版本写在用户设备上的存储 key。
 * 改名或删掉等于丢数据：先写迁移，再更新这里的清单。新增时登记进来，之后的改名才会被拦住。
 */
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

const APP_ROOT = join(__dirname, "..", "..");
const SKIP_DIRS = new Set(["node_modules", "__tests__", "android", "ios", "dist", ".expo", "scripts", "ui-capture"]);

const SHIPPED_MMKV_IDS = {
  "cache-status": "features/cache/cache-status.ts",
  "storage-playlist": "storage/playlist.ts",
  "storage-queue": "storage/queue.ts",
  "storage-zustand": "storage/zustand.ts",
};

const SHIPPED_PERSIST_NAMES = {
  "history-store": "features/playback/history.ts",
  "settings-store": "features/config/store.ts",
};

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    if (entry.isDirectory()) return SKIP_DIRS.has(entry.name) ? [] : sourceFiles(join(dir, entry.name));
    return /\.(ts|tsx)$/.test(entry.name) && !entry.name.endsWith(".d.ts") ? [join(dir, entry.name)] : [];
  });
}

function collect(pattern: RegExp, filter: (source: string) => boolean = () => true) {
  const found: Record<string, string> = {};
  for (const file of sourceFiles(APP_ROOT)) {
    const source = readFileSync(file, "utf8");
    if (!filter(source)) continue;
    for (const match of source.matchAll(pattern)) found[match[1]] = relative(APP_ROOT, file);
  }
  return found;
}

describe("on-device storage keys", () => {
  it("keeps every shipped MMKV instance id", () => {
    expect(collect(/createMMKV\(\s*\{\s*id:\s*"([^"]+)"/g)).toEqual(SHIPPED_MMKV_IDS);
  });

  it("keeps every shipped zustand persist name", () => {
    expect(collect(/\bname:\s*"([^"]+)"/g, source => /\bpersist\(/.test(source))).toEqual(SHIPPED_PERSIST_NAMES);
  });

  it("keeps the shipped MMKV keys of the queue and playlist stores", () => {
    const playlist = jest.requireActual("~/storage/playlist");
    const queue = jest.requireActual("~/storage/queue");
    expect({
      LEGACY_PLAYLIST_INDEX_KEY: playlist.LEGACY_PLAYLIST_INDEX_KEY,
      LEGACY_PLAYLIST_ITEM_KEY_PREFIX: playlist.LEGACY_PLAYLIST_ITEM_KEY_PREFIX,
      PLAYLIST_ON_QUEUE: playlist.PLAYLIST_ON_QUEUE,
      PLAYLIST_DB_VERSION: playlist.PLAYLIST_DB_VERSION,
      PLAYLIST_RESTORE_LOOP_ONCE: playlist.PLAYLIST_RESTORE_LOOP_ONCE,
      QUEUE_LIST: queue.QUEUE_LIST,
      QUEUE_LIST_BACKUP: queue.QUEUE_LIST_BACKUP,
      QUEUE_LIST_VERSION: queue.QUEUE_LIST_VERSION,
      QUEUE_CURRENT_INDEX: queue.QUEUE_CURRENT_INDEX,
      QUEUE_PLAYING_MODE: queue.QUEUE_PLAYING_MODE,
    }).toEqual({
      LEGACY_PLAYLIST_INDEX_KEY: "playlist_index",
      LEGACY_PLAYLIST_ITEM_KEY_PREFIX: "playlist_item_",
      PLAYLIST_ON_QUEUE: "playlist_on_queue",
      PLAYLIST_DB_VERSION: "playlist_db_version",
      PLAYLIST_RESTORE_LOOP_ONCE: "playlist_restore_loop_once",
      QUEUE_LIST: "queue_list",
      QUEUE_LIST_BACKUP: "queue_list_backup",
      QUEUE_LIST_VERSION: "queue_list_version",
      QUEUE_CURRENT_INDEX: "queue_current_index",
      QUEUE_PLAYING_MODE: "queue_playing_mode",
    });
  });
});

jest.mock("react-native-mmkv", () => ({
  createMMKV: () => ({}),
  useMMKVBoolean: jest.fn(),
  useMMKVObject: jest.fn(),
}));
