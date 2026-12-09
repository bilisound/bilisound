// 播放上下文（队列隶属歌单、单曲循环恢复标记）和歌单库迁移状态的 MMKV 存储，不是歌单 CRUD；
// 歌单 CRUD 在 storage/sqlite/playlist.ts。
import { createMMKV, useMMKVBoolean, useMMKVObject } from "react-native-mmkv";

export interface PlaylistQueueOwner {
  id: number;
}

export const LEGACY_PLAYLIST_INDEX_KEY = "playlist_index";

export const LEGACY_PLAYLIST_ITEM_KEY_PREFIX = "playlist_item_";

export const PLAYLIST_ON_QUEUE = "playlist_on_queue";

// 播放列表数据库版本
export const PLAYLIST_DB_VERSION = "playlist_db_version";

export const PLAYLIST_RESTORE_LOOP_ONCE = "playlist_restore_loop_once";

export interface LegacyPlaylistMeta {
  id: string;
  title: string;
  color: string;
  amount: number;
  createFromQueue?: boolean;
}

export interface LegacyPlaylistDetailRow {
  author: string;
  bvid: string;
  duration: number;
  episode: number;
  title: string;
  imgUrl: string;
}

export const playlistStorage = createMMKV({ id: "storage-playlist" });

export function usePlaylistOnQueue() {
  return useMMKVObject<{ value?: PlaylistQueueOwner }>(PLAYLIST_ON_QUEUE, playlistStorage);
}

export function invalidateOnQueueStatus() {
  playlistStorage.set(PLAYLIST_ON_QUEUE, "{}");
}

export function usePlaylistRestoreLoopOnceFlag() {
  return useMMKVBoolean(PLAYLIST_RESTORE_LOOP_ONCE, playlistStorage);
}
