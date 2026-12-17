# Bilisound - 20261217 歌单标签页在宽窗口上分成列表和详情两栏

## 背景

改动前「歌单」标签页是一个普通的 Stack：`playlist` 列表 → `detail/[id]` 详情 → `meta/[id]` 编辑，宽屏上只是把单页居中（`components/layout.tsx` 的 `maxWidth: 1280`）。歌单详情自己有一个「封面｜曲目」双栏（`components/dual-scroll-view.tsx`），按视口断点 `sm:` 切换。

在 iPhone Duo 横向展开时，内容区要扣掉右侧的竖向标签栏，详情页的双栏分界线因此偏离折痕，看起来不居中。用户希望折叠屏和平板上「左边看列表、右边看详情」，所以把歌单标签页改成分栏。

关键约束：

- expo-router 的 `SplitView`（`expo-router/unstable-split-view`）是 alpha，只支持 iOS，其他平台回退成 `Slot`，覆盖不到 Android 折叠屏，所以在 JS 里自己分栏。
- 项目处于维护模式，改动要局部：只动 `(playlist)` 这一组路由和它用到的布局组件，不换 UI 栈。
- 窄屏行为不能变，折叠屏开合、窗口缩放时导航栈不能坏。
- 栏里的页面不能再用视口断点判断布局，那看的是整个窗口。

## 主要变更

### 1. 分栏尺寸

`apps/mobile/hooks/usePlaylistSplit.ts` 的纯函数 `getPlaylistSplit` 决定是否分栏、两栏多宽：

- 窗口宽度 ≥ `sm`（640），且短边 ≥ 600（`MIN_SHORT_SIDE`，排除横屏手机和折叠屏外屏）才分栏；详情栏放不下 320pt 时也不分。
- 窗口宽度 < `lg` 时分界线压在窗口正中：`windowWidth / 2 - contentLeft`（`usePlaylistSplit.ts:48`），`contentLeft` 是自绘侧边标签栏占掉的宽度。横向展开的折叠屏，折痕正好在这里。
- 窗口宽度 ≥ `lg` 时列表定宽 360pt（`LIST_WIDE_WIDTH`），其余给详情。
- 列表栏把自己左侧的安全区算进总宽。iPadOS 横屏原生侧边栏会把左安全区撑到 280pt，这样列表内容仍有 360pt。

`constants/styles.ts` 新增 `getSideTabListWidth`，自绘标签栏（`app/(main)/_layout.tsx`）和分栏计算共用同一个侧边栏宽度。

### 2. 布局与栏内排版

`apps/mobile/app/(main)/(playlist)/_layout.tsx` 在分栏时左边常驻 `PlaylistList`（原 `playlist.tsx` 的页面主体，移到 `components/playlist-list.tsx`），右边是原来的 `<Stack>`。两种形态下 Stack 处于同一位置，开合时栈状态和页面不重建。分栏时 `detail/[id]` 关闭转场和返回手势（`_layout.tsx:46-47`），因为换歌单是原地替换，返回手势只会退到占位页。

`app/(main)/(playlist)/playlist.tsx` 变成右栏的栈底：分栏时显示「选择一个歌单查看详情」占位，窄屏时就是完整列表。

`hooks/usePane.ts` 提供 `PaneContext` / `usePaneWidth`：

- 歌单详情按所在栏的宽度决定「封面｜曲目」双栏、删除按钮是否只显示图标，不再用 `sm:hidden` 这类视口类名。
- 分栏时详情页不显示返回键；排序中左上角换成「放弃排序」。
- `DualScrollView` 新增可选的 `showHeader`，不传时保持原来按视口断点的行为，`remote-list.tsx`、`video/[id].tsx` 不受影响。
- `useTabSafeAreaInsets` 在分栏里只保留贴着内容区边缘那一侧的左右安全区（`hooks/useTabSafeAreaInsets.tsx:17-22`）。
- 列表项新增选中态（`bg-background-100` + `accessibilityState.selected`），列数按列表栏宽度算。

### 3. 导航栈保持 `[playlist, detail]`

