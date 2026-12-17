import { EdgeInsets } from "react-native-safe-area-context";
import { ScrollView, StyleProp, View, ViewStyle } from "react-native";
import React from "react";

export interface DualScrollViewProps {
  edgeInsets: EdgeInsets;
  header: React.ReactNode;
  headerContainerStyle?: ViewStyle;
  /**
   * 是否显示左侧的 header 栏。不传时按视口断点（sm）决定；
   * 页面可能被放进分栏里时由页面按自己所在栏的宽度传入，视口断点在那里不准。
   */
  showHeader?: boolean;
  list: (props: { contentContainerStyle: StyleProp<ViewStyle> }) => React.ReactNode;
}

export function DualScrollView({ edgeInsets, header, list, headerContainerStyle, showHeader }: DualScrollViewProps) {
  const headerColumn = (
    <ScrollView
      scrollIndicatorInsets={{
        bottom: Number.MIN_VALUE,
      }}
      className={showHeader === undefined ? "hidden sm:flex flex-1" : "flex-1"}
      style={{
        paddingLeft: edgeInsets.left,
      }}
    >
      <View
        style={{
          paddingLeft: 16,
          paddingRight: 16,
          paddingBottom: edgeInsets.bottom + 16,
          ...headerContainerStyle,
        }}
      >
        {header}
      </View>
    </ScrollView>
  );

  return (
    <View className={"flex-1 flex-row"}>
      {showHeader === false ? null : headerColumn}
      {list({
        contentContainerStyle: {
          paddingLeft: 0,
          paddingRight: edgeInsets.right,
          paddingBottom: edgeInsets.bottom,
        },
      })}
    </View>
  );
}
