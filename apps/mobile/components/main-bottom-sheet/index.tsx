import React, { useCallback, useMemo, useRef, useEffect } from "react";
import { BottomSheetBackdrop, BottomSheetModal, BottomSheetView } from "@gorhom/bottom-sheet";
import type { BottomSheetBackdropProps } from "@gorhom/bottom-sheet";
import { useBottomSheetStore } from "~/store/bottom-sheet";
import { useRawThemeValues } from "~/components/ui/gluestack-ui-provider/theme";
import Toast from "react-native-toast-message";
import { toastConfig } from "~/components/notify-toast";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { DEBUG_COLOR } from "./constants";
import { PlayerControl } from "./components/player-control";
import { useQueueEditorStore } from "./stores";

const ACTIVE_OFFSET_Y = [-1, 1];
const LOCKED_ACTIVE_OFFSET_Y = [-100000, 100000];

export function MainBottomSheet() {
  const edgeInsets = useSafeAreaInsets();
  const bottomSheetRef = useRef<BottomSheetModal>(null);
  const { isOpen, close } = useBottomSheetStore();
  const queueEditing = useQueueEditorStore(state => state.editing);
  const setQueueEditing = useQueueEditorStore(state => state.setEditing);

  // 主题色调用
  const { colorValue } = useRawThemeValues();

  // 设置可用的快照点（0 = 关闭，1 = 全屏）
  const snapPoints = useMemo(() => ["100%"], []);

  const renderBackdrop = useCallback(
    (props: BottomSheetBackdropProps) => <BottomSheetBackdrop {...props} appearsOnIndex={0} disappearsOnIndex={-1} />,
    [],
  );

  useEffect(() => {
    // console.log(isOpen);
    if (isOpen) {
      bottomSheetRef.current?.present();
    } else {
      bottomSheetRef.current?.dismiss();
    }
  }, [isOpen]);

  return (
    <BottomSheetModal
      ref={bottomSheetRef}
      index={0}
      snapPoints={snapPoints}
      backdropComponent={renderBackdrop}
      enablePanDownToClose
      onDismiss={() => {
        close();
        setQueueEditing(false);
      }}
      handleComponent={null}
      enableDynamicSizing={false}
      backgroundStyle={{ backgroundColor: colorValue("--color-background-0"), borderRadius: 0 }}
      // 编辑播放队列时，竖向拖动留给列表滚动和拖拽排序：面板的内容拖动手势永远达不到激活距离，
      // 只能通过「收起」按钮关闭。不改用 enableContentPanningGesture，是因为它切换时
      // gorhom 会换掉内容的包装组件，整个播放器界面被重新挂载（标签页回到「正在播放」）。
      activeOffsetY={queueEditing ? LOCKED_ACTIVE_OFFSET_Y : ACTIVE_OFFSET_Y}
      failOffsetX={[-5, 5]}
    >
      <BottomSheetView className={"w-full h-full flex-1 " + DEBUG_COLOR[2]}>
        <PlayerControl />
      </BottomSheetView>
      <Toast config={toastConfig} topOffset={edgeInsets.top} />
    </BottomSheetModal>
  );
}
