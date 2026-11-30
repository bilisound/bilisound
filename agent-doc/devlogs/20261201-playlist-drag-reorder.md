# Bilisound - 20261201 本地歌单详情页拖拽排序

## 背景

歌单详情页（`apps/mobile/app/(main)/(playlist)/detail/[id].tsx`）原先只能播放、过滤和批量管理曲目，无法调整曲目顺序。需求是给「查看详情」页增加拖拽排序，并且只开放给非云端绑定的歌单。云端绑定歌单的 `playlist_meta.source` 非空，曲目会在上游同步时整体替换，手动调整的顺序无法保留。

改动前的约束：

- `playlist_detail` 没有顺序列，曲目顺序就是行插入顺序。`getPlaylistDetail` 没有 `ORDER BY`，依赖 SQLite 的 rowid 顺序；Web 端依赖 IndexedDB `by-playlistId` 索引的主键顺序。
- 现有依赖里没有拖拽排序库。项目处于保守维护期，环境是 react-native 0.88、Reanimated 4.7、react-native-worklets 0.13、RNGH 3.3。
- 播放队列用 BV 号和分 P 识别曲目，不引用 `playlist_detail.id`，所以重写行、改变行 ID 不影响队列。

## 主要变更

### 1. 「更多操作」菜单新增「调整顺序」入口

入口放在「批量管理」之后，只对本地歌单、并且至少有两首曲目时显示。

文件引用：`apps/mobile/components/playlist-detail/LongPressActions.tsx:52`

```tsx
{
  show: !!current && !current.source && trackCount >= 2,
  disabled: false,
  icon: "fa6-solid:grip-lines",
  iconSize: 20,
  text: "调整顺序",
  action: () => onAction("reorder"),
},
```

`fa6-solid:grip-lines` 由 `apps/mobile/scripts/extract-icons.mts` 提取为 `apps/mobile/assets/icons/grip-lines.svg`，并在 `apps/mobile/components/icon.tsx` 注册。

### 2. 详情页的排序草稿、保存与放弃

详情页用 `ReorderDraft` 保存进入排序模式时的原始顺序和当前草稿。进入时退出批量管理、收起键盘、清空过滤词。「完成」在顺序未变时直接退出，有变化时提交 mutation。

文件引用：`apps/mobile/app/(main)/(playlist)/detail/[id].tsx:154`

```tsx
function finishReorder() {
  if (!draft || saveOrder.isPending || dragging) return;
  if (!orderChanged) {
    setReorderDraft(null);
    return;
  }
  saveOrder.mutate({ playlistId, orderedIds: draft.tracks.map(track => track.id) });
}
```

保存成功后，如果当前队列属于本歌单，就和删除曲目时一样解除队列归属，然后刷新详情、元数据、歌单列表和添加曲目页的查询。保存失败保留草稿并弹 Toast。

文件引用：`apps/mobile/app/(main)/(playlist)/detail/[id].tsx:135`

```tsx
onSuccess: async (_, { playlistId }) => {
  if (getQueueOwnerPlaylistId() === playlistId) {
    setPlaylistOnQueue(undefined);
  }
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: [`playlist_detail_${playlistId}`] }),
    // ...
  ]);
  setReorderDraft(current => (current?.playlistId === playlistId ? null : current));
},
```

顺序有改动时，返回会先弹「放弃顺序修改？」，确认后退出排序模式，但仍停留在详情页。`usePreventRemove` 负责导航移除；直达详情页时栈里没有上一页，Android 系统返回会走 `MainBottomSheetCloseHost` 的 `router.navigate("/")`。为了拦下这条路径，`Layout` 新增 `onBack`，页内返回按钮和 Android 系统返回会调用同一个回调。

文件引用：`apps/mobile/components/main-bottom-sheet/utils.tsx:25`

```tsx
if (onBack) {
  onBack();
  return true;
}
```

### 3. 基于 RNGH 3 与 Reanimated 自研排序列表

