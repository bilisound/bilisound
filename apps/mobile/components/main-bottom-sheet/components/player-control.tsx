import React, { useContext, useState } from "react";
import { InsidePageContext, useCollapsePlayer } from "~/components/main-bottom-sheet/utils";
import { useCurrentTrack } from "~/features/player";
import { useActionSheetStore, useQueueEditorStore } from "~/components/main-bottom-sheet/stores";
import { useBottomSheetStore } from "~/store/bottom-sheet";
import { router } from "expo-router";
import { Platform, View } from "react-native";
import { breakpoints, shadow } from "~/constants/styles";
import { LayoutButton } from "~/components/layout-button";
import * as TabsPrimitive from "@rn-primitives/tabs";
import { DEBUG_COLOR, TABS } from "~/components/main-bottom-sheet/constants";
import { Text } from "~/components/ui/text";
import { PlayerPicture } from "./player-picture";
import { PlayerQueueList } from "./player-queue-list";
import { Pressable } from "~/components/ui/pressable";
import { PlayerProgressBar } from "./player-progress-bar";
import { PlayerProgressTimer } from "./player-progress-timer";
import { PlayerControlButtons } from "./player-control-buttons";
import { PlayerActionButtons } from "./player-action-buttons";
import { PlayerControlMenu } from "./player-control-menu";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useWindowSize } from "~/hooks/useWindowSize";

