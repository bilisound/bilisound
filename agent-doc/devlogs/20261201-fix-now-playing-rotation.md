# Bilisound - 20261201 正在播放页旋转时横竖样式不同步

## 背景

原生端的正在播放页（底部播放面板，`apps/mobile/components/main-bottom-sheet/components/player-control.tsx`）在屏幕旋转时，部分响应式样式没有及时更新，会短暂出现半横半竖的布局。用户怀疑是 JS 控制的样式和 NativeWind 样式不同步。

改动前，这个页面的横竖屏判断有两个来源：

- JS 侧：`useWindowSize()` 给出根节点的 `width` / `height`、`isHorizontal`、根节点的 `key`，以及 Tab 文字是否竖排。它在原生端读 `useSafeAreaFrame`。
- NativeWind 侧：根节点、Tab 栏、右侧控制区的 `sm:` 类，以及子组件 `player-control-buttons.tsx`、`player-queue-list.tsx` 的 `md:` 类。`react-native-css` 的视口断点读 `Dimensions` 的 change 事件（`react-native-css/src/native/reactivity.ts` 里的 `vw` / `vh` observable）。

在 Android 真机（Xiaomi 23113RKC6C，411×914 dp）上用临时日志确认：`Dimensions.change` 总是先到，`useSafeAreaFrame` 有时晚约 250ms。期间有一次渲染是 `frame 914×411`（JS 仍是横屏）而 `dims 411×914`（NativeWind 已是竖屏）。录屏里对应的帧是竖屏窗口里摆着宽 914、高 411 的根节点，内容按竖屏的 `flex-col` 排列，右半边被裁掉。另外，`key` 在 JS 尺寸更新时触发重挂载，封面的 `imageSize` 归零，会多出一两帧空白封面。

## 主要变更

### 1. 播放页的窗口尺寸改用 `useWindowDimensions`

`useWindowDimensions` 和 `react-native-css` 都订阅同一个 `Dimensions` change 事件，两边的 setState 在同一次事件分发里被 React 合并到一次渲染。所以 JS 尺寸、`key` 和 `sm:` / `md:` 断点会一起更新，不会再出现中间状态。

文件引用：`apps/mobile/components/main-bottom-sheet/components/player-control.tsx:29`

```tsx
// 这里不用 useWindowSize：它在原生端跟随 useSafeAreaFrame，旋转后比 Dimensions 晚最多几百毫秒才更新，
// 而播放页的 sm: / md: 断点由 NativeWind 按 Dimensions 计算，两边一前一后会拼出半横半竖的布局。
// useWindowDimensions 和 NativeWind 监听同一个 Dimensions 事件，会在同一次渲染里一起更新。
// RN 0.88 的 Android 从 WindowMetrics 取窗口尺寸，useWindowSize 注释里的 #41918 在这里不会出现。
const { width, height } = useWindowDimensions();
```

`useWindowSize` 当初是为了绕开 RN #41918：Android 半透明系统栏 / edge-to-edge 下，window 高度不含导航栏。RN 0.88 的 `DeviceInfoModule.getWindowDisplayMetrics()` 改用 `WindowMetricsCalculator.computeCurrentWindowMetrics(activity).bounds`，edge-to-edge 下包含系统栏。真机日志里两种来源的数值一致（411.4285583 对 411.42857142857144），所以这里换用 `useWindowDimensions` 不会重新引入这个问题。`useWindowSize` 本身和其他调用方没有改动。

### 2. 保留 `key` 重挂载，并写明原因

做过一版去掉 `key` 的实现：断点类全部改成由 `isHorizontal` 拼 className，子组件的 `md:` 也改为 JS 判断。旋转后横屏左右比例停在另一个稳定状态：右侧控制区起点 348dp、宽 566dp，直接横屏打开时是 477dp / 437dp，切换 Tab 也恢复不了。原因是封面尺寸由 `PlayerPicture` 的 `onLayout` 反推，布局受上一次状态影响。重挂载保证每次都从同一个起点计算，所以保留 `key`，注释里写明它的作用。

文件引用：`apps/mobile/components/main-bottom-sheet/components/player-control.tsx:58`

```tsx
// iOS 下播放界面横屏布局问题的 workaround
// key={isHorizontal}：横竖屏切换时整棵重新挂载。封面等尺寸靠 onLayout 反推，不重新挂载的话，
// 旋转后横屏的左右比例会停在和直接横屏打开时不同的状态。
<View
  className={"flex-col sm:flex-row"}
  // ...
  key={`${isHorizontal}`}
>
```

