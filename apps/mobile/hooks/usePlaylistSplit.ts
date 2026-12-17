import { useSafeAreaInsets } from "react-native-safe-area-context";
import { USE_NATIVE_TABS } from "~/constants/platform";
import { breakpoints, getSideTabListWidth } from "~/constants/styles";
import type { PaneInfo } from "~/hooks/usePane";
import { useTabSafeAreaInsets } from "~/hooks/useTabSafeAreaInsets";
import { useWindowSize } from "~/hooks/useWindowSize";

// 短边不到这个值的窗口（横屏手机、折叠屏外屏）高度太矮，沿用详情页自己的「封面｜曲目」双栏。
const MIN_SHORT_SIDE = 600;
const LIST_MIN_WIDTH = 280;
const DETAIL_MIN_WIDTH = 320;
// 宽屏（平板横屏、桌面浏览器）上列表栏不再跟着变宽，把空间留给详情。
const LIST_WIDE_WIDTH = 360;

export interface PlaylistSplitInput {
  windowWidth: number;
  windowHeight: number;
  /** 标签页内容区左边缘在窗口里的位置，即自绘侧边标签栏占掉的宽度；原生标签栏下为 0。 */
  contentLeft: number;
  /** 标签页内容区自己的左右安全区。 */
  insetLeft: number;
  insetRight: number;
}

export interface PlaylistSplit {
  /** 列表栏的整体宽度，含它左侧的安全区。 */
  listWidth: number;
  list: PaneInfo;
  detail: PaneInfo;
}

/**
 * 「歌单」标签页的列表 / 详情分栏尺寸；窗口不适合分栏时返回 null。
 *
 * 窗口宽度不到 lg 时分界线压在窗口正中：横向折叠屏的折痕就在那里，两栏各占一块屏。
 */
export function getPlaylistSplit({
  windowWidth,
  windowHeight,
  contentLeft,
  insetLeft,
  insetRight,
}: PlaylistSplitInput): PlaylistSplit | null {
  if (windowWidth < breakpoints.sm || Math.min(windowWidth, windowHeight) < MIN_SHORT_SIDE) {
    return null;
  }

  const preferred = windowWidth >= breakpoints.lg ? LIST_WIDE_WIDTH + insetLeft : windowWidth / 2 - contentLeft;
  const listWidth = Math.max(preferred, LIST_MIN_WIDTH + insetLeft);
  const detailWidth = windowWidth - contentLeft - listWidth - insetRight;
  if (detailWidth < DETAIL_MIN_WIDTH) {
    return null;
  }

  return {
    listWidth,
    list: { width: listWidth - insetLeft, edges: { left: true, right: false } },
    detail: { width: detailWidth, edges: { left: false, right: true } },
  };
}

export function usePlaylistSplit() {
  const { width, height } = useWindowSize();
  const rootInsets = useSafeAreaInsets();
  const tabInsets = useTabSafeAreaInsets();
  const sideTabListWidth = USE_NATIVE_TABS ? 0 : getSideTabListWidth(width);

  return getPlaylistSplit({
    windowWidth: width,
    windowHeight: height,
    // 和 app/(main)/_layout.tsx 里侧边标签栏的宽度保持一致：栏宽加上它吃掉的左侧安全区。
    contentLeft: sideTabListWidth > 0 ? sideTabListWidth + rootInsets.left : 0,
    insetLeft: tabInsets.left,
    insetRight: tabInsets.right,
  });
}
