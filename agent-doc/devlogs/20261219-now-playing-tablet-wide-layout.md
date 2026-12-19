# Bilisound - 20261219 「正在播放」页面增加平板宽屏布局

## 背景

「正在播放」页面只有一个 `sm`（640dp）断点。平板横屏（例如 1172 × 781dp）拿到的是手机横屏布局原样放大：左边是竖排标签页加封面，右边是标题、进度条和控制按钮，两边都有大片留白，播放队列还藏在标签页后面。

用户先确认了一张草图，再按草图实现。约束：

- 项目处于维护模式，改动限制在 `apps/mobile/components/main-bottom-sheet/` 内，不引入新依赖。
- 竖屏布局和现有横屏布局保持原样。
- `PlayerControl` 同时用于底部面板和独立页面 `/current`（Web 构建走后者），两处都要能用。

## 主要变更

### 1. 宽屏布局

`apps/mobile/components/main-bottom-sheet/components/player-control.tsx`

```tsx
const isHorizontal = width >= breakpoints.sm;
const isWide = width >= breakpoints.lg && height >= 600;
```

- 宽屏时分成两栏，各占一半。
  - 左栏：内容限宽 480dp 并居中，纵向依次是封面、标题、作者、进度条、时间、控制按钮、操作按钮排。
  - 右栏：播放队列常驻，底色用 `bg-background-50`，左侧有一条 `border-background-200` 的分隔线。
- 宽屏下不渲染「正在播放 / 播放队列」标签页，也不渲染右上角的「⋮」按钮。
- 根节点的 `key` 从 `${isHorizontal}` 改成 `${isHorizontal}-${isWide}`：封面尺寸靠 `onLayout` 反推，三种布局之间切换时要整棵重新挂载。
- 安全区：宽屏下根节点不加 padding，改由两栏各自承担（左栏 top / bottom / left，右栏 top / bottom / right），这样右栏的底色和分隔线能铺到状态栏下面。非宽屏的根节点 padding 不变。
- 标题最多两行。曲目信息块用 `min-h-[101px]` 预留两行标题的高度并贴底对齐，封面尺寸不随标题是一行还是两行跳变。
- Web 端的 `Text` 是 `<span>`，不认 `numberOfLines`，所以两行截断在 Web 上靠 `web:line-clamp-2`：

```tsx
<Text
  className={"leading-normal text-xl font-extrabold color-typography-700 web:line-clamp-2"}
  numberOfLines={Platform.OS === "web" ? undefined : 2}
>
```

`PlayerControlButtons`、`PlayerProgressTimer`、`PlayerQueueList` 各加了一个 `wide` prop，只调整内边距和队列标题行；不传时渲染结果和改动前一样。宽屏下队列顶部显示「播放队列」加「共 N 首」。

### 2. 操作按钮排，菜单项逻辑共用一份

- 新增 `components/player-control-actions.ts` 的 `usePlayerControlActions`：把原本内联在 `PlayerControlMenu` 里的菜单项构造搬出来，同时返回 action sheet 用的 `menuItems` 和按钮排用的 `buttonItems`。

```ts
buttonItems: [speedItem, addToPlaylistItem, ...downloadItems, viewDetailsItem],
```

- 新增 `components/player-action-buttons.tsx`：宽屏专用的一排等宽按钮。
  - 下载相关的项沿用 `useDownloadMenuItem` 的 `show` / `disabled` / `text`，所以这一排是 4 到 5 个按钮。
  - 速度按钮在图标位置显示当前速度，`aria-label` 带上当前速度。
  - 按钮用 `min-h-14` 而不是固定高度，系统字号放大后标签折行时按钮能跟着长高。
  - 外层包 `ButtonOuter`，它只在 Android 上裁切水波纹；圆角两层都写，Web / iOS 上焦点环不会被裁掉。
- 「取消」和开发环境的调试项只留在 action sheet 里。宽屏下「⋮」不渲染，调试项在宽屏下没有入口。
- 速度调节的 action sheet 在宽屏下仍然挂载，由速度按钮打开。

### 3. 队列编辑状态与重复导航

- `utils.tsx` 新增 `useUnmountCleanup`，`PlayerQueueList` 卸载时把 `useQueueEditorStore` 的 `editing` 重置为 false。宽屏下队列常驻，没有「离开队列标签页」这个时机；不重置的话，编辑时旋转回非宽屏布局，底部面板的下拉手势会一直被锁住，而编辑按钮已经看不到。

```tsx
useUnmountCleanup(() => setEditing(false));
```

- 「查看详情」和「添加到歌单」在导航前退出编辑模式，和标题点击一致。
- 这两个操作以前在 action sheet 里，点一下菜单就关了；平铺之后在面板收起的 250ms 内还能再点。两个 action 和标题点击都加了同一个判断，面板已经在收起时直接返回：

```ts
if (!isInsidePage && !useBottomSheetStore.getState().isOpen) {
  return;
}
```

### 4. 已知限制

- 「删除缓存」在按钮排里点一下就执行，没有确认。
- 播放队列不会自动滚动到当前曲目。
- `/current` 页面的外层已经加了一次安全区 padding，`PlayerControl` 内部又加一次；改动前的布局也是这样，本次没有处理。
- 下载 action 失败时没有错误处理，是 `useDownloadMenuItem` 里原有的行为。

## 验证

```bash
pnpm check
# rebase 到 origin/develop 之后运行，exit 0
# mobile typecheck 通过；Jest 32 suites / 161 tests passed
# mobile lint 0 errors，35 warnings（原有）；player lint 0 errors，2 warnings（原有）

git diff --check
# 无输出
```

```bash
ocr review --audience agent
# 对工作区改动跑了两轮 open-code-review
# 第一轮 9 条（6 medium / 3 low），第二轮 7 条（6 medium / 1 low），没有 critical 和 high
# 采纳的条目已修复；未采纳的见「已知限制」
```

Android 平板真机（CGL-W00，1172 × 781dp，Expo Dev Client）：

- 宽屏布局的浅色、深色各截图确认；rebase 之后重新打开播放页确认一次。
- 截图在作者本地 worktree 的 `.temp/wide/`，没有入库。

未执行：

- 非宽屏布局（竖屏、手机横屏）的真机回归，只核对过该分支的代码没有变化。
- Web 构建，包括 `/current` 页面和标题的两行截断。
- iOS。
- 独立 QA 录屏。

## 提交

```txt
18cf9aed feat(mobile): add a wide tablet layout to the now playing screen
```