最终方案保持原有 className 不动，只换尺寸来源，改动限定在 `PlayerControl` 一个组件内。

### 3. 文档记录这个坑

`agent-doc/architecture.md:151` 的 NativeWind 一节补充：视口断点在原生端跟随 `Dimensions`，`useWindowSize` 跟随 `useSafeAreaFrame`，两者在同一块界面里混用会在旋转时错位，需要一致时 JS 侧用 `useWindowDimensions`。

仓库里还有几处同时使用 `useWindowSize` 和断点类：`app/(main)/index.tsx`、`app/(main)/(playlist)/playlist.tsx`、`app/(main)/(playlist)/detail/[id].tsx`、`app/settings/theme/editor.tsx`、`components/action-menu.tsx`。它们不在本次范围内，没有改动，也没有逐一确认是否出现同样的问题。

### 4. Android 播放页旋转录屏脚本

旋转过渡只持续几百毫秒，静态截图拍不到。新增 `pnpm -C apps/mobile run agent:android:rotation -- --label <label>`：先回放 `apps/mobile/ui-capture/scenarios/now-playing-rotation.ad` 打开播放页，再录屏并做竖屏 → 横屏 → 竖屏旋转，补拍横竖屏静态截图，最后用 ffmpeg `mpdecimate` 去掉近似重复帧，拼成总览图。`record start` 写进 `.ad` 回放会报设备锁错误，所以录屏由脚本直接调用。

文件引用：`apps/mobile/scripts/agent-android-rotation.mts:50`

```ts
// 场景只负责打开播放页；录屏必须由脚本直接调用，agent-device replay 里执行 record start 会报设备锁错误。
agentDevice(
  "replay",
  path.join(mobileRoot, "ui-capture/scenarios/now-playing-rotation.ad"),
  "--env",
  `OUT_DIR=${output}`,
);
const video = path.join(output, "now-playing-rotation.mp4");
agentDevice("record", "start", video);
// ...
```

用法登记在 `AGENTS.md` 与 `agent-doc/mobile-debugging.md` 的「播放页旋转录屏」一节。

## 验证

```bash
git diff --check
# 无输出

pnpm exec prettier --check AGENTS.md agent-doc/architecture.md agent-doc/mobile-debugging.md apps/mobile/components/main-bottom-sheet/components/player-control.tsx apps/mobile/scripts/agent-android-rotation.mts apps/mobile/package.json
# All matched files use Prettier code style!

pnpm -C apps/mobile exec eslint components/main-bottom-sheet/components/player-control.tsx scripts/agent-android-rotation.mts
# exit 0

pnpm -C apps/mobile exec tsc --noEmit
# exit 0，无诊断

pnpm -C apps/mobile exec expo export --platform android --clear --output-dir ../../.temp/export-android
# 导出成功
```

Android 真机（Xiaomi 23113RKC6C，Expo Dev Client）：

- 用新脚本分别拍 `before`（`origin/develop` f88be185）和 `after`。三张静态截图（竖屏打开、旋转回竖屏、横屏）改前改后用 `magick compare -metric AE -fuzz 2%` 比对，差异像素占比不超过 0.04%，只有状态栏时间和电量。
- 过渡帧按 50–60ms 采样对比：改前，横屏转竖屏时竖屏窗口里先出现旧的横屏布局，再出现空白封面，竖屏转横屏时有约 350ms 大片空白夹着残留文字。改后两个方向都没有半横半竖的帧；横屏转竖屏在系统旋转动画结束前已切到竖屏布局，竖屏转横屏时先显示完整的旧竖屏布局，再切到横屏，比改前早约 100–200ms。封面仍会因重挂载空白一两帧。
- 横屏直接打开、旋转一次、再旋转一次，右侧控制区边界都是 x=1669px、宽 1531px（477dp / 437dp），布局与路径无关。

iOS 模拟器（iPhone 18 Pro，iOS 27.0，本 worktree 重新编译的 dev client）：竖屏、横屏静态截图布局正常，录屏过渡中只看到完整的横屏或竖屏布局，没有拼合帧。iOS 只拍了改后，没有拍改前对照。

未执行：iOS 真机；Web `/current` 页（Web 端 `useWindowSize` 本来就是 `useWindowDimensions`，行为不变）；Android 分屏 / 自由窗口模式；播放队列 Tab 下的旋转录屏；`apps/mobile` 的 Jest（本次没有改动被测模块）。

## 提交

```txt
1cb9b5ab chore(mobile): add android now-playing rotation capture script
9a297d40 fix(mobile): read now-playing window size from the same source as NativeWind
```
