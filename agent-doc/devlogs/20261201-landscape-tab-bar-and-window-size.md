# Bilisound - 20261201 横屏侧边栏图标溢出与窗口尺寸统一来源

## 背景

同一天修完正在播放页的旋转问题（见 `agent-doc/devlogs/20261201-fix-now-playing-rotation.md`）后，用户又提了两件事：

1. 歌单页也要用同样的方法检查旋转时的样式同步。
2. 升级 NativeWind、gluestack-ui、Expo SDK 之后，横屏模式下菜单按钮的图标跑到按钮外面。

在 Android 真机（Xiaomi 23113RKC6C，横屏 914×411 dp）上复现第 2 个问题：横屏时左侧 Tab 栏的灰底只有约 103dp 宽，「歌单 / 查询 / 设置」三个 64dp 的 Tab 按钮从约 79dp 处开始画，图标和文字有一半落在灰底外面，和标题栏的按钮挤在一起。无障碍树里按钮宽度被裁成 86px（约 24.5dp）。

`app/(main)/_layout.tsx` 给侧边 `TabList` 设的宽度是 `64 + insets.left`，并且自己加了 `paddingLeft: insets.left`。expo-router 57 的 `TabList` 是普通 `View`；58 改成了 `SafeAreaView`，`edges` 为 `{ left: 'additive', right: 'additive' }`，会在传入的 padding 上再加一次安全区。这台设备横屏时左侧 inset 约 39.5dp，翻倍后是 79dp，内容区只剩 `64 + 39.5 - 79 = 24.5dp`，和实测一致。竖屏左右 inset 都是 0，所以只在横屏出现。这个变化来自 2b3606c3 的 Expo SDK 58 升级，和 NativeWind、gluestack-ui 的升级无关。

旋转检查方面，用扩展后的录屏脚本拍了歌单列表和歌单详情：

- 歌单详情：内容区的单栏 / 双栏由 NativeWind 的 `sm:` 决定（`components/dual-scroll-view.tsx` 的 `hidden sm:flex`、详情页紧凑头部的 `flex sm:hidden`），Tab 栏在底部还是侧边则由 `useWindowSize` 决定。横屏转竖屏时有两帧是「侧边 Tab 栏 + 单栏内容」的混搭布局，和正在播放页是同一类问题。
- 歌单列表：列数、侧栏宽度都由 JS 计算，没有混搭帧，但侧边 Tab 栏会在竖屏窗口里多停约 250ms。

两者的根源都是 `useWindowSize` 在原生端读 `useSafeAreaFrame`，旋转后比 `Dimensions`（NativeWind 断点的来源）晚到。

## 主要变更

### 1. `TabList` 改用 `asChild`

`asChild` 时 expo-router 用 `ViewSlot` 把样式合并到子元素上，不再包一层 `SafeAreaView`，恢复 57 时的行为。expo-router 的 `parseTriggersFromChildren` 会跳过 `asChild` 多出来的那一层继续找 `TabTrigger`，Tab 路由不受影响。

文件引用：`apps/mobile/app/(main)/_layout.tsx:324`

```tsx
{/* asChild：expo-router 58 起 TabList 默认是 SafeAreaView，会在左右再叠加一次安全区（additive），
    和 tabListSafeAreaStyle 里自己加的 padding 重复，横屏时侧边栏内容区被挤窄，图标溢出到栏外。 */}
<TabList
  asChild
  accessibilityRole="tablist"
  style={[
    tabListSafeAreaStyle,
    // ...
    isSideTabList && { width: sideTabListWidth + edgeInsets.left },
  ]}
>
  <View>
    {isSideTabList && <View style={[styles.spacer, isWide && styles.spacerWide]} aria-hidden={true} />}
    <TabTrigger asChild name="playlist" href="/(main)/(playlist)/playlist">
    // ...
  </View>
</TabList>
```

`agent-doc/routes.md:58` 记录了必须使用 `asChild` 的原因。

### 2. `useWindowSize` 在所有平台返回 `useWindowDimensions`

