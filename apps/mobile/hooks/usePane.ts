import { createContext, useContext } from "react";
import { useWindowSize } from "~/hooks/useWindowSize";

export interface PaneInfo {
  /** 这一栏里可用于排版的宽度（已扣除它自己那一侧的安全区）。 */
  width: number;
  /** 这一栏是否贴着标签页内容区的左 / 右边缘。不贴边的一侧由相邻的栏占着，不需要安全区。 */
  edges: { left: boolean; right: boolean };
}

/** 分栏布局里每一栏的信息；不在分栏里时为 null。 */
export const PaneContext = createContext<PaneInfo | null>(null);

export function usePane() {
  return useContext(PaneContext);
}

/**
 * 断点判断用的宽度：分栏里是当前栏的宽度，否则是窗口宽度。
 * 栏内的页面不能直接用 sm: / md: 这类视口断点，它们看的是整个窗口。
 */
export function usePaneWidth() {
  const pane = useContext(PaneContext);
  const { width } = useWindowSize();
  return pane ? pane.width : width;
}
