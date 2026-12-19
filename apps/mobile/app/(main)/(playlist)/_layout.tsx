import { Stack } from "expo-router";
import { StyleSheet, View } from "react-native";
import { PlaylistList } from "~/components/playlist-list";
import { useRawThemeValues } from "~/components/ui/gluestack-ui-provider/theme";
import { PaneContext } from "~/hooks/usePane";
import { usePlaylistSplit } from "~/hooks/usePlaylistSplit";

export const unstable_settings = {
  // 冷深链 / Web 刷新详情页时，仍在栈底保留歌单列表（分栏时显示占位页）。
  anchor: "playlist",
};

export default function StackLayout() {
  const split = usePlaylistSplit();
  const { colorValue } = useRawThemeValues();

  // 窗口够大时左边常驻歌单列表，右边是导航栈（详情 / 元数据编辑）。
  // 导航栈在两种形态下都处于同一个位置：折叠屏开合、窗口缩放时栈状态和页面都不会重建。
  return (
    <View style={styles.root}>
      {split && (
        <View
          style={[styles.list, { width: split.listWidth, borderRightColor: colorValue("--color-typography-700", 0.1) }]}
        >
          <PaneContext.Provider value={split.list}>
            <PlaylistList />
          </PaneContext.Provider>
        </View>
      )}
      <View style={styles.detail}>
        <PaneContext.Provider value={split ? split.detail : null}>
          <Stack>
            <Stack.Screen
              name="playlist"
              options={{
                title: "歌单",
                headerShown: false,
              }}
            />
            <Stack.Screen
              name="detail/[id]"
              options={{
                title: "歌单详情",
                headerShown: false,
                // 分栏时换歌单是原地替换详情，不需要转场；返回手势只会退到空白占位，也一并关掉。
                animation: split ? "none" : "default",
                gestureEnabled: !split,
              }}
            />
            <Stack.Screen
              name="meta/[id]"
              options={{
                title: "歌单元数据编辑",
                headerShown: false,
              }}
            />
          </Stack>
        </PaneContext.Provider>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    flexDirection: "row",
  },
  list: {
    borderRightWidth: StyleSheet.hairlineWidth,
  },
  detail: {
    flex: 1,
    // 转场时滑入的页面不能盖到列表栏上
    overflow: "hidden",
  },
});