上一轮只把正在播放页单独改成 `useWindowDimensions`。这次发现 Tab 栏、歌单页都依赖 `useWindowSize`，于是直接改 hook，让所有调用方和 NativeWind 断点读同一个 `Dimensions` 事件，在同一次渲染里更新。Web 端本来就是 `useWindowDimensions`，行为不变。`PlayerControl` 改回使用 `useWindowSize`，相对 develop 只剩 `key` 那段注释的改动。

文件引用：`apps/mobile/hooks/useWindowSize.ts:1`

```ts
import { useWindowDimensions } from "react-native";

// 和 NativeWind（react-native-css）的视口断点读同一个来源：两者都订阅 Dimensions 的 change 事件，
// 会在同一次渲染里一起更新。
// ...
export function useWindowSize(): { width: number; height: number } {
  return useWindowDimensions();
}
```

hook 原先绕开的 RN #41918（Android edge-to-edge 下 window 高度不含导航栏）在 RN 0.88 不再出现：`DeviceInfoModule.getWindowDisplayMetrics()` 从 `WindowMetricsCalculator` 取当前窗口边界，edge-to-edge 下包含系统栏。上一轮的真机日志里，两种来源在横竖屏下数值一致。`agent-doc/architecture.md` 的 NativeWind 一节同步改为「JS 侧用 `useWindowSize`，不要换回 `useSafeAreaFrame`」。

### 3. 旋转录屏脚本支持多个页面

`agent:android:rotation` 新增 `--scene`（`now-playing` 默认、`playlist`、`playlist-detail`）和 `--playlist-id`。每个场景对应 `apps/mobile/ui-capture/scenarios/<scene>-rotation.ad`，产物文件名以场景名开头，录完按场景的 `teardown` 恢复现场。用法更新在 `AGENTS.md` 和 `agent-doc/mobile-debugging.md` 的「旋转录屏」一节。

## 验证

```bash
git diff --check
# 无输出

pnpm -C apps/mobile exec eslint hooks/useWindowSize.ts "app/(main)/_layout.tsx" components/main-bottom-sheet/components/player-control.tsx scripts/agent-android-rotation.mts
# exit 0

pnpm -C apps/mobile exec tsc --noEmit
# exit 0，无诊断

pnpm -C apps/mobile exec jest components/__tests__ features/theme --watchAll=false
# Test Suites: 11 passed, 11 total；Tests: 75 passed, 75 total（含 mock 了 useWindowSize 的看板娘相关用例）

pnpm -C apps/mobile exec expo export --platform android --clear --output-dir ../../.temp/export-android
# 导出成功
```

Android 真机（Xiaomi 23113RKC6C，Expo Dev Client），歌单 ID 7（本地歌单，104 首）：

- 三个场景都用 `agent:android:rotation` 拍了 `before` 和改后。静态截图用 `magick compare -metric AE -fuzz 2%` 比对：竖屏差异都不超过 0.05%，只有状态栏；正在播放页横屏 0.02%；歌单列表、歌单详情横屏约 0.11%，差异就是侧边 Tab 栏，按钮回到灰底正中，和栏底部的播放按钮、封面对齐，内容区位置不变。
- 歌单详情横屏转竖屏：改前有两帧「侧边 Tab 栏 + 单栏内容」；改后先显示完整的旧横屏布局（侧栏 + 双栏），下一帧直接切成底部 Tab + 单栏。
- 正在播放页改后录屏和上一轮结论一致，静态截图和改前一致。

iOS 模拟器（iPhone 18 Pro，iOS 27.0）：歌单页横屏截图里侧边 Tab 栏图标居中，和播放按钮、封面对齐。iOS 只拍了改后。

未执行：iOS 真机；iPad / 分屏 / Stage Manager 等窗口尺寸不等于屏幕的场景；宽于 `breakpoints.xl` 的宽版侧栏；其他用到 `useWindowSize` 的页面（首页、主题编辑器、封面选择器、描述编辑、看板娘）没有逐页录屏，只靠歌单页背景里的看板娘静态截图无变化做了间接确认。

## 提交

```txt
bf710424 chore(mobile): add playlist scenes to the rotation capture script
fe11d8d4 fix(mobile): stop expo-router TabList from doubling side safe-area insets
3140b634 fix(mobile): make useWindowSize follow Dimensions on native
```
