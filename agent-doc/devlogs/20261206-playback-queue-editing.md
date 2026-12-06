# Bilisound - 20261206 播放队列删除单曲与拖拽排序

## 背景

Issue #19「可以自由操作播放队列吗」：用户想删掉队列里的其他曲目，只留当前的长视频播放。改动前，播放器面板的「播放队列」标签只是一个只读列表，只能点按跳转。

需求要点：

- 可以删除单曲、拖拽排序。
- 没有删除当前曲目时，无论顺序怎么变，播放都不能中断。
- 删除当前曲目时，跳到原位置上「现在的」那一首。
- 删除最后一首时，回到没有播放队列的状态。

改动前的约束：

- canonical 队列与播放顺序是分开维护的。随机播放顺序由 player 内部管理：iOS / Web 用 occurrence token，Android 用 `PlaybackOrderManager` 生成的 Media3 `ShuffleOrder`。界面通过 `usePlaybackOrder` 按播放顺序展示队列。
- Media3 的 `moveMediaItems` 会沿用原来的 `ShuffleOrder`，而它记录的是 canonical index，移动后会指向别的曲目。
- 旧的 `deleteTracks` 删除当前曲目时，iOS 与 Web 把当前索引留在原 canonical 位置（越界就取最后一首），没有考虑随机顺序；Android 通过 MediaController 调用 `removeMediaItem`，交给 Media3 的默认行为。iOS 删除任何曲目都会重建整个 AVQueuePlayer 队列。
- 队列归属标记（`PLAYLIST_ON_QUEUE`）在 canonical 队列内容或顺序变化时必须失效，只改随机顺序时不失效。

## 主要变更

### 1. player：`moveTrack` 与新的删除规则

新增 `moveTrack(from, to)`，两个参数都是 canonical 索引，Android、iOS、Web 都实现。被移动的 occurrence 在随机顺序里的位置跟着走，当前曲目不重新加载。

Android 走服务里的直接调用，在同一次调用里移动条目并重映射 `ShuffleOrder`，事件发出前两者已经一致。

文件引用：`packages/player/android/src/main/java/moe/bilisound/player/services/BilisoundPlaybackService.kt:94`

```kotlin
fun moveMediaItem(from: Int, to: Int) {
    // ...
    val playbackOrder = checkNotNull(activePlaybackOrder) { "Playback order is not ready" }
    player.moveMediaItem(from, to)
    // move() 会通过 onOrderChanged 更新 activePlaybackOrder
    player.setShuffleOrder(playbackOrder.move(from, from + 1, to))
}
```

`deleteTracks` 改成同一套规则：没删当前曲目时当前曲目继续播放；删了当前曲目时，跳到播放顺序中排在它后面、没有被删除的第一首，后面没有就跳到前面最近的一首；全部删除时清空队列。Android 先切歌再删除，只产生一次切歌。

文件引用：`packages/player/android/src/main/java/moe/bilisound/player/services/BilisoundPlaybackService.kt:115`

```kotlin
val currentIndex = player.currentMediaItemIndex
if (currentIndex in indices) {
    val order = getPlaybackOrder().toList()
    val position = order.indexOf(currentIndex)
    val target = order.drop(position + 1).firstOrNull { it !in indices }
        ?: order.take(position.coerceAtLeast(0)).last { it !in indices }
    // ...
    player.seekTo(target, 0)
}
indices.sortedDescending().forEach { player.removeMediaItem(it) }
```

iOS 的 `deleteTrack` / `deleteTracks` 合并到 `removeTracks(at:)`（`packages/player/ios/BilisoundPlayerModule.swift:798`）。目标曲目按 occurrence token 记下，删除后再换算成新的 canonical 索引。没删当前曲目时调用新的 `syncUpcomingItems()`（同文件 `:851`），只重建当前 AVPlayerItem 之后的条目，不替换正在播放的 item。全部删除时暂停、清空 `nowPlayingInfo`，并补发 `onTrackChange`，因为 `currentItem` 变成 nil 时 KVO 不会发事件。`PlaybackOrderManager` 新增 `move(from:to:)`（`packages/player/ios/PlaybackOrderManager.swift:79`）；TypeScript 版同名方法在 `packages/player/src/playback-order-manager.ts:116`，Web 模块在 `packages/player/src/BilisoundPlayerModule.web.ts:452` 与 `:494`。

`setPlaybackOrder` 生效时，Android 和 iOS 都会发出队列变化事件，让 `usePlaybackOrder` 重新读取。用法写进 `packages/player/README.md` 的「编辑队列」一节。

### 2. mobile：`features/playback/queue-editing.ts`

界面不直接调用 player，编辑统一走 `removeQueueTrack` 与 `moveQueueTrack`：

- 用一个 Promise 链串行执行，前一个失败不影响后一个。
- 执行前用界面看到的 canonical 索引和曲目 ID 核对真实队列，对不上就抛 `QueueChangedError`。
- 成功后保存队列快照；canonical 队列变化时让队列归属失效。

随机播放开启时，界面按播放顺序展示，拖拽只改写播放顺序，canonical 队列和队列归属都不变。

文件引用：`apps/mobile/features/playback/queue-editing.ts:89`

