import { Icon } from "~/components/icon";
import { FlashList } from "@shopify/flash-list";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { router, useIsFocused, useLocalSearchParams, usePreventRemove } from "expo-router";
import React, { useState } from "react";
import { Keyboard, Platform, StyleSheet, View } from "react-native";
import Toast from "react-native-toast-message";
import { DualScrollView } from "~/components/dual-scroll-view";
import { Layout, LayoutButton } from "~/components/layout";
import { Header } from "~/components/playlist-detail/Header";
import { LongPressActions } from "~/components/playlist-detail/LongPressActions";
import { SongReorderList } from "~/components/song-reorder-list";
import { SongItem } from "~/components/song-item";
import {
  AlertDialog,
  AlertDialogBackdrop,
  AlertDialogBody,
  AlertDialogContent,
  AlertDialogFooter,
  AlertDialogHeader,
} from "~/components/ui/alert-dialog";
import { Button, ButtonMonIcon, ButtonOuter, ButtonText } from "~/components/ui/button";
import { useRawThemeValues } from "~/components/ui/gluestack-ui-provider/theme";
import { Heading } from "~/components/ui/heading";
import { TextField, TextFieldAction } from "~/components/ui-next";
import { Text } from "~/components/ui/text";
import { getQueueOwnerPlaylistId, invalidateQueueOwnership, usePlaylistPlayer } from "~/features/playback";
import { useConfirm } from "~/hooks/useConfirm";
import { shouldRepeatPlaylistEditNavigation } from "~/hooks/playlistStack";
import { useTabSafeAreaInsets } from "~/hooks/useTabSafeAreaInsets";
import { usePane, usePaneWidth } from "~/hooks/usePane";
import { breakpoints } from "~/constants/styles";
import {
  getPlaylistDetail,
  getPlaylistMeta,
  reorderPlaylistDetail,
  usePlaylistEditor,
  usePlaylistSearch,
  type Playlist,
  type PlaylistTrack,
} from "~/features/playlist";
import log from "~/utils/logger";

interface ReorderDraft {
  playlistId: number;
  originalTracks: PlaylistTrack[];
  tracks: PlaylistTrack[];
}

const getTrackKey = (track: PlaylistTrack) => String(track.id);
const getTrackSongData = (track: PlaylistTrack) => track;

function extractAndProcessImgUrls(playlistDetails: PlaylistTrack[]) {
  const imgUrls = playlistDetails.map(detail => detail.imgUrl);
  return Array.from(new Set(imgUrls));
}

