// iOS 26+ 专用布局：原生 Liquid Glass 标签栏，迷你播放器放在 NativeTabs.BottomAccessory 里。
import { NativeTabs } from "expo-router/native-tabs";
import React from "react";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";
import { Icon } from "~/components/icon";
import { Image } from "~/components/image";
import { Text } from "~/components/ui/text";
import { useRawThemeValues } from "~/components/ui/gluestack-ui-provider/theme";
import { YuruChara } from "~/components/yuru-chara";
import { PLACEHOLDER_AUDIO } from "~/constants/playback";
import { useAppearanceConfig } from "~/features/config";
import { toggle, useCurrentTrack, useIsPlaying, usePlaybackState } from "~/features/player";
import { useBottomSheetStore } from "~/store/bottom-sheet";
import { convertToHTTPS } from "~/utils/string";

function MiniPlayer() {
  const placement = NativeTabs.BottomAccessory.usePlacement();
  const { colorValue } = useRawThemeValues();
  const currentTrack = useCurrentTrack();
  const isPlaying = useIsPlaying();
  const playbackState = usePlaybackState();
  const open = useBottomSheetStore(state => state.open);

  if (!currentTrack) {
    return null;
  }

  const isInline = placement === "inline";
  const isBusy = playbackState === "STATE_BUFFERING" || currentTrack.uri === PLACEHOLDER_AUDIO;
  const accent = colorValue("--color-accent-500");

  return (
    <View style={styles.root}>
      <Pressable
        style={styles.body}
        accessibilityHint="打开当前播放详情"
        accessibilityLabel={currentTrack.title ? `当前播放，${currentTrack.title}` : "当前播放"}
        accessibilityRole="button"
        onPress={() => open()}
      >
        <Image
          source={currentTrack.artworkUri ? convertToHTTPS(currentTrack.artworkUri) : undefined}
          style={isInline ? styles.artworkInline : styles.artwork}
        />
        <Text style={styles.title} isTruncated>
          {currentTrack.title}
        </Text>
      </Pressable>
      <Pressable
        style={styles.playButton}
        accessibilityLabel={isPlaying ? "暂停当前播放" : "播放当前曲目"}
        accessibilityRole="button"
        accessibilityState={{ busy: isBusy }}
        onPress={() => toggle()}
      >
        {isBusy ? (
          <ActivityIndicator color={accent} />
        ) : (
          <Icon name={isPlaying ? "fa6-solid:pause" : "fa6-solid:play"} size={isPlaying ? 20 : 16} color={accent} />
        )}
      </Pressable>
    </View>
  );
}

export function MainNativeTabs() {
  const { showYuruChara } = useAppearanceConfig();
  const currentTrack = useCurrentTrack();
  const { colorValue } = useRawThemeValues();

  return (
    <View style={styles.flex}>
      {/* minimizeBehavior 暂定 never：滚动收起需要 react-native-screens 的 ScrollViewMarker，
          而它依赖实验性的 RNS_GAMMA_ENABLED 原生开关。底部/顶部留白统一由 JS 里每个标签页的 safe area 提供，
          所以各 Trigger 关闭 UIKit 自动内容边距，避免叠加两份。 */}
      <NativeTabs minimizeBehavior="never" sidebarAdaptable tintColor={colorValue("--color-accent-500")}>
        {currentTrack && (
          <NativeTabs.BottomAccessory>
            <MiniPlayer />
          </NativeTabs.BottomAccessory>
        )}
        <NativeTabs.Trigger name="(playlist)" disableAutomaticContentInsets>
          <NativeTabs.Trigger.Label>歌单</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon sf={{ default: "music.note.list", selected: "music.note.list" }} />
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="index" disableAutomaticContentInsets>
          <NativeTabs.Trigger.Label>查询</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon sf="magnifyingglass" />
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="settings" disableAutomaticContentInsets>
          <NativeTabs.Trigger.Label>设置</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon sf={{ default: "gearshape", selected: "gearshape.fill" }} />
        </NativeTabs.Trigger>
      </NativeTabs>
      {showYuruChara && <YuruChara />}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  root: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    paddingLeft: 12,
    paddingRight: 8,
    gap: 8,
  },
  body: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minWidth: 0,
  },
  artwork: {
    height: 32,
    aspectRatio: 16 / 9,
    borderRadius: 6,
    flexGrow: 0,
  },
  artworkInline: {
    height: 24,
    aspectRatio: 16 / 9,
    borderRadius: 4,
    flexGrow: 0,
  },
  title: {
    flex: 1,
    minWidth: 0,
  },
  playButton: {
    width: 36,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
  },
});
