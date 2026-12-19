import React from "react";
import { View } from "react-native";
import { useRawThemeValues } from "~/components/ui/gluestack-ui-provider/theme";
import { Icon } from "~/components/icon";
import { Pressable } from "~/components/ui/pressable";
import { Text } from "~/components/ui/text";
import { ButtonOuter } from "~/components/ui/button";
import { IS_ANDROID_RIPPLE_ENABLED } from "~/constants/platform";
import { usePlayerControlActions } from "./player-control-actions";

export function PlayerActionButtons() {
  const { colorValue } = useRawThemeValues();
  const { buttonItems, speedValue } = usePlayerControlActions();
  const items = buttonItems.filter(item => item.show);

  return (
    <View className="mt-6 flex-row gap-2">
      {items.map(item => (
        // ButtonOuter 只在 Android 上裁切水波纹。圆角两层都写：Web / iOS 上外层不裁切，焦点环不会被吃掉。
        <ButtonOuter key={item.key} className="flex-1 min-w-0 rounded-xl">
          <Pressable
            disabled={item.disabled}
            onPress={item.action}
            accessibilityRole="button"
            aria-label={item.key === "speed" ? `播放速度，当前 ${speedValue.toFixed(2)}x` : item.text}
            // min-h 而不是固定高度：系统字号放大后标签会折行，按钮要能跟着长高
            className={
              "grow min-h-14 items-center justify-center gap-1 rounded-xl bg-background-100 px-1 py-2 " +
              // 和 ui/pressable 一致：Android 用水波纹反馈，其他平台用底色变化
              (IS_ANDROID_RIPPLE_ENABLED ? "" : "hover:bg-background-200 active:bg-background-200 ") +
              (item.disabled ? "opacity-40" : "")
            }
          >
            <View className="min-h-5 items-center justify-center">
              {item.key === "speed" ? (
                <Text className="text-sm text-primary-500" style={{ fontFamily: "Roboto_700Bold" }}>
                  {speedValue.toFixed(2) + "x"}
                </Text>
              ) : (
                <Icon name={item.icon} size={item.iconSize ?? 18} color={colorValue("--color-primary-500")} />
              )}
            </View>
            <Text className="text-center text-[11px] leading-tight text-typography-600">{item.text}</Text>
          </Pressable>
        </ButtonOuter>
      ))}
    </View>
  );
}
