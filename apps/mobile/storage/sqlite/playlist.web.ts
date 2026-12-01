import omit from "lodash/omit";

import { PlaylistDetailInsert, PlaylistMeta, PlaylistMetaInsert } from "./schema";
import { getOrderedPlaylistDetails } from "./playlist-order";

import { idb } from "~/storage/sqlite/init-web";

// ============================================================================
// 歌单元数据部分
// ============================================================================

export async function getPlaylistMetas(filterHasSource = false): Promise<PlaylistMeta[]> {
  const allMetas = await idb.getAll("playlistMeta");
  if (filterHasSource) {
    return allMetas
      .filter(meta => meta.source === null)
      .map(e => ({
        ...e,
        id: e.id ?? 0,
        imgUrl: e.imgUrl ? e.imgUrl : null,
        description: e.description ? e.description : null,
        source: e.source ? e.source : null,
        filterRules: e.filterRules ? e.filterRules : null,
        extendedData: e.extendedData ? e.extendedData : null,
      }));
  }
  return allMetas.map(e => ({
    ...e,
    id: e.id ?? 0,
    imgUrl: e.imgUrl ? e.imgUrl : null,
    description: e.description ? e.description : null,
    source: e.source ? e.source : null,
    filterRules: e.filterRules ? e.filterRules : null,
    extendedData: e.extendedData ? e.extendedData : null,
  }));
}

export async function getPlaylistMeta(id: number): Promise<[PlaylistMeta] | undefined> {
  const e = await idb.get("playlistMeta", id);
  if (!e) {
    return undefined;
  }
  return [
    {
      ...e,
      id: e.id ?? 0,
      imgUrl: e.imgUrl ? e.imgUrl : null,
      description: e.description ? e.description : null,
      source: e.source ? e.source : null,
      filterRules: e.filterRules ? e.filterRules : null,
      extendedData: e.extendedData ? e.extendedData : null,
    },
  ];
}

export async function deletePlaylistMeta(id: number) {
  await idb.delete("playlistMeta", id);
  const tx = idb.transaction("playlistDetail", "readwrite");
  const index = tx.store.index("by-playlistId");
  let cursor = await index.openCursor(id);
  while (cursor) {
    await cursor.delete();
    cursor = await cursor.continue();
  }
}

export async function setPlaylistMeta(meta: Partial<PlaylistMetaInsert> & { id: number }) {
  const existingMeta = await idb.get("playlistMeta", meta.id);
  if (existingMeta) {
    await idb.put("playlistMeta", { ...existingMeta, ...omit(meta, ["id"]) });
  }
}

export async function insertPlaylistMeta(meta: PlaylistMetaInsert) {
  return { lastInsertRowId: await idb.add("playlistMeta", omit(meta, "id")) };
}

// ============================================================================
// 歌单列表部分
// ============================================================================

export async function getPlaylistDetail(playlistId: number) {
  return idb.getAllFromIndex("playlistDetail", "by-playlistId", playlistId);
}

export async function deletePlaylistDetail(id: number) {
  return idb.delete("playlistDetail", id);
}

// ============================================================================
// 复杂操作部分
// ============================================================================

export async function addToPlaylist(playlistId: number, playlist: PlaylistDetailInsert[]) {
  const tx = idb.transaction("playlistDetail", "readwrite");
  for (const item of playlist) {
    await tx.store.add({ ...omit(item, "id"), playlistId });
  }
  await tx.done;
}

export async function syncPlaylistAmount(playlistId: number) {
  const count = await idb.countFromIndex("playlistDetail", "by-playlistId", playlistId);
  await setPlaylistMeta({
    id: playlistId,
    amount: count,
  });
}

export async function replacePlaylistDetail(playlistId: number, playlist: PlaylistDetailInsert[]) {
  const tx = idb.transaction(["playlistDetail", "playlistMeta"], "readwrite");
  const index = tx.objectStore("playlistDetail").index("by-playlistId");
  let cursor = await index.openCursor(playlistId);
  while (cursor) {
    await cursor.delete();
    cursor = await cursor.continue();
  }
  for (const item of playlist) {
    await tx.objectStore("playlistDetail").add({ ...omit(item, "id"), playlistId });
  }
  const meta = await tx.objectStore("playlistMeta").get(playlistId);
  if (meta) {
    meta.amount = playlist.length;
    await tx.objectStore("playlistMeta").put(meta);
  }
  await tx.done;
}

export async function reorderPlaylistDetail(playlistId: number, orderedTrackIds: readonly number[]) {
  const tx = idb.transaction(["playlistDetail", "playlistMeta"], "readwrite");
  const store = tx.objectStore("playlistDetail");
  try {
    const meta = await tx.objectStore("playlistMeta").get(playlistId);
    if (!meta || (meta.source && JSON.parse(meta.source))) {
      throw new Error("Only local playlists can be reordered");
    }

    const tracks = await store.index("by-playlistId").getAll(playlistId);
    const orderedTracks = getOrderedPlaylistDetails(tracks, orderedTrackIds);
    for (const id of orderedTrackIds) {
      await store.delete(id);
    }
    for (const track of orderedTracks) {
      await store.add(omit(track, "id"));
    }
    await tx.done;
  } catch (error) {
    try {
      tx.abort();
    } catch {
      // An IndexedDB request failure may have already aborted the transaction.
    }
    await tx.done.catch(() => {});
    throw error;
  }
}

export async function exportPlaylist(id: number) {
  const meta = await idb.get("playlistMeta", id);
  const detail = await idb.getAllFromIndex("playlistDetail", "by-playlistId", id);
  return {
    meta: meta ? [meta] : [],
    detail,
    kind: "moe.bilisound.app.exportedPlaylist",
    version: 1,
  };
}

export async function exportAllPlaylist() {
  const meta = await idb.getAll("playlistMeta");
  const detail = await idb.getAll("playlistDetail");
  return {
    meta,
    detail,
    kind: "moe.bilisound.app.exportedPlaylist",
    version: 1,
  };
}

export async function clonePlaylist(playlistId: number) {
  const originalMeta = await idb.get("playlistMeta", playlistId);
  if (!originalMeta) return;

  const newMeta = {
    ...originalMeta,
    title: `${originalMeta.title}（副本）`,
  };
  delete newMeta.id;

  const newPlaylistId = await idb.add("playlistMeta", newMeta);
  const originalDetails = await idb.getAllFromIndex("playlistDetail", "by-playlistId", playlistId);
  const tx = idb.transaction("playlistDetail", "readwrite");
  for (const detail of originalDetails) {
    const newDetail = { ...detail, playlistId: newPlaylistId };
    delete newDetail.id;
    await tx.store.add(newDetail);
  }
  await tx.done;

  return newPlaylistId;
}

export async function deleteAllPlaylist() {
  await idb.clear("playlistDetail");
  await idb.clear("playlistMeta");
}
