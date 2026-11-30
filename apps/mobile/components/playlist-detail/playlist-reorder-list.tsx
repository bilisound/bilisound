import * as Haptics from "expo-haptics";
import { memo, useCallback, useMemo, useState, type ReactNode } from "react";
import { FlatList, I18nManager, Platform, StyleSheet, View } from "react-native";
import { GestureDetector, GestureStateManager, usePanGesture } from "react-native-gesture-handler";
import Animated, {
  clamp,
  measure,
  scrollTo,
  useAnimatedReaction,
  useAnimatedRef,
  useAnimatedStyle,
  useDerivedValue,
  useFrameCallback,
  useScrollOffset,
  useSharedValue,
  type FrameInfo,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";

import { Icon } from "~/components/icon";
import { SongItem } from "~/components/song-item";
import { useRawThemeValues } from "~/components/ui/gluestack-ui-provider/theme";
import type { PlaylistTrack } from "~/features/playlist";

const ROW_HEIGHT = 64;
const HANDLE_SIZE = 44;
const ROW_PADDING = 16;
const MAX_SCROLL_SPEED = 1400;
const IS_RTL = I18nManager.isRTL;

interface PlaylistReorderListProps {
  tracks: PlaylistTrack[];
  header: ReactNode;
  bottomInset: number;
  disabled: boolean;
  onReorder: (tracks: PlaylistTrack[]) => void;
  onDraggingChange: (dragging: boolean) => void;
}

interface Drag {
  from: number;
  viewportTop: number;
  grabOffset: number;
}

function moveTrack(tracks: PlaylistTrack[], from: number, to: number) {
  if (from === to) return tracks;
  const reordered = tracks.slice();
  const [track] = reordered.splice(from, 1);
  reordered.splice(to, 0, track);
  return reordered;
}

const TrackRow = memo(function TrackRow({
  track,
  index,
  count,
  onMove,
}: {
  track: PlaylistTrack;
  index: number;
  count: number;
  onMove?: (from: number, to: number) => void;
}) {
  const { colorValue } = useRawThemeValues();
  const keyboardEnabled = Platform.OS === "web" && !!onMove;

  return (
    <SongItem
      data={track}
      index={index + 1}
      interactive={false}
      trailing={
        <View
          accessible
          tabIndex={keyboardEnabled ? 0 : undefined}
          onKeyDown={
            keyboardEnabled
              ? event => {
                  const { altKey, key } = event.nativeEvent;
                  if (altKey && (key === "ArrowUp" || key === "ArrowDown")) {
                    event.preventDefault();
                    onMove?.(index, index + (key === "ArrowUp" ? -1 : 1));
                  }
                }
              : undefined
          }
          accessibilityRole="adjustable"
          accessibilityLabel={`调整 ${track.title} 的顺序`}
          accessibilityHint={Platform.OS === "web" ? "按住 Alt 和上下方向键移动曲目" : undefined}
          aria-valuemin={1}
          aria-valuemax={count}
          aria-valuenow={index + 1}
          accessibilityActions={[
            { name: "decrement", label: "上移" },
            { name: "increment", label: "下移" },
          ]}
          onAccessibilityAction={({ nativeEvent }) => {
            onMove?.(index, index + (nativeEvent.actionName === "decrement" ? -1 : 1));
          }}
          className="web:cursor-grab web:touch-none web:select-none"
          style={styles.handle}
        >
          <Icon name="fa6-solid:grip-lines" size={20} color={colorValue("--color-typography-700")} />
        </View>
      }
    />
  );
});

export function PlaylistReorderList({
  tracks,
  header,
  bottomInset,
  disabled,
  onReorder,
  onDraggingChange,
}: PlaylistReorderListProps) {
  const { colorValue } = useRawThemeValues();
  const [preview, setPreview] = useState<{ from: number; to: number } | null>(null);
  const [headerHeight, setHeaderHeight] = useState(0);
  const viewport = useAnimatedRef<View>();
  const list = useAnimatedRef<FlatList<PlaylistTrack>>();
  const scrollOffset = useScrollOffset(list);
  const viewportHeight = useSharedValue(0);
  const pointerY = useSharedValue(0);
  const candidate = useSharedValue<Drag | null>(null);
  const activeDrag = useSharedValue<Drag | null>(null);
  const count = tracks.length;
  const contentHeight = headerHeight + count * ROW_HEIGHT + bottomInset;

  const move = useCallback(
    (from: number, to: number) => {
      if (from !== to && to >= 0 && to < count && !disabled) {
        onReorder(moveTrack(tracks, from, to));
      }
    },
    [count, disabled, onReorder, tracks],
  );

  function liftTrack(from: number) {
    setPreview({ from, to: from });
    onDraggingChange(true);
    if (Platform.OS !== "web") {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
  }

  function dropTrack(from: number, to: number) {
    move(from, to);
    setPreview(null);
    onDraggingChange(false);
  }

  const dropIndex = useDerivedValue(() => {
    const drag = activeDrag.value;
    if (!drag) return -1;
    const center = clamp(pointerY.value - drag.grabOffset + ROW_HEIGHT / 2, 0, viewportHeight.value);
    return clamp(Math.floor((center + scrollOffset.value - headerHeight) / ROW_HEIGHT), 0, count - 1);
  });

  const updatePreview = useCallback((to: number) => {
    setPreview(current => current && { ...current, to });
  }, []);

  useAnimatedReaction(
    () => dropIndex.value,
    to => {
      if (to >= 0) scheduleOnRN(updatePreview, to);
    },
  );

  useFrameCallback(
    useCallback(
      ({ timeSincePreviousFrame }: FrameInfo) => {
        "worklet";
        if (!activeDrag.value || viewportHeight.value <= 0 || timeSincePreviousFrame == null) return;
        const height = viewportHeight.value;
        const edge = Math.min(ROW_HEIGHT * 1.25, height / 3);
        const speed =
          clamp((pointerY.value - height + edge) / edge, 0, 1) - clamp((edge - pointerY.value) / edge, 0, 1);
        const current = scrollOffset.value;
        const next = clamp(
          current + (speed * MAX_SCROLL_SPEED * Math.min(timeSincePreviousFrame, 32)) / 1000,
          0,
          Math.max(0, contentHeight - height),
        );
        if (speed && next !== current) scrollTo(list, 0, next, false);
      },
      [activeDrag, contentHeight, list, pointerY, scrollOffset, viewportHeight],
    ),
  );

  const pan = usePanGesture({
    enabled: !disabled,
    maxPointers: 1,
    activateAfterLongPress: 180,
    activeCursor: "grabbing",
    shouldCancelWhenOutside: false,
    onBegin: ({ absoluteX, absoluteY, handlerTag }) => {
      "worklet";
      candidate.value = null;
      const bounds = measure(viewport);
      if (!bounds) {
        GestureStateManager.fail(handlerTag);
        return;
      }
      const x = absoluteX - bounds.pageX;
      const distanceFromEnd = IS_RTL ? x : bounds.width - x;
      const y = absoluteY - bounds.pageY;
      const rowY = y + scrollOffset.value - headerHeight;
      const from = Math.floor(rowY / ROW_HEIGHT);
      const grabOffset = rowY - from * ROW_HEIGHT;
      if (
        distanceFromEnd < ROW_PADDING ||
        distanceFromEnd > ROW_PADDING + HANDLE_SIZE ||
        from < 0 ||
        from >= count ||
        Math.abs(grabOffset - ROW_HEIGHT / 2) > HANDLE_SIZE / 2
      ) {
        GestureStateManager.fail(handlerTag);
        return;
      }
      candidate.value = { from, viewportTop: bounds.pageY, grabOffset };
      pointerY.value = y;
    },
    onActivate: () => {
      "worklet";
      if (!candidate.value) return;
      activeDrag.value = candidate.value;
      scheduleOnRN(liftTrack, candidate.value.from);
    },
    onUpdate: ({ absoluteY }) => {
      "worklet";
      if (activeDrag.value) pointerY.value = absoluteY - activeDrag.value.viewportTop;
    },
    onDeactivate: ({ canceled }) => {
      "worklet";
      const drag = activeDrag.value;
      if (!drag) return;
      scheduleOnRN(dropTrack, drag.from, canceled ? drag.from : dropIndex.value);
      activeDrag.value = null;
    },
  });

  const overlayStyle = useAnimatedStyle(() => ({
    transform: [
      {
        translateY: clamp(
          pointerY.value - (activeDrag.value?.grabOffset ?? 0),
          0,
          Math.max(0, viewportHeight.value - ROW_HEIGHT),
        ),
      },
    ],
  }));
  const visibleTracks = useMemo(
    () => (preview ? moveTrack(tracks, preview.from, preview.to) : tracks),
    [preview, tracks],
  );
  const lifted = preview ? tracks[preview.from] : undefined;

  // Keep the pan and floating row mounted when the source cell scrolls out of the render window.
  return (
    <View style={styles.column}>
      <GestureDetector gesture={pan} touchAction="pan-y" userSelect="auto">
        <Animated.View
          ref={viewport}
          collapsable={false}
          onLayout={event => viewportHeight.set(event.nativeEvent.layout.height)}
          style={styles.viewport}
        >
          <Animated.FlatList
            ref={list}
            data={visibleTracks}
            keyExtractor={track => String(track.id)}
            getItemLayout={(_, index) => ({ length: ROW_HEIGHT, offset: headerHeight + index * ROW_HEIGHT, index })}
            windowSize={7}
            scrollEnabled={!preview}
            contentContainerStyle={{ paddingBottom: bottomInset }}
            scrollIndicatorInsets={{ bottom: Number.MIN_VALUE }}
            ListHeaderComponent={
              <View onLayout={event => setHeaderHeight(event.nativeEvent.layout.height)}>{header}</View>
            }
            renderItem={({ item, index }) =>
              item.id === lifted?.id ? (
                <View style={styles.placeholder} />
              ) : (
                <TrackRow track={item} index={index} count={count} onMove={preview || disabled ? undefined : move} />
              )
            }
          />
          {lifted && preview && (
            <Animated.View
              pointerEvents="none"
              aria-hidden
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
              style={[styles.overlay, { backgroundColor: colorValue("--color-background-50") }, overlayStyle]}
            >
              <TrackRow track={lifted} index={preview.to} count={count} />
            </Animated.View>
          )}
        </Animated.View>
      </GestureDetector>
    </View>
  );
}

const styles = StyleSheet.create({
  column: { flex: 1, minWidth: 0 },
  viewport: { flex: 1, overflow: "hidden" },
  handle: { width: HANDLE_SIZE, height: HANDLE_SIZE, alignItems: "center", justifyContent: "center" },
  placeholder: { height: ROW_HEIGHT },
  overlay: { position: "absolute", top: 0, left: 0, right: 0, borderRadius: 8 },
});