export function PlayerControl() {
  const isInsidePage = useContext(InsidePageContext);
  const currentTrack = useCurrentTrack();
  const setShowActionSheet = useActionSheetStore(state => state.setShowActionSheet);
  const close = useBottomSheetStore(state => state.close);
  const [closing, setClosing] = useState(false);
  const [value, setValue] = useState<"current" | "list">("current");
  const setQueueEditing = useQueueEditorStore(state => state.setEditing);
  const collapsePlayer = useCollapsePlayer();
  const { width, height } = useWindowSize();
  const { top, left, right, bottom } = useSafeAreaInsets();

  function handleJump() {
    if (closing) {
      return;
    }
    if (!currentTrack) {
      return;
    }
    // 面板已经在收起：宽屏的操作按钮（查看详情、添加到歌单）可能已经排了一次导航，不再叠加
    if (!isInsidePage && !useBottomSheetStore.getState().isOpen) {
      return;
    }
    setQueueEditing(false);
    if (isInsidePage) {
      router.replace(`/video/${currentTrack.extendedData?.id}`);
      return;
    }
    close();
    setClosing(true);
    setTimeout(() => {
      router.navigate(`/video/${currentTrack.extendedData?.id}`);
      setClosing(false);
    }, 250);
  }

  const isHorizontal = width >= breakpoints.sm;
  const isWide = width >= breakpoints.lg && height >= 600;

  return (
    // iOS 下播放界面横屏布局问题的 workaround
    // key={`${isHorizontal}-${isWide}`}：横竖屏或宽屏布局切换时整棵重新挂载。封面等尺寸靠 onLayout 反推，
    // 不重新挂载的话，旋转后横屏的左右比例会停在和直接横屏打开时不同的状态。
    <View
      className={isWide ? "flex-row" : "flex-col sm:flex-row"}
      style={{
        width,
        height,
        ...(isWide ? {} : { paddingTop: top, paddingBottom: bottom, paddingLeft: left, paddingRight: right }),
      }}
      key={`${isHorizontal}-${isWide}`}
    >
      <View className={"absolute z-10"} style={{ left: 10 + left, top: 10 + top }}>
        <LayoutButton iconName={"fa6-solid:angle-down"} aria-label={"收起播放器"} onPress={collapsePlayer} />
      </View>
      {!isWide && (
        <View className={"absolute z-10"} style={{ right: 10 + right, top: 10 + top }}>
          <LayoutButton
            iconName={"fa6-solid:ellipsis-vertical"}
            aria-label={"更多操作"}
            onPress={() => {
              setShowActionSheet(true);
            }}
          />
        </View>
      )}
      {isWide ? (
        <>
          {/* 左栏：封面、曲目信息与播放控制 */}
          <View
            className={"flex-1 items-center bg-background-0"}
            style={{ paddingTop: top, paddingBottom: bottom, paddingLeft: left }}
          >
            <View className={"w-full max-w-[480px] flex-1 px-5 pt-16 pb-5"}>
              <PlayerPicture />
              {/* 曲目信息，可点击 */}
              {/* 预留两行标题的高度，封面尺寸不随标题长短跳变；系统字号放大时允许继续长高 */}
              <Pressable className={"min-h-[101px] justify-end gap-1 pb-1 " + DEBUG_COLOR[1]} onPress={handleJump}>
                {/* Web 端的 Text 是 <span>，不认 numberOfLines，两行截断靠 web:line-clamp-2 */}
                <Text
                  className={"leading-normal text-xl font-extrabold color-typography-700 web:line-clamp-2"}
                  numberOfLines={Platform.OS === "web" ? undefined : 2}
                >
                  {currentTrack?.title}
                </Text>

                <Text className={"leading-normal text-sm color-typography-500"} isTruncated>
                  {currentTrack?.artist}
                </Text>
              </Pressable>

              <View className={"mt-1 gap-1"}>
                {/* 进度条 */}
                <View className={"-mx-2 flex-row items-center h-4 " + DEBUG_COLOR[1]}>
                  <PlayerProgressBar />
                </View>

                {/* 播放状态 */}
                <PlayerProgressTimer wide />
              </View>

              {/* 曲目控制按钮 */}
              <PlayerControlButtons wide />

              {/* 平铺的操作按钮 */}
              <PlayerActionButtons />
            </View>
          </View>

          {/* 右栏：播放队列常驻 */}
          <View
            className={"flex-1 bg-background-50 border-l border-background-200"}
            style={{ paddingTop: top, paddingBottom: bottom, paddingRight: right }}
          >
            <PlayerQueueList wide />
          </View>
        </>
      ) : (
        <>
          {/* 左侧：曲目图片 */}
          <TabsPrimitive.Root
            value={value}
            onValueChange={next => {
              setValue(next as "current" | "list");
              if (next !== "list") {
                // 离开播放队列标签时退出编辑模式，恢复底部面板的下拉关闭手势
                setQueueEditing(false);
              }
            }}
            className={"flex-1 sm:flex-row"}
          >
            <View className={"items-center p-3 " + "sm:justify-center"}>
              <TabsPrimitive.List
                className={
                  "w-48 h-10 flex-row items-center justify-center rounded-md bg-background-100 px-1 py-0 " +
                  "sm:w-10 sm:h-56 sm:flex-col sm:px-0 sm:py-1"
                }
              >
                {TABS.map(tab => (
                  <TabsPrimitive.Trigger
                    key={tab.value}
                    value={tab.value}
                    className={
                      "flex-1 items-center justify-center rounded-xs max-sm:h-8 px-3 py-0 " +
                      "sm:w-8 sm:px-0 sm:py-3 " +
                      (value === tab.value ? "bg-background-0" : "")
                    }
                    style={{ boxShadow: value === tab.value ? shadow["sm"] : undefined }}
                    aria-label={tab.label}
                  >
                    <Text
                      className={
                        "text-sm font-medium sm:leading-tight " +
                        (value === tab.value ? "text-typography-700" : "text-typography-500")
                      }
                    >
                      {isHorizontal ? tab.label.split("").join("\n") : tab.label}
                    </Text>
                  </TabsPrimitive.Trigger>
                ))}
              </TabsPrimitive.List>
            </View>
            <TabsPrimitive.Content value="current" className={"flex-1"}>
              <PlayerPicture />
            </TabsPrimitive.Content>
            <TabsPrimitive.Content value="list" className={"flex-1"}>
              <PlayerQueueList />
            </TabsPrimitive.Content>
          </TabsPrimitive.Root>

          {/* 右侧：播放控制 */}
          <View className={"@container sm:flex-1 sm:justify-center gap-3 @sm:gap-4 " + DEBUG_COLOR[0]}>
            {/* 曲目信息，可点击 */}
            <Pressable className={"gap-1.5 @sm:gap-2 py-2 @sm:py-4 " + DEBUG_COLOR[1]} onPress={handleJump}>
              <Text
                className={"leading-normal text-lg @sm:text-xl font-extrabold color-typography-700 px-8"}
                isTruncated
              >
                {currentTrack?.title}
              </Text>

              <Text className={"leading-normal text-sm color-typography-500 px-8"}>{currentTrack?.artist}</Text>
            </Pressable>

            <View className={"gap-1.5"}>
              {/* 进度条 */}
              <View className={"flex-row items-center h-4 px-6 " + DEBUG_COLOR[1]}>
                <PlayerProgressBar />
              </View>

              {/* 播放状态 */}
              <PlayerProgressTimer />
            </View>

            {/* 曲目控制按钮 */}
            <PlayerControlButtons />
          </View>
        </>
      )}

      {/* 控制菜单 */}
      <PlayerControlMenu />
    </View>
  );
}