export default function Page() {
  const tabSafeAreaEdgeInsets = useTabSafeAreaInsets();
  const { colorValue } = useRawThemeValues();
  const { id } = useLocalSearchParams<{ id: string }>();
  const isFocused = useIsFocused();
  const playlistId = Number(id);
  const queryClient = useQueryClient();

  const { data: metaRaw, refetch: metaRefetch } = useQuery({
    queryKey: [`playlist_meta_${id}`],
    queryFn: () => getPlaylistMeta(Number(id)),
  });

  const meta: Playlist | undefined = metaRaw ?? undefined;

  const { data: playlistDetail, refetch: dataRefetch } = useQuery({
    queryKey: [`playlist_detail_${id}`],
    queryFn: () => getPlaylistDetail(Number(id)),
  });

  // 搜索功能
  const { searchQuery, setSearchQuery, filteredPlaylistDetail, getOriginalIndex } = usePlaylistSearch(playlistDetail);

  // 模态框管理
  const { dialogInfo, setDialogInfo, modalVisible, setModalVisible, handleClose, dialogCallback } = useConfirm();

  // 确认对话框包装函数
  const showConfirmDialog = (options: { title: string; description: string; onConfirm: () => Promise<void> }) => {
    setDialogInfo(prevState => ({
      ...prevState,
      title: options.title,
      description: options.description,
    }));
    dialogCallback.current = options.onConfirm;
    setModalVisible(true);
  };

  // 播放逻辑
  const { handlePlay } = usePlaylistPlayer({
    playlistId: Number(id),
    filteredPlaylistDetail,
    getOriginalIndex,
    showConfirmDialog,
  });

  // 全部数据是否已经完成加载
  const loaded = meta && playlistDetail;

  // 多选编辑逻辑
  const {
    editing,
    selected,
    isEditLocked,
    toggle,
    handleLongPress,
    handleDelete,
    handleCopy,
    selectAll,
    selectReverse,
    enterEditMode,
    exitEditMode,
  } = usePlaylistEditor({
    playlistId: Number(id),
    meta,
    playlistDetail,
    filteredPlaylistDetail,
    refetchData: async () => {
      await Promise.all([metaRefetch(), dataRefetch()]);
    },
    showConfirmDialog,
  });
  const editingHeight = 56;

  const [reorderDraft, setReorderDraft] = useState<ReorderDraft | null>(null);
  const [dragging, setDragging] = useState(false);
  const draft = !isEditLocked && reorderDraft?.playlistId === playlistId ? reorderDraft : null;
  const orderChanged = draft?.tracks.some((track, index) => track.id !== draft.originalTracks[index].id);

  const saveOrder = useMutation({
    mutationFn: ({ playlistId, orderedIds }: { playlistId: number; orderedIds: number[] }) =>
      reorderPlaylistDetail(playlistId, orderedIds),
    onSuccess: async (_, { playlistId }) => {
      if (getQueueOwnerPlaylistId() === playlistId) {
        invalidateQueueOwnership();
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: [`playlist_detail_${playlistId}`] }),
        queryClient.invalidateQueries({ queryKey: [`playlist_meta_${playlistId}`] }),
        queryClient.invalidateQueries({ queryKey: ["playlist_meta"] }),
        queryClient.invalidateQueries({ queryKey: ["playlist_meta_apply"] }),
      ]);
      setReorderDraft(current => (current?.playlistId === playlistId ? null : current));
    },
    onError: error => {
      Toast.show({ type: "error", text1: "保存顺序失败", text2: "请重新进入排序模式后重试" });
      log.error("保存曲目顺序失败：" + error);
    },
  });

  function finishReorder() {
    if (!draft || saveOrder.isPending || dragging) return;
    if (!orderChanged) {
      setReorderDraft(null);
      return;
    }
    saveOrder.mutate({ playlistId, orderedIds: draft.tracks.map(track => track.id) });
  }

  function discardReorder(onDiscarded?: () => void) {
    if (saveOrder.isPending) return;
    if (modalVisible) {
      handleClose(false);
      return;
    }
    if (!orderChanged) {
      setReorderDraft(null);
      onDiscarded?.();
      return;
    }
    showConfirmDialog({
      title: "放弃顺序修改？",
      description: "未保存的顺序修改将被丢弃。",
      onConfirm: async () => {
        setReorderDraft(null);
        onDiscarded?.();
      },
    });
  }

  usePreventRemove(!!draft || (Platform.OS !== "ios" && editing), ({ data: { action }, repeat }) => {
    if (draft) {
      // repeat 会先解除本次阻止，再重新 dispatch 被拦截的 action；取消确认则不调用它。
      discardReorder(repeat);
    } else if (shouldRepeatPlaylistEditNavigation(action)) {
      exitEditMode();
      // exitEditMode 要先提交，不能和 repeat() 触发的页面替换/卸载挤在同一次 Fabric 提交里，
      // 否则 FlashList 单元格更新与 ScreenContentWrapper 重挂载冲突，会报 addViewAt / child already has a parent。
      requestAnimationFrame(repeat);
    } else {
      // 返回类动作：只退出编辑留在详情，与 develop 行为一致。
      exitEditMode();
    }
  });

  // 分栏时这个页面在右栏里，按所在栏而不是窗口的宽度排版。
  const pane = usePane();
  const paneWidth = usePaneWidth();
  const isDual = paneWidth >= breakpoints.sm;
  const isDeleteButtonIcon = paneWidth < breakpoints.md;

  // 菜单管理
  const [showActionSheet, setShowActionSheet] = useState(false);
  // const [showSelectActionSheet, setShowSelectActionSheet] = useState(false);

  const listArea = (playlistDetail?.length || 0) > 0 && (
    <View className="px-4 pb-2">
      <TextField
        accessibilityHint="输入关键词后过滤当前歌单内的歌曲"
        accessibilityLabel="过滤歌曲或作者"
        containerStyle={styles.filterInput}
        inputStyle={styles.filterInputText}
        left={<Icon name="fa6-solid:filter" size={16} color={colorValue("--color-primary-500")} />}
        onChangeText={setSearchQuery}
        placeholder="过滤歌曲或作者……"
        right={
          searchQuery.length > 0 && (
            <TextFieldAction
              accessibilityLabel="清空歌曲过滤条件"
              onPress={() => {
                setSearchQuery("");
              }}
              size="md"
            >
              <Icon name="fa6-solid:xmark" size={20} color={colorValue("--color-typography-700")} />
            </TextFieldAction>
          )
        }
        size="md"
        value={searchQuery}
      />
      {!!searchQuery.trim() && (
        <View className="flex-row items-center justify-between mt-3 px-1">
          <Text className="text-sm text-typography-500">过滤后有 {filteredPlaylistDetail.length} 首歌曲</Text>
        </View>
      )}
    </View>
  );

  const images = playlistDetail ? extractAndProcessImgUrls(playlistDetail) : [];
  const compactHeader = loaded && !isDual && (
    <Header
      className="px-4 pb-4"
      meta={meta}
      detail={playlistDetail}
      images={images}
      showPlayButton={playlistDetail.length > 0}
      onPlay={() => handlePlay()}
    />
  );

  return (
    <Layout
      title={"查看详情"}
      leftAccessories={
        // 分栏时列表一直在左栏，不需要返回；排序中仍要留一个放弃修改的入口。
        !pane ? (
          "BACK_BUTTON"
        ) : draft ? (
          <LayoutButton iconName="fa6-solid:xmark" aria-label="放弃排序" onPress={() => discardReorder()} />
        ) : undefined
      }
      onBack={draft && isFocused ? () => discardReorder() : undefined}
      rightAccessories={
        draft ? (
          <LayoutButton
            iconName="fa6-solid:check"
            aria-label="完成"
            disabled={dragging || saveOrder.isPending}
            onPress={finishReorder}
          />
        ) : editing ? (
          <LayoutButton iconName={"fa6-solid:check"} aria-label={"完成"} onPress={exitEditMode} />
        ) : (
          <LayoutButton
            iconName={"fa6-solid:ellipsis-vertical"}
            aria-label={"更多操作"}
            onPress={() => {
              setShowActionSheet(true);
            }}
          />
        )
      }
      edgeInsets={{ ...tabSafeAreaEdgeInsets, bottom: 0 }}
    >
      {/* 内容区 */}
      {loaded ? (
        <DualScrollView
          showHeader={isDual}
          edgeInsets={{ left: 0, right: 0, top: 0, bottom: 0 }}
          header={
            <Header
              meta={meta}
              detail={playlistDetail}
              images={images}
              showPlayButton={playlistDetail.length > 0}
              onPlay={() => handlePlay()}
            />
          }
          headerContainerStyle={{
            paddingBottom: tabSafeAreaEdgeInsets.bottom + 16,
          }}
          list={({ contentContainerStyle }) =>
            draft ? (
              <SongReorderList
                items={draft.tracks}
                keyExtractor={getTrackKey}
                getSongData={getTrackSongData}
                header={compactHeader}
                bottomInset={tabSafeAreaEdgeInsets.bottom}
                disabled={saveOrder.isPending}
                onDraggingChange={setDragging}
                onReorder={tracks => setReorderDraft(current => current && { ...current, tracks })}
              />
            ) : (
              <FlashList
                contentContainerStyle={{
                  ...contentContainerStyle,
                  paddingBottom: tabSafeAreaEdgeInsets.bottom + (editing ? editingHeight : 0),
                }}
                scrollIndicatorInsets={{
                  bottom: Number.MIN_VALUE,
                }}
                data={filteredPlaylistDetail}
                extraData={[editing, selected.size, searchQuery]}
                renderItem={({ item, index }) => (
                  <SongItem
                    data={item}
                    index={item.originalIndex + 1}
                    onRequestPlay={() => handlePlay(index)}
                    onToggle={() => toggle(index)}
                    onLongPress={() => handleLongPress(index)}
                    isChecking={editing}
                    isChecked={selected.has(index)}
                  />
                )}
                ListHeaderComponent={
                  <View>
                    {compactHeader}
                    {listArea}
                  </View>
                }
              />
            )
          }
        />
      ) : null}

      {loaded && !draft ? (
        <View
          className={`bg-background-0 border-t border-background-50 ${editing ? "flex" : "hidden"} absolute left-0 bottom-0 w-full`}
          style={{ height: tabSafeAreaEdgeInsets.bottom + editingHeight }}
        >
          <View className={"flex-row items-center justify-between gap-2 px-2"} style={{ height: editingHeight }}>
            <View className={"flex-row items-center gap-2"}>
              <ButtonOuter>
                <Button variant={"ghost"} onPress={selectAll} className={"px-4"}>
                  <ButtonMonIcon name={"fa6-solid:check-double"} />
                  <ButtonText>全选</ButtonText>
                </Button>
              </ButtonOuter>
              <ButtonOuter>
                <Button variant={"ghost"} onPress={selectReverse} className={"px-4"}>
                  <ButtonMonIcon name={"fa6-solid:circle-half-stroke"} />
                  <ButtonText>反选</ButtonText>
                </Button>
              </ButtonOuter>
              <ButtonOuter>
                <Button variant={"ghost"} onPress={() => handleCopy()} className={"px-4"}>
                  <ButtonMonIcon name={"fa6-solid:copy"} />
                  <ButtonText>复制</ButtonText>
                </Button>
              </ButtonOuter>
            </View>
            <View className={"flex-row items-center gap-2"}>
              {isEditLocked ? null : (
                <ButtonOuter>
                  <Button
                    variant={"ghost"}
                    onPress={() => handleDelete()}
                    className={"px-4"}
                    disabled={selected.size <= 0}
                    icon={isDeleteButtonIcon}
                    aria-label={"删除"}
                  >
                    <ButtonMonIcon name={"fa6-solid:trash"} />
                    <ButtonText className={isDual ? "flex" : "hidden"}>删除</ButtonText>
                  </Button>
                </ButtonOuter>
              )}
              {/*<ButtonOuter>
                                <Button
                                    variant={"ghost"}
                                    onPress={() => setShowSelectActionSheet(true)}
                                    className={"px-4"}
                                    disabled={selected.size <= 0}
                                    aria-label={"更多操作"}
                                    icon
                                >
                                    <ButtonMonIcon name={"fa6-solid:ellipsis-vertical"} />
                                </Button>
                            </ButtonOuter>*/}
            </View>
          </View>
        </View>
      ) : null}

      {/* 用户警告框 */}
      <AlertDialog isOpen={modalVisible} onClose={() => handleClose(false)} size="md">
        <AlertDialogBackdrop />
        <AlertDialogContent>
          <AlertDialogHeader>
            <Heading className="text-typography-950 font-semibold" size="lg">
              {dialogInfo.title}
            </Heading>
          </AlertDialogHeader>
          <AlertDialogBody>
            <Text size="sm" className="leading-normal">
              {dialogInfo.description}
            </Text>
          </AlertDialogBody>
          <AlertDialogFooter>
            <ButtonOuter>
              <Button variant="ghost" onPress={() => handleClose(false)}>
                <ButtonText>{dialogInfo.cancel}</ButtonText>
              </Button>
            </ButtonOuter>
            <ButtonOuter>
              <Button onPress={() => handleClose(true)}>
                <ButtonText>{dialogInfo.ok}</ButtonText>
              </Button>
            </ButtonOuter>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <LongPressActions
        onAction={action => {
          setShowActionSheet(false);
          switch (action) {
            case "editMeta":
              router.push(`/(main)/(playlist)/meta/${id}`);
              break;
            case "editCover":
              router.push(`/utils/cover-picker?listId=${id}`);
              break;
            case "editMass":
              enterEditMode();
              break;
            case "reorder":
              if (!isEditLocked && playlistDetail && playlistDetail.length >= 2) {
                exitEditMode();
                Keyboard.dismiss();
                setSearchQuery("");
                setDragging(false);
                setReorderDraft({ playlistId, originalTracks: playlistDetail, tracks: playlistDetail });
              }
              break;
            case "close":
            default:
              break;
          }
        }}
        onClose={() => setShowActionSheet(false)}
        showActionSheet={showActionSheet}
        current={meta}
        trackCount={playlistDetail?.length ?? 0}
      />

      {/*<SelectActions
                onAction={() => {}}
                onClose={() => setShowSelectActionSheet(false)}
                showActionSheet={showSelectActionSheet}
                current={(playlistDetail ?? []).filter((_, i) => selected.has(i))}
            />*/}
    </Layout>
  );
}

const styles = StyleSheet.create({
  filterInput: {
    borderRadius: 12,
    height: 44,
  },
  filterInputText: {
    fontSize: 14,
    lineHeight: 20,
  },
});
