import { create } from "zustand";

export interface ActionSheetState {
  showActionSheet: boolean;
  showSpeedActionSheet: boolean;
  setShowActionSheet: (value: boolean) => void;
  setShowSpeedActionSheet: (value: boolean) => void;
  handleClose: () => void;
  handleSpeedClose: () => void;
}

export const useActionSheetStore = create<ActionSheetState>(set => ({
  showActionSheet: false,
  showSpeedActionSheet: false,
  setShowActionSheet: value => set(() => ({ showActionSheet: value })),
  setShowSpeedActionSheet: value => set(() => ({ showSpeedActionSheet: value })),
  handleClose: () => set(() => ({ showActionSheet: false })),
  handleSpeedClose: () => set(() => ({ showSpeedActionSheet: false })),
}));

export interface QueueEditorState {
  /** 播放队列是否处于编辑（删除 / 拖拽排序）模式 */
  editing: boolean;
  setEditing: (value: boolean) => void;
}

/**
 * 播放队列编辑模式。放在 store 里是因为底部面板也要读它：编辑时关闭面板的内容拖动手势，
 * 否则竖向拖动会被面板抢走，列表既不能滚动也不能拖拽排序。
 */
export const useQueueEditorStore = create<QueueEditorState>(set => ({
  editing: false,
  setEditing: value => set(() => ({ editing: value })),
}));
