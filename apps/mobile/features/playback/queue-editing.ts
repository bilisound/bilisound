import * as Player from "@bilisound/player";
import { ShuffleMode } from "@bilisound/player";

import { invalidateQueueOwnership } from "./queue-ownership";
import { saveTrackData } from "./queue-snapshot";

/**
 * features/playback/queue-editing — 播放队列的删除与拖拽排序。
 *
 * 队列列表按播放顺序展示：随机播放关闭时就是 canonical 顺序，开启时是打乱后的顺序。
 * 这里的「位置」都指展示位置，由本模块换算成 player 的操作：
 *
 * - 随机播放关闭：移动 canonical 队列（`moveTrack`），队列不再与歌单一一对应，清除歌单隶属标记。
 * - 随机播放开启：只改写播放顺序（`setPlaybackOrder`），canonical 队列不变，歌单隶属标记保留；
 *   关闭随机播放后回到原来的顺序。
 *
 * 两种操作都不会打断当前曲目的播放。删除当前曲目时，player 会切到展示顺序中的下一首
 * （它是最后一首时切到上一首），播放状态保持不变；删除最后一首曲目会清空队列。
 */

/**
 * UI 持有的队列快照已经过期（队列在此期间被其他操作改过），本次编辑没有执行。
 */
export class QueueChangedError extends Error {
  constructor() {
    super("播放队列已变化");
    this.name = "QueueChangedError";
  }
}

/** 被操作曲目在 UI 快照中的身份，用来确认快照没有过期 */
export interface QueueTrackRef {
  canonicalIndex: number;
  trackId: string;
}

let pendingEdit: Promise<unknown> = Promise.resolve();

/**
 * 串行执行队列编辑：每次编辑都要基于上一次编辑完成后的队列重新校验。
 */
function enqueueEdit<T>(task: () => Promise<T>): Promise<T> {
  const run = pendingEdit.then(task, task);
  pendingEdit = run.catch(() => {});
  return run;
}

async function assertTrackAt(ref: QueueTrackRef, tracks?: Player.TrackData[]) {
  const queue = tracks ?? (await Player.getTracks());
  if (queue[ref.canonicalIndex]?.id !== ref.trackId) {
    throw new QueueChangedError();
  }
  return queue;
}

/**
 * 从播放队列删除一首曲目。
 *
 * @returns 删除后队列是否已经清空（此时回到没有播放队列的状态）
 */
export function removeQueueTrack(ref: QueueTrackRef): Promise<{ queueCleared: boolean }> {
  return enqueueEdit(async () => {
    const tracks = await assertTrackAt(ref);
    await Player.deleteTracks(ref.canonicalIndex);
    invalidateQueueOwnership();
    await saveTrackData();
    return { queueCleared: tracks.length <= 1 };
  });
}

/**
 * 把展示位置 `from` 的曲目移动到展示位置 `to`。
 */
export function moveQueueTrack(from: number, to: number, ref: QueueTrackRef): Promise<void> {
  return enqueueEdit(async () => {
    const [tracks, order, shuffleMode] = await Promise.all([
      Player.getTracks(),
      Player.getPlaybackOrder(),
      Player.getShuffleMode(),
    ]);
    await assertTrackAt(ref, tracks);
    if (order.length !== tracks.length || order[from] !== ref.canonicalIndex || to < 0 || to >= order.length) {
      throw new QueueChangedError();
    }
    if (from === to) {
      return;
    }

    if (shuffleMode === ShuffleMode.ON) {
      const nextOrder = order.slice();
      const [moved] = nextOrder.splice(from, 1);
      nextOrder.splice(to, 0, moved);
      if (!(await Player.setPlaybackOrder(nextOrder))) {
        throw new QueueChangedError();
      }
    } else {
      // 随机播放关闭时播放顺序就是 canonical 顺序，展示位置即 canonical index
      await Player.moveTrack(from, to);
      invalidateQueueOwnership();
    }
    await saveTrackData();
  });
}