`apps/mobile/components/playlist-detail/playlist-reorder-list.tsx` 用 `Animated.FlatList` 加固定 64 dp 的 `getItemLayout` 渲染，保持虚拟化。没有引入第三方库，评估过的候选及放弃原因如下：

- `react-native-sortables`：只提供网格和 Flex 布局，没有虚拟化列表。
- `react-native-reorderable-list` 的发布包仍用旧版 `Gesture.Pan()`，拖动视图放在原 cell 内。
- `react-native-draggable-flatlist`：公开文档没有确认支持本项目的版本组合。

手势挂在稳定的列表视口上，`onBegin` 用指针位置判断是否落在行尾把手的范围内，不在就让手势失败，列表照常滚动。按住约 180 ms 后才开始拖动，同时只认一根手指。

文件引用：`apps/mobile/components/playlist-detail/playlist-reorder-list.tsx:196`

```tsx
const pan = usePanGesture({
  enabled: !disabled,
  maxPointers: 1,
  activateAfterLongPress: 180,
  // ...
});
```

拖动中的行画在列表上方的独立浮层里，源行即使滚出 FlatList 的渲染窗口也能继续拖。`useFrameCallback` 在界面线程里按指针离边缘的距离自动滚动。React 只在目标位置变化时更新预览顺序和行号。手势被取消时落回原位。`SongItem` 新增 `interactive` 与 `trailing`：排序模式下点击不播放、长按不进多选，行尾换成把手。Web 端可以用 `Alt` 加上下方向键移动曲目，原生端给把手提供无障碍的上移 / 下移动作。

### 4. 仓库层 `reorderPlaylistDetail`

新增 `reorderPlaylistDetail(playlistId, orderedTrackIds)`，接入 `repository-contract.ts`、原生与 Web 仓库，以及 `features/playlist/index.ts`。原生端在 `immediate` 事务里拒绝云端歌单，校验曲目 ID 集合，再按新顺序重写所有行，保留全部字段，`amount` 不变。

文件引用：`apps/mobile/storage/sqlite/playlist.ts:130`

```ts
export function reorderPlaylistDetail(playlistId: number, orderedTrackIds: readonly number[]) {
  db.transaction(
    tx => {
      // ...
      if (!meta || (meta.source && JSON.parse(meta.source))) {
        throw new Error("Only local playlists can be reordered");
      }

      const tracks = tx.select().from(playlistDetail).where(eq(playlistDetail.playlistId, playlistId)).all();
      const orderedTracks = getOrderedPlaylistDetails(tracks, orderedTrackIds);
      tx.delete(playlistDetail).where(eq(playlistDetail.playlistId, playlistId)).run();
      for (const track of orderedTracks) {
        tx.insert(playlistDetail).values(omit(track, "id")).run();
      }
    },
    { behavior: "immediate" },
  );
}
```

Web 端（`apps/mobile/storage/sqlite/playlist.web.ts:129`）在同一个 IndexedDB 读写事务里完成同样的校验和重写，出错时 abort。ID 集合校验抽到 `apps/mobile/storage/sqlite/playlist-order.ts`，两端共用。`getPlaylistDetail`、导出和克隆都改为显式按行 ID 排序，不再依赖隐式 rowid 顺序。

### 5. Android 歌单详情截图脚本

新增 `pnpm -C apps/mobile run agent:android:capture -- --label <before|after> --local-id <id> --cloud-id <id>`。它通过 `agent-device replay` 依次执行 `apps/mobile/ui-capture/scenarios/*.ad`，用深链 `bilisound:///detail/<id>` 打开详情页，截图写到 `.temp/ui-capture/<label>/<场景>.png`。用法登记在 `AGENTS.md` 和 `agent-doc/mobile-debugging.md`。目前场景列表写死在脚本里，`after` 比 `before` 多拍一张排序模式。

### 6. 拖动只跟随第一根手指