- **点列表项**（`components/playlist-list.tsx`）：窄屏仍然 `push`。分栏时如果栈顶是详情，就 `replace` 成新详情，同一个歌单不处理；栈顶是 `meta` 等更深的页面时，用 `hooks/playlistStack.ts` 生成一次只作用于这个 Stack 的 RESET，保留栈底的 key，换上一个新 key 的详情（`playlist-list.tsx:205`）。不用 `dismissTo`，因为目标已在栈里时它会复用旧页面；也不用 `dismissAll()` 再 `push()`，那是两步导航，会和防误删的拦截打架。
- **冷启动深链 / Web 刷新**：`(playlist)/_layout.tsx` 导出 `unstable_settings = { anchor: "playlist" }`。SDK 58 里 `initialRouteName` 已废弃，由 `anchor` 替代。`app/utils/cover-picker.tsx` 跨布局 `router.replace` 时补上 `{ withAnchor: true }`。
- **删除正在右栏打开的歌单**：调用 `router.dismissAll()` 回到占位页（`playlist-list.tsx:296`），栈顶是编辑页时也不会露出已删除歌单的详情。
- **被拦截的导航**：详情页的 `usePreventRemove` 拦下导航时（有未保存的排序，或非 iOS 的多选编辑中），确认放弃后调用回调参数里的 `repeat()`，继续原来的导航（`detail/[id].tsx:186-194`）；取消则留在原地。

### 4. 测试

- `hooks/__tests__/usePlaylistSplit.test.ts`：iPhone Duo 横向展开（951×669，右侧标签栏 85pt）分界线在 475.5；自绘侧边栏、平板横屏定宽、左安全区、最小宽度，以及竖屏手机、横屏手机、折叠屏外屏不分栏。
- `hooks/__tests__/playlistStack.test.ts`：RESET 后正好剩 `playlist + 新详情`（用真实 `StackRouter` 验证 key），冷深链只有 `meta` 时不生成重复详情，找不到目标 Stack 时不生成 action。
- `hooks/__tests__/useTabSafeAreaInsets.test.tsx`：新增分栏里的左右安全区用例。

## 验证

```bash
pnpm check
# mobile typecheck 通过；Jest 32 suites / 155 tests passed
# mobile lint 1 error：apps/mobile/expo-env.d.ts 3:73 Insert `⏎`（expo start 自动生成、被 git 忽略的文件，与本次改动无关），其余为原有 warnings

git diff --check
# 无输出
```

iOS 模拟器（iOS 27.2，Expo Dev Client，未重新编译的 dev build）：

- iPad Air 11" 竖屏：列表和详情对半分，详情 410pt 时「封面｜曲目」退回上下排，列表有选中高亮。
- iPad Air 11" 横屏：原生侧边栏 280pt 计入列表栏的左安全区，详情 540pt。
- iPhone Duo 展开态：只确认了 App 在新代码下能正常启动、标签栏完整。agent-device 的点击落在外屏，没法进入歌单页，分栏效果没截到。

Web（Chrome，`expo start` 的 Web 端，自绘标签栏）：

- 900 宽对半分，分界线在窗口正中；1440 宽列表定宽；缩到 420 宽时收起成单栏，返回键回到列表。
- 冷启动 `/detail/1` 后返回回到列表；冷启动 `/meta/new` 保存后右栏回到占位页，没有 `GO_BACK` 报错。
- 详情 → 编辑页时从左栏换歌单，缩窄后返回直接回到列表；编辑页时从左栏删除当前歌单，右栏回到占位页；多选编辑中点其他歌单，一次就切过去。

已知限制：窗口跨过分栏阈值时，左栏和窄屏的 `PlaylistList` 是两个实例，搜索词、滚动位置和打开的菜单会丢失。Web 冷启动后返回，地址栏会带上被 anchor 继承的 `?id=` 参数。

未执行：真机；Android；iPhone Duo 展开态的分栏截图；有未保存排序时切换歌单并确认放弃（需要带多首曲目的歌单，Web 测试数据里没有）；独立 QA 录屏。改前改后截图在本地 `.temp/playlist-split/`，没有入库。

## 提交

```txt
65dbb9da feat(mobile): split the playlist tab into list and detail panes
```
