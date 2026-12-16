import { createContext, forwardRef, useContext } from "react";
import { EdgeInsets, useSafeAreaInsets } from "react-native-safe-area-context";
import { USE_NATIVE_TABS } from "~/constants/platform";
import { View, type ViewInstance, ViewProps, ViewStyle } from "react-native";

export const TabSafeAreaContext = createContext<EdgeInsets>({ bottom: 0, left: 0, right: 0, top: 0 });

export function useTabSafeAreaInsets(styleValue: true): ViewStyle;
export function useTabSafeAreaInsets(styleValue?: false): EdgeInsets;
export function useTabSafeAreaInsets(styleValue = false) {
  const contextInsets = useContext(TabSafeAreaContext);
  // NativeTabs 下每个标签页内容有各自的 SafeAreaProvider，其 top/bottom 已包含悬浮标签栏与底部附件的高度，所以直接取当前页面的值。
  const providerInsets = useSafeAreaInsets();
  const edgeInsets = USE_NATIVE_TABS ? providerInsets : contextInsets;
  if (styleValue) {
    return {
      paddingLeft: edgeInsets.left,
      paddingRight: edgeInsets.right,
      paddingTop: edgeInsets.top,
      paddingBottom: edgeInsets.bottom,
    };
  }
  return edgeInsets;
}

export const TabSafeAreaView = forwardRef<ViewInstance, ViewProps>(({ children, style, ...props }, ref) => {
  const safeAreaStyle = useTabSafeAreaInsets(true);
  return (
    <View ref={ref} style={[safeAreaStyle, style]} {...props}>
      {children}
    </View>
  );
});

TabSafeAreaView.displayName = "TabSafeAreaView";
