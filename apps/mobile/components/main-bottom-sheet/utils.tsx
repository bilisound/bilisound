import React, { createContext, useContext, useEffect } from "react";
import type { TrackData } from "~/features/player";
import { PLACEHOLDER_AUDIO } from "~/constants/playback";
import { useBottomSheetStore } from "~/store/bottom-sheet";
import { router } from "expo-router";
import { BackHandler, Platform } from "react-native";
import { useQueueEditorStore } from "./stores";

export const InsidePageContext = createContext(false);

/**
 * 只在组件卸载时执行清理函数。仅用于挂载/卸载的生命周期清理（例如重置全局编辑状态），
 * 不要用它同步 props 或派生状态。调用方应传入只依赖稳定值的清理函数。
 */
export function useUnmountCleanup(cleanup: () => void) {
  // cleanup 只会在卸载时调用；故意只在挂载时注册一次，不随重渲染重新执行。
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => cleanup, []);
}

/**
 * 收起播放器：底部面板中关闭面板，独立页面（`/current`）中返回上一页。
 */
export function useCollapsePlayer() {
  const isInsidePage = useContext(InsidePageContext);
  const close = useBottomSheetStore(state => state.close);
  const setQueueEditing = useQueueEditorStore(state => state.setEditing);

  return () => {
    setQueueEditing(false);
    if (!isInsidePage) {
      close();
      return;
    }
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/");
    }
  };
}

export function isLoading(activeTrack: TrackData | null | undefined, duration: number) {
  return activeTrack?.uri === PLACEHOLDER_AUDIO || duration <= 0;
}

function MainBottomSheetCloseHostInner({ onBack }: { onBack?: () => void }) {
  const { isOpen, close } = useBottomSheetStore();

  // 拦截系统返回事件
  useEffect(() => {
    const onBackPress = () => {
      // 开启 bottom sheet 时，关闭它
      if (isOpen) {
        close();
        return true;
      }
      if (onBack) {
        onBack();
        return true;
      }
      // 普通返回
      if (router.canGoBack()) {
        router.back();
      } else {
        BackHandler.exitApp();
      }

      return true;
    };

    const backHandler = BackHandler.addEventListener("hardwareBackPress", onBackPress);
    return () => backHandler.remove();
  }, [isOpen, close, onBack]);

  return null;
}

export function MainBottomSheetCloseHost({ onBack }: { onBack?: () => void }) {
  if (Platform.OS === "web") {
    return null;
  }
  return <MainBottomSheetCloseHostInner onBack={onBack} />;
}
