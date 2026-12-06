import type { TrackData } from "@bilisound/player";

const tracks = ["a", "b", "c", "d"].map(id => ({ id, uri: `https://example.com/${id}.m4a` })) as TrackData[];

describe("queue editing", () => {
  afterEach(() => {
    jest.dontMock("@bilisound/player");
    jest.dontMock("../queue-ownership");
    jest.dontMock("../queue-snapshot");
    jest.resetModules();
  });

  function setup({ queue = tracks, order = [0, 1, 2, 3], shuffle = false } = {}) {
    const player = {
      ShuffleMode: { OFF: 0, ON: 1 },
      getTracks: jest.fn().mockResolvedValue(queue),
      getPlaybackOrder: jest.fn().mockResolvedValue(order),
      getShuffleMode: jest.fn().mockResolvedValue(shuffle ? 1 : 0),
      deleteTracks: jest.fn().mockResolvedValue(undefined),
      moveTrack: jest.fn().mockResolvedValue(undefined),
      setPlaybackOrder: jest.fn().mockResolvedValue(true),
    };
    const invalidateQueueOwnership = jest.fn();
    const saveTrackData = jest.fn().mockResolvedValue(undefined);

    jest.doMock("@bilisound/player", () => player);
    jest.doMock("../queue-ownership", () => ({ invalidateQueueOwnership }));
    jest.doMock("../queue-snapshot", () => ({ saveTrackData }));

    let editing!: typeof import("../queue-editing");
    jest.isolateModules(() => {
      editing = jest.requireActual("../queue-editing");
    });

    return { ...editing, player, invalidateQueueOwnership, saveTrackData };
  }

  it("moves the canonical queue when shuffle is off", async () => {
    const { moveQueueTrack, player, invalidateQueueOwnership, saveTrackData } = setup();

    await moveQueueTrack(3, 1, { canonicalIndex: 3, trackId: "d" });

    expect(player.moveTrack).toHaveBeenCalledWith(3, 1);
    expect(player.setPlaybackOrder).not.toHaveBeenCalled();
    expect(invalidateQueueOwnership).toHaveBeenCalled();
    expect(saveTrackData).toHaveBeenCalled();
  });

  it("rewrites only the playback order when shuffle is on", async () => {
    const { moveQueueTrack, player, invalidateQueueOwnership } = setup({ order: [2, 0, 3, 1], shuffle: true });

    await moveQueueTrack(0, 2, { canonicalIndex: 2, trackId: "c" });

    expect(player.setPlaybackOrder).toHaveBeenCalledWith([0, 3, 2, 1]);
    expect(player.moveTrack).not.toHaveBeenCalled();
    expect(invalidateQueueOwnership).not.toHaveBeenCalled();
  });

  it("refuses to move when the UI snapshot is stale", async () => {
    const { moveQueueTrack, QueueChangedError, player } = setup({ order: [2, 0, 3, 1], shuffle: true });

    await expect(moveQueueTrack(1, 2, { canonicalIndex: 2, trackId: "c" })).rejects.toBeInstanceOf(QueueChangedError);
    await expect(moveQueueTrack(0, 2, { canonicalIndex: 2, trackId: "x" })).rejects.toBeInstanceOf(QueueChangedError);

    expect(player.setPlaybackOrder).not.toHaveBeenCalled();
  });

  it("deletes a track and reports whether the queue is now empty", async () => {
    const { removeQueueTrack, player, invalidateQueueOwnership, saveTrackData } = setup();

    await expect(removeQueueTrack({ canonicalIndex: 1, trackId: "b" })).resolves.toEqual({ queueCleared: false });

    expect(player.deleteTracks).toHaveBeenCalledWith(1);
    expect(invalidateQueueOwnership).toHaveBeenCalled();
    expect(saveTrackData).toHaveBeenCalled();
  });

  it("clears the queue when its last track is deleted", async () => {
    const { removeQueueTrack, player } = setup({ queue: [tracks[0]], order: [0] });

    await expect(removeQueueTrack({ canonicalIndex: 0, trackId: "a" })).resolves.toEqual({ queueCleared: true });
    expect(player.deleteTracks).toHaveBeenCalledWith(0);
  });

  it("keeps processing edits after a stale one fails", async () => {
    const { removeQueueTrack, player } = setup();

    const stale = removeQueueTrack({ canonicalIndex: 1, trackId: "c" });
    const valid = removeQueueTrack({ canonicalIndex: 2, trackId: "c" });

    await expect(stale).rejects.toThrow("播放队列已变化");
    await expect(valid).resolves.toEqual({ queueCleared: false });
    expect(player.deleteTracks).toHaveBeenCalledTimes(1);
    expect(player.deleteTracks).toHaveBeenCalledWith(2);
  });
});
