import React, { useContext, useMemo, useState } from "react";
import { InsidePageContext, useCollapsePlayer, useUnmountCleanup } from "~/components/main-bottom-sheet/utils";
import { useQueueEditorStore } from "~/components/main-bottom-sheet/stores";
import { jump, toggle, usePlaybackOrder, useQueue, type TrackData } from "~/features/player";
import { moveQueueTrack, QueueChangedError, removeQueueTrack } from "~/features/playback";
import type { SongListItem } from "~/features/playlist";
import { FlashList } from "@shopify/flash-list";
import { useBottomSheetScrollableCreator } from "@gorhom/bottom-sheet";
import { View } from "react-native";
import Toast from "react-native-toast-message";
import { SongItem } from "~/components/song-item";
import { SongReorderList } from "~/components/song-reorder-list";
import { LayoutButton } from "~/components/layout-button";
import { Text } from "~/components/ui/text";
import log from "~/utils/logger";

interface QueueEntry {
  track: TrackData;
  canonicalIndex: number;
}

/**
 * 编辑提交后、player 的队列事件送达前，列表先展示预期结果，避免拖拽松手后条目闪回原位。
 */
interface PendingEdit {
  entries: QueueEntry[];
  settled: boolean;
}

/** 编辑完成后队列始终没有变成预期的样子（例如期间被别处改过）时，最多再等这么久就改回展示真实队列 */
const PENDING_EDIT_TIMEOUT = 1000;

const getEntryKey = (entry: QueueEntry) => `${entry.canonicalIndex}`;

function toSongData(entry: QueueEntry): SongListItem {
  return {
    title: entry.track.title!,
    duration: entry.track.duration!,
    author: "",
    bvid: entry.track.extendedData!.id,
    episode: entry.track.extendedData!.episode,
  };
}

function hasSameTracks(left: QueueEntry[], right: QueueEntry[]) {
  return left.length === right.length && left.every((entry, index) => entry.track.id === right[index].track.id);
}

export function PlayerQueueList({ wide = false }: { wide?: boolean }) {
  const isInsidePage = useContext(InsidePageContext);
  const queue = useQueue();
  const playbackOrder = usePlaybackOrder();
  const renderScrollComponent = useBottomSheetScrollableCreator();
  const editing = useQueueEditorStore(state => state.editing);
  const setEditing = useQueueEditorStore(state => state.setEditing);
  useUnmountCleanup(() => setEditing(false));
  const collapsePlayer = useCollapsePlayer();
  const [pendingEdit, setPendingEdit] = useState<PendingEdit | null>(null);
  const [dragging, setDragging] = useState(false);

  /**
   * 按播放顺序展示队列：随机模式下这就是「打乱后的列表」，当前曲目在首位。
   *
   * `queue` 与 `playbackOrder` 来自两个独立的订阅，队列变化时可能有一帧不同步，
   * 所以长度不匹配时退回 canonical 顺序，避免渲染出空洞。
   */
  const orderedQueue = useMemo<QueueEntry[]>(() => {
    if (playbackOrder.length !== queue.length) {
      return queue.map((track, index) => ({ track, canonicalIndex: index }));
    }
    return playbackOrder.map(canonicalIndex => ({ track: queue[canonicalIndex], canonicalIndex }));
  }, [queue, playbackOrder]);

  // 队列已经变成预期的样子，不再需要预期结果
  if (pendingEdit?.settled && hasSameTracks(orderedQueue, pendingEdit.entries)) {
    setPendingEdit(null);
  }

  const entries = pendingEdit?.entries ?? orderedQueue;
  const busy = !!pendingEdit && !pendingEdit.settled;

  async function runEdit(expected: QueueEntry[], edit: () => Promise<void>) {
    const pending: PendingEdit = { entries: expected, settled: false };
    setPendingEdit(pending);
    try {
      await edit();
      setPendingEdit(current => (current === pending ? { ...pending, settled: true } : current));
      setTimeout(() => {
        setPendingEdit(current => (current?.entries === expected ? null : current));
      }, PENDING_EDIT_TIMEOUT);
    } catch (e) {
      setPendingEdit(current => (current === pending ? null : current));
      if (e instanceof QueueChangedError) {
        Toast.show({ type: "info", text1: "播放队列已变化", text2: "请重新操作" });
        return;
      }
      log.error("编辑播放队列失败：" + e);
      Toast.show({ type: "error", text1: "编辑播放队列失败", text2: String((e as Error)?.message ?? e) });
    }
  }

  function handleReorder(next: QueueEntry[], from: number, to: number) {
    const entry = entries[from];
    void runEdit(next, () =>
      moveQueueTrack(from, to, { canonicalIndex: entry.canonicalIndex, trackId: entry.track.id }),
    );
  }

  function handleRemove(entry: QueueEntry) {
    const next = entries.filter(item => item !== entry);
    void runEdit(next, async () => {
      const { queueCleared } = await removeQueueTrack({
        canonicalIndex: entry.canonicalIndex,
        trackId: entry.track.id,
      });
      if (queueCleared) {
        // 删除了最后一首曲目：没有播放队列了，收起播放器
        collapsePlayer();
      }
    });
  }

  return (
    <View className={"pb-2 md:py-0 flex-1"}>
      <View
        className={
          wide
            ? "flex-row items-center justify-between ps-4 pe-2.5 h-16"
            : "flex-row items-center justify-between ps-4 pe-2.5 h-14"
        }
      >
        {wide ? (
          <View className="flex-row items-baseline gap-3">
            <Text className="text-base font-bold text-typography-700">播放队列</Text>
            <Text className="text-sm text-typography-500">{`共 ${entries.length} 首`}</Text>
          </View>
        ) : (
          <Text className="text-sm text-typography-500">{`共 ${entries.length} 首`}</Text>
        )}
        <LayoutButton
          iconName={editing ? "fa6-solid:check" : "fa6-solid:pen"}
          iconSize={18}
          aria-label={editing ? "完成编辑播放队列" : "编辑播放队列"}
          disabled={dragging}
          onPress={() => setEditing(!editing)}
        />
      </View>
      {editing ? (
        <SongReorderList
          items={entries}
          keyExtractor={getEntryKey}
          getSongData={toSongData}
          bottomInset={0}
          disabled={busy}
          onDraggingChange={setDragging}
          onReorder={handleReorder}
          renderActions={entry => (
            <LayoutButton
              iconName="fa6-solid:trash"
              iconSize={18}
              aria-label={`从播放队列移除 ${entry.track.title ?? ""}`}
              disabled={busy || dragging}
              onPress={() => handleRemove(entry)}
            />
          )}
        />
      ) : (
        <FlashList
          data={entries}
          className={"md:py-2.5"}
          keyExtractor={getEntryKey}
          {...(!isInsidePage && { renderScrollComponent: renderScrollComponent })}
          renderItem={({ item, index }) => (
            <SongItem
              data={toSongData(item)}
              index={index + 1}
              onRequestPlay={() => jump(item.canonicalIndex)}
              onToggle={() => toggle()}
            />
          )}
        />
      )}
    </View>
  );
}
