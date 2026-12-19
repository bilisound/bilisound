import { useContext } from "react";
import { useShallow } from "zustand/shallow";
import { InsidePageContext } from "~/components/main-bottom-sheet/utils";
import { useCurrentTrack } from "~/features/player";
import { useActionSheetStore, useQueueEditorStore } from "~/components/main-bottom-sheet/stores";
import { usePlaybackSpeed } from "~/features/playback";
import { useBottomSheetStore } from "~/store/bottom-sheet";
import { router } from "expo-router";
import { openAddPlaylistPage } from "~/features/playlist";
import { useDownloadMenuItem } from "~/hooks/useDownloadMenuItem";
import type { ActionMenuItem } from "~/components/action-menu";

export interface PlayerControlActionItem extends ActionMenuItem {
  key: string;
}

export interface PlayerControlActions {
  menuItems: ActionMenuItem[];
  buttonItems: PlayerControlActionItem[];
  speedValue: number;
}

export function usePlayerControlActions(): PlayerControlActions {
  const isInsidePage = useContext(InsidePageContext);
  const currentTrack = useCurrentTrack();
  const { handleClose, setShowSpeedActionSheet } = useActionSheetStore(
    useShallow(state => ({
      handleClose: state.handleClose,
      setShowSpeedActionSheet: state.setShowSpeedActionSheet,
    })),
  );
  const setQueueEditing = useQueueEditorStore(state => state.setEditing);
  const { speedValue } = usePlaybackSpeed();

  const downloadItems: PlayerControlActionItem[] = useDownloadMenuItem(currentTrack, () => handleClose()).map(
    (item, index) => ({
      ...item,
      key: `download-${index}`,
    }),
  );

  const viewDetailsItem: PlayerControlActionItem = {
    key: "view-details",
    show: true,
    disabled: false,
    icon: "fa6-solid:eye",
    iconSize: 16,
    text: "查看详情",
    action: () => {
      if (!isInsidePage && !useBottomSheetStore.getState().isOpen) {
        return;
      }
      if (!currentTrack?.extendedData) {
        return;
      }
      setQueueEditing(false);
      handleClose();
      if (!isInsidePage) {
        useBottomSheetStore.getState().close();
      }
      setTimeout(
        () => {
          router.navigate(`/video/${currentTrack.extendedData?.id}`);
        },
        isInsidePage ? 0 : 250,
      );
    },
  };

  const addToPlaylistItem: PlayerControlActionItem = {
    key: "add-playlist",
    show: true,
    disabled: false,
    icon: "fa6-solid:plus",
    iconSize: 18,
    text: "添加到歌单",
    action: () => {
      if (!isInsidePage && !useBottomSheetStore.getState().isOpen) {
        return;
      }
      if (!currentTrack?.extendedData) {
        return;
      }
      setQueueEditing(false);
      handleClose();
      if (!isInsidePage) {
        useBottomSheetStore.getState().close();
      }
      setTimeout(
        () => {
          openAddPlaylistPage({
            name: currentTrack.title ?? "",
            description: "",
            playlistDetail: [
              {
                author: currentTrack.artist ?? "",
                bvid: currentTrack.extendedData?.id ?? "",
                duration: currentTrack.duration ?? 0,
                episode: currentTrack.extendedData?.episode ?? 1,
                title: currentTrack.title ?? "",
                imgUrl: currentTrack.extendedData?.artworkUrl ?? "",
              },
            ],
            cover: currentTrack.artworkUri ?? "",
          });
        },
        isInsidePage ? 0 : 250,
      );
    },
  };

  const speedItem: PlayerControlActionItem = {
    key: "speed",
    show: true,
    disabled: false,
    icon: "material-symbols:speed-rounded",
    iconSize: 20,
    text: "播放速度",
    action: () => {
      handleClose();
      setShowSpeedActionSheet(true);
    },
  };

  const debugItem: ActionMenuItem = {
    show: process.env.NODE_ENV === "development",
    disabled: false,
    icon: "fa6-solid:bug",
    iconSize: 18,
    text: "打印 currentTrack 到控制台",
    action: () => {
      console.log(JSON.stringify(currentTrack, null, 4));
    },
  };

  const cancelItem: ActionMenuItem = {
    show: true,
    disabled: false,
    icon: "fa6-solid:xmark",
    iconSize: 20,
    text: "取消",
    action: () => {
      handleClose();
    },
  };

  return {
    menuItems: [
      viewDetailsItem,
      addToPlaylistItem,
      ...downloadItems,
      { ...speedItem, text: "调节播放速度" },
      debugItem,
      cancelItem,
    ],
    buttonItems: [speedItem, addToPlaylistItem, ...downloadItems, viewDetailsItem],
    speedValue,
  };
}
