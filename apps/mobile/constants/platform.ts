import { Platform } from "react-native";

export const IS_ANDROID_RIPPLE_ENABLED = Platform.OS === "android";

// Liquid Glass 标签栏与 BottomAccessory 只在 iOS 26+ 可用，因此仅此环境使用 NativeTabs，其余平台与版本沿用自绘标签栏。
export const USE_NATIVE_TABS = Platform.OS === "ios" && Number.parseInt(String(Platform.Version), 10) >= 26;