```ts
if (shuffleMode === ShuffleMode.ON) {
  const nextOrder = order.slice();
  const [moved] = nextOrder.splice(from, 1);
  nextOrder.splice(to, 0, moved);
  if (!(await Player.setPlaybackOrder(nextOrder))) {
    throw new QueueChangedError();
  }
} else {
  // 随机播放关闭时播放顺序就是 canonical 顺序，展示位置即 canonical index
  await Player.moveTrack(from, to);
  invalidateQueueOwnership();
}
await saveTrackData();
```

`removeQueueTrack` 返回 `queueCleared`，删掉最后一首时界面据此收起播放器。

### 3. 播放队列面板的编辑模式

`apps/mobile/components/main-bottom-sheet/components/player-queue-list.tsx` 顶部加了工具栏：「共 N 首」和编辑开关。编辑模式下每行有删除按钮和拖动把手，非编辑模式保持原来的 FlashList。编辑提交后、player 事件送达前，列表先显示预期结果，避免拖拽松手后闪回原位；真实队列和预期一致时在渲染中清掉预期结果，1 秒后无论如何都清掉（`:74`、`:31`）。等待期间禁用删除和拖拽。

编辑状态放在 `useQueueEditorStore`（`apps/mobile/components/main-bottom-sheet/stores.tsx`）。离开「播放队列」标签、点曲目跳转、收起或关闭面板时退出编辑。收起逻辑抽成 `useCollapsePlayer()`（`apps/mobile/components/main-bottom-sheet/utils.tsx:14`），面板和独立页面两种形态共用。

编辑时竖向拖动留给列表滚动和拖拽排序。没有用 `enableContentPanningGesture` 关掉面板拖动，因为切换它时 gorhom 会换掉内容的包装组件，整个播放器界面被重新挂载，标签页跳回「正在播放」。改为把激活距离设到永远达不到。

文件引用：`apps/mobile/components/main-bottom-sheet/index.tsx:60`

```tsx
activeOffsetY={queueEditing ? LOCKED_ACTIVE_OFFSET_Y : ACTIVE_OFFSET_Y}
```

### 4. 通用的拖拽排序列表

歌单详情页的 `apps/mobile/components/playlist-detail/playlist-reorder-list.tsx` 移到 `apps/mobile/components/song-reorder-list.tsx` 并泛化成 `SongReorderList<T>`：用 `keyExtractor` 和 `getSongData` 适配不同的数据，新增 `renderActions` 在把手前放行内按钮。把手必须留在行尾，手势按行尾位置判定是否落在把手上。歌单详情页改为传入 `getTrackKey` / `getTrackSongData`，行为不变。

## 验证

```bash
CI=1 pnpm -C apps/mobile exec jest features/playback --watchAll=false
# Test Suites: 3 passed, 3 total; Tests: 9 passed, 9 total（含新增 queue-editing 6 项）

# packages/player 的 pnpm test 报 jest not found（既有问题），借用 mobile 的 jest 运行：
CI=1 pnpm -C apps/mobile exec jest --watchAll=false --rootDir ../../packages/player \
  --config '{"preset":"jest-expo","testMatch":["**/__tests__/**/*.[jt]s?(x)"]}'
# Test Suites: 2 passed, 2 total; Tests: 16 passed, 16 total（含新增 move 用例）

pnpm -C apps/mobile exec tsc --noEmit
# exit 0，无诊断

pnpm -C apps/mobile exec eslint <10 个改动的 ts / tsx 文件>
# exit 0

pnpm -C packages/player lint
# 0 errors；2 条 prettier warning 位于未改动的 rebuildPlaybackOrder（playback-order-manager.ts:232-233）

pnpm exec prettier --check <全部改动文件>
# All matched files use Prettier code style!

git diff --check
# 无输出
```

Android 模拟器（Medium_Phone_API_36，Expo Dev Client，`expo run:android --no-bundler` 构建）。测试数据是由 av170001 创建的 10 首歌单：

- 拖动当前曲目：没有切歌，持续 PLAYING，预加载换成新的下一首。
- 删除非当前曲目：不中断。
- 删除当前曲目：跳到原位置上的下一首，只有一次切歌，随后继续播放。
- 随机播放下拖动，再删除当前曲目：跳到拖过去的那一首，说明原生顺序已生效。
- 当前曲目在播放顺序末尾时删除它：退到前一首，继续播放。
- 连续快速删除 5 首：播放没有中断。
- 删除最后一首：面板收起，迷你播放条消失，媒体会话 STOPPED，歌单仍是 10 首。
- 删一首、拖一首后杀进程重开：9 首和编辑后的顺序都恢复。
- 编辑后在歌单页点播放：弹出「替换播放队列确认」。

iOS 模拟器（iPhone 18 Pro，iOS 27.0，`expo run:ios --no-bundler` 构建，0 error，player 的 Swift 文件没有 warning）上重复了同一组场景：拖动当前曲目、删除非当前曲目、删除当前曲目、随机播放下拖动后删除当前曲目、连续删除 3 首、当前曲目在末尾时删除、杀进程重开恢复、删除最后一首后面板收起，以及清空后重开仍无队列，全部符合预期。

未执行：真机；Web 端手动验证；`expo export`；改前改后成对截图与独立 QA 录屏。

## 提交

```txt
aa8db203 feat(player): add moveTrack and keep playback when deleting queue tracks
9ed17ba5 feat(mobile): edit the playback queue from the player panel
```
