import { useWindowDimensions } from "react-native";

// 和 NativeWind（react-native-css）的视口断点读同一个来源：两者都订阅 Dimensions 的 change 事件，
// 会在同一次渲染里一起更新。
// 原生端以前读 useSafeAreaFrame，用来绕开 https://github.com/facebook/react-native/issues/41918
// （Android edge-to-edge 下 window 高度不含导航栏）。但它在旋转后比 Dimensions 晚最多几百毫秒才更新，
// 和 sm: / md: 断点类、或其他组件里的断点判断混用时，会拼出半横半竖的布局。
// RN 0.88 的 Android 改从 WindowMetrics 取窗口尺寸，edge-to-edge 下已包含系统栏，#41918 不再出现。
export function useWindowSize(): { width: number; height: number } {
  return useWindowDimensions();
}
