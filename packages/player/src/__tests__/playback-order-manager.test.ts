import { PlaybackOrderManager } from "../playback-order-manager";

function collectPlaybackOrder(manager: PlaybackOrderManager, startIndex: number): number[] {
  const order = [startIndex];
  let currentIndex = startIndex;
  while (true) {
    const nextIndex = manager.getNextIndex(currentIndex);
    if (nextIndex < 0) {
      return order;
    }
    order.push(nextIndex);
    currentIndex = nextIndex;
  }
}

describe("PlaybackOrderManager", () => {
  it("keeps the current occurrence first and visits every occurrence once", () => {
    const manager = new PlaybackOrderManager(() => 0);
    manager.reset(4, 1);
    manager.setShuffleEnabled(true, 1);

    const order = collectPlaybackOrder(manager, 1);

    expect(order[0]).toBe(1);
    expect([...order].sort((a, b) => a - b)).toEqual([0, 1, 2, 3]);
    expect(new Set(order).size).toBe(4);
  });

  it("tracks duplicate media as independent queue occurrences", () => {
    const manager = new PlaybackOrderManager(() => 0);
    manager.reset(3, 0);
    manager.setShuffleEnabled(true, 0);

    const tokens = [0, 1, 2].map(index => manager.getOccurrenceToken(index));
    const order = collectPlaybackOrder(manager, 0);

    expect(new Set(tokens).size).toBe(3);
    expect(new Set(order).size).toBe(3);
  });

  it("rebuilds playback order when replacing a shuffled queue", () => {
    const manager = new PlaybackOrderManager(() => 0);
    manager.reset(4, 0);
    manager.setShuffleEnabled(true, 0);

    manager.reset(2, 1);
    const order = collectPlaybackOrder(manager, 1);

    expect(order[0]).toBe(1);
    expect([...order].sort((a, b) => a - b)).toEqual([0, 1]);
  });

  it("preserves existing occurrences while inserting and removing tracks", () => {
    const manager = new PlaybackOrderManager(() => 0);
    manager.reset(3, 1);
    const currentToken = manager.getOccurrenceToken(1)!;
    manager.setShuffleEnabled(true, 1);

    manager.insert(1, 2, 3);
    expect(manager.getCanonicalIndex(currentToken)).toBe(3);
    expect(new Set(collectPlaybackOrder(manager, 3)).size).toBe(5);

    manager.remove([0, 2]);
    const currentIndex = manager.getCanonicalIndex(currentToken);
    expect(currentIndex).toBe(1);
    expect(new Set(collectPlaybackOrder(manager, currentIndex)).size).toBe(3);
  });

  it("keeps the shuffled order attached to occurrences when moving a track", () => {
    const manager = new PlaybackOrderManager(() => 0);
    manager.reset(5, 3);
    manager.setShuffleEnabled(true, 3);
    const tokens = [0, 1, 2, 3, 4].map(index => manager.getOccurrenceToken(index)!);
    const orderAsTokens = manager.getPlaybackOrder().map(index => tokens[index]);

    manager.move(1, 3);

    expect([0, 1, 2, 3, 4].map(index => manager.getOccurrenceToken(index))).toEqual([
      tokens[0],
      tokens[2],
      tokens[3],
      tokens[1],
      tokens[4],
    ]);
    expect(manager.getPlaybackOrder().map(index => manager.getOccurrenceToken(index))).toEqual(orderAsTokens);
    expect(manager.getCanonicalIndex(tokens[3]!)).toBe(2);
  });

  it("moves canonical neighbors when shuffle is disabled", () => {
    const manager = new PlaybackOrderManager(() => 0);
    manager.reset(4, 0);
    const moved = manager.getOccurrenceToken(3)!;

    manager.move(3, 0);

    expect(manager.getCanonicalIndex(moved)).toBe(0);
    expect(manager.getPlaybackOrder()).toEqual([0, 1, 2, 3]);
    expect(() => manager.move(0, 4)).toThrow(RangeError);
  });

  it("returns canonical neighbors when shuffle is disabled", () => {
    const manager = new PlaybackOrderManager(() => 0);
    manager.reset(3, 1);

    expect(manager.getPreviousIndex(1)).toBe(0);
    expect(manager.getNextIndex(1)).toBe(2);
    expect(manager.getNextIndex(2)).toBe(-1);
  });

  it("reports the playback order as canonical indices", () => {
    const manager = new PlaybackOrderManager(() => 0);
    manager.reset(4, 2);
    manager.setShuffleEnabled(true, 2);

    expect(manager.getPlaybackOrder()).toEqual(collectPlaybackOrder(manager, 2));
  });

  it("reports canonical order when shuffle is disabled", () => {
    const manager = new PlaybackOrderManager(() => 0);
    manager.reset(3, 1);

    expect(manager.getPlaybackOrder()).toEqual([0, 1, 2]);
  });

  it("restores a persisted playback order and traverses it", () => {
    const manager = new PlaybackOrderManager(() => 0);
    manager.reset(4, 0);
    manager.setShuffleEnabled(true, 0);

    expect(manager.setPlaybackOrder([2, 0, 3, 1])).toBe(true);
    expect(manager.getPlaybackOrder()).toEqual([2, 0, 3, 1]);
    expect(collectPlaybackOrder(manager, 2)).toEqual([2, 0, 3, 1]);
    expect(manager.getPreviousIndex(0)).toBe(2);
    expect(manager.getFirstIndex()).toBe(2);
  });

  it("rejects a playback order that is not a canonical permutation", () => {
    const manager = new PlaybackOrderManager(() => 0);
    manager.reset(3, 0);
    manager.setShuffleEnabled(true, 0);
    const before = manager.getPlaybackOrder();

    expect(manager.setPlaybackOrder([0, 1])).toBe(false);
    expect(manager.setPlaybackOrder([0, 1, 1])).toBe(false);
    expect(manager.setPlaybackOrder([0, 1, 3])).toBe(false);
    expect(manager.setPlaybackOrder([0, 1, 2, 3])).toBe(false);
    expect(manager.getPlaybackOrder()).toEqual(before);
  });

  it("refuses to restore a playback order while shuffle is disabled", () => {
    const manager = new PlaybackOrderManager(() => 0);
    manager.reset(3, 0);

    expect(manager.setPlaybackOrder([2, 0, 1])).toBe(false);
    expect(manager.getPlaybackOrder()).toEqual([0, 1, 2]);
  });
});
