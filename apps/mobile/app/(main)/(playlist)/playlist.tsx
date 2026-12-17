import React from "react";
import { View } from "react-native";
import { Icon } from "~/components/icon";
import { PlaylistList } from "~/components/playlist-list";
import { useRawThemeValues } from "~/components/ui/gluestack-ui-provider/theme";
import { Text } from "~/components/ui/text";
import { usePane } from "~/hooks/usePane";
import { useTabSafeAreaInsets } from "~/hooks/useTabSafeAreaInsets";

// 分栏时列表由 layout 常驻渲染在左栏，这个页面是右栏导航栈的栈底，只负责在没选歌单时占位。
function DetailPlaceholder() {
  const safeAreaStyle = useTabSafeAreaInsets(true);
  const { colorValue } = useRawThemeValues();

  return (
    <View className="flex-1 items-center justify-center gap-4" style={safeAreaStyle}>
      <Icon name="fa6-solid:list" size={32} color={colorValue("--color-typography-700", 0.3)} />
      <Text className="leading-normal text-sm font-semibold color-typography-500">选择一个歌单查看详情</Text>
    </View>
  );
}

export default function Page() {
  return usePane() ? <DetailPlaceholder /> : <PlaylistList />;
}
