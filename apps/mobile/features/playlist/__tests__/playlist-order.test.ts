import type { PlaylistDetail, PlaylistDetailInsert } from "~/storage/sqlite/schema";
import type { PlaylistRepository } from "../repository-contract";

const playlistId = 7;
const first: PlaylistDetail = {
  id: 16,
  playlistId,
  author: "First author",
  bvid: "BV1sample",
  duration: 300,
  episode: 1,
  title: "First track",
  imgUrl: "https://example.com/cover.jpg",
  extendedData: null,
};
const second: PlaylistDetail = {
  ...first,
  id: 19,
  author: "Second author",
  duration: 127,
  episode: 7,
  title: "Second track",
  extendedData: '{"extra":true}',
};

function loadRepository(platform: "native" | "web", source: string | null = null) {
  const meta = { id: playlistId, amount: 2, source };
  const insert = jest.fn((_track: PlaylistDetailInsert) => {});
  const remove = jest.fn();
  let transaction: jest.Mock;

  if (platform === "native") {
    const tx = {
      select: () => ({ from: () => ({ where: () => ({ get: () => meta, all: () => [first, second] }) }) }),
      delete: () => ({ where: () => ({ run: remove }) }),
      insert: () => ({ values: (track: PlaylistDetailInsert) => ({ run: () => insert(track) }) }),
    };
    transaction = jest.fn(callback => callback(tx));
    jest.doMock("~/storage/sqlite/main", () => ({ db: { transaction } }));
  } else {
    const detail = {
      index: () => ({ getAll: async () => [first, second] }),
      delete: remove,
      add: insert,
    };
    transaction = jest.fn(() => ({
      objectStore: (name: string) => (name === "playlistDetail" ? detail : { get: async () => meta }),
      abort: jest.fn(),
      done: Promise.resolve(),
    }));
    jest.doMock("~/storage/sqlite/init-web", () => ({ idb: { transaction } }));
    jest.doMock("~/storage/sqlite/playlist", () => jest.requireActual("~/storage/sqlite/playlist.web"));
  }

  const { reorderPlaylistDetail } = jest.requireActual(
    platform === "native" ? "../repository" : "../repository.web",
  ) as PlaylistRepository;
  return { reorderPlaylistDetail, insert, remove, transaction };
}

describe.each(["native", "web"] as const)("%s playlist order", platform => {
  afterEach(() => {
    jest.dontMock("~/storage/sqlite/main");
    jest.dontMock("~/storage/sqlite/init-web");
    jest.dontMock("~/storage/sqlite/playlist");
    jest.resetModules();
  });

  it("rewrites the rows in order and preserves all fields apart from the generated ID", async () => {
    const { reorderPlaylistDetail, insert, remove, transaction } = loadRepository(platform);

    await reorderPlaylistDetail(playlistId, [second.id, first.id]);

    expect(transaction).toHaveBeenCalledTimes(1);
    expect(remove).toHaveBeenCalledTimes(platform === "native" ? 1 : 2);
    const { id: _firstId, ...firstFields } = first;
    const { id: _secondId, ...secondFields } = second;
    expect(insert.mock.calls).toEqual([[secondFields], [firstFields]]);
  });

  it.each([[16], [16, 16], [16, 999], [16, 19, 999]].map(ids => ({ ids })))(
    "rejects $ids before writing",
    async ({ ids }) => {
      const { reorderPlaylistDetail, insert, remove } = loadRepository(platform);

      await expect(reorderPlaylistDetail(playlistId, ids)).rejects.toThrow("Playlist tracks changed");
      expect(remove).not.toHaveBeenCalled();
      expect(insert).not.toHaveBeenCalled();
    },
  );

  it("rejects a cloud-bound playlist before writing", async () => {
    const { reorderPlaylistDetail, insert, remove } = loadRepository(platform, '{"type":"video"}');

    await expect(reorderPlaylistDetail(playlistId, [second.id, first.id])).rejects.toThrow("Only local playlists");
    expect(remove).not.toHaveBeenCalled();
    expect(insert).not.toHaveBeenCalled();
  });
});