QA 发现，按第 3 节的 `maxPointers: 1`，拖动中第二根手指触屏会让手势被取消，曲目回到原位。后续提交去掉了 `maxPointers`。没有直接改用 Pan 的坐标，因为 iOS 上 Pan 多指时 `absoluteX/Y` 是所有触点的中心，悬浮行会跳到两指中点。现在的做法是按触点 ID 只跟随抓住把手的那根手指：把手判定移到 `onTouchesDown`，只在屏幕上只有一个触点时记录候选和 `touchId`，`onBegin` 没有候选就让手势失败。`onTouchesMove` 只读取这个 ID 的触点。这根手指在 `onTouchesUp` 抬起时，先按预览位置落下，再 `GestureStateManager.deactivate`；`finishDrag` 会先清掉 `activeDrag`，所以 `onDeactivate` 不会再落一次。真正的取消（`onTouchesCancel` 或 `onDeactivate` 的 `canceled`）仍然回到原位。

文件引用：`apps/mobile/components/playlist-detail/playlist-reorder-list.tsx:195`

```tsx
function finishDrag(canceled: boolean) {
  "worklet";
  const drag = activeDrag.value;
  candidate.value = null;
  if (!drag) return;
  const to = canceled ? drag.from : dropIndex.value;
  activeDrag.value = null;
  scheduleOnRN(dropTrack, drag.from, to);
}
```

这依赖 `onTouchesDown` 先于 `onBegin` 触发。Android 真机上已实测。iOS 上读了 RNGH 3.3.0 源码确认顺序：`RNPanHandler.m` 的 `interactionsBegan` 先调用 pointer tracker 的 `touchesBegan`，它在 `RNGestureHandlerPointerTracker.mm` 里同步发出触点事件，之后才 `triggerAction` 进入 BEGAN。iOS 真机没有实测。

## 验证

```bash
pnpm -C apps/mobile exec jest features/playlist/__tests__ --watchAll=false
# Test Suites: 4 passed, 4 total; Tests: 31 passed, 31 total

pnpm -C apps/mobile exec eslint --max-warnings 0 <18 个改动的 ts / tsx / mts 文件>
# exit 0

pnpm -C apps/mobile exec tsc --noEmit
# 无诊断

git diff --check HEAD
# 无输出

# 实现阶段（pi worker）运行
pnpm -C apps/mobile exec expo export --platform android --clear --output-dir ../../.temp/playlist-reorder-android
# 导出成功；最终源码再导出到 .temp/playlist-reorder-android-final/ 也成功
```

真机验证在 Android 14 设备（Xiaomi 22122RK93C）上用 Expo Dev Client 完成，测试数据是新建的 `[QA]` 歌单，320 首的本地歌单和 3 首的云端绑定歌单：

- 改前 / 改后截图用上面的脚本拍摄：本地详情、本地菜单、云端菜单、排序模式，另加一张横屏排序。
- 由独立 QA worker 录屏，共 16 段，覆盖六个流程：主流程，长列表上下自动滚动与落点，系统返回 / 页内返回放弃修改，过滤与批量管理切换，入口门槛（云端、1 首、2 首），杀进程重开后顺序保持。全部通过。
- QA 发现拖动中第二根手指触屏会取消拖动，由第 6 节修复。修复后实现 worker 用 ADB 和 scrcpy 发送两个独立触点，在真机复测：第二指轻触、按住、单独移动时拖动都继续；第一指先抬起时按预览位置落下；注入 `ACTION_CANCEL` 时回到原位；长按激活前第一指抬起，第二指不会接管。单指拖动、自动滚动、非把手区域滚动没有回归。修复后 jest、ESLint、tsc、Android 导出和 `git diff --check` 均重新通过。

未执行：iOS 真机，包括 iOS 侧滑返回与 `usePreventRemove` 的配合；当前队列属于本歌单时解除队列归属的分支（为了不替换设备上的播放队列）；真机上保存失败的故障注入（数据库层拒绝写入有单元测试覆盖）。

## 提交

```txt
3f91592d chore(mobile): add android playlist detail capture script
0fa2a778 feat(mobile): support drag reordering in local playlist detail
5d740a4a fix(mobile): keep playlist drag on the first touch
```
