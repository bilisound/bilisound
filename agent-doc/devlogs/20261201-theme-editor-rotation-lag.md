# Bilisound - 20261201 主题编辑器旋转后两栏迟迟不切回单栏

## 背景

上一轮录屏检查（`agent-doc/devlogs/20261201-rotation-check-all-window-size-screens.md`）发现，编辑主题页（`apps/mobile/app/settings/theme/editor.tsx`）从横屏转回竖屏后，`md:flex-row` 的两栏会在竖屏窗口里多停约 0.7–0.8 秒才变回单栏，develop 上也一样。这里只用到 NativeWind 断点，没有和 JS 判断混用，所以不是之前那类「两个尺寸来源不同步」的问题。用户要求把它也修掉。

## 排查

在编辑页里临时加了日志：`Dimensions` 的 change 事件、页面渲染、两栏容器的 `onLayout`、两个 React `Profiler`（看板娘背景、表单），还有读取 CSS 变量 Context 的探针组件。在 Android 真机（Xiaomi 23113RKC6C）上横转竖，以 `Dimensions` 事件为 0：

| 时间   | 事件                                                      |
| ------ | --------------------------------------------------------- |
| +83ms  | `ThemeEditorPage` 因为顶层的 `useWindowSize()` 整页重渲染 |
| +259ms | 这次提交落地，表单子树的渲染耗时 139ms                    |
| +287ms | 两栏容器第一次以单栏布局（宽 340）                        |
| +567ms | 第二次提交，表单子树又花 76ms，宽度变成 379               |

`viewportSize` 在页面里只有一个用途：选图片时传给 `createYuruCharaUploadDraft` 算看板娘的初始缩放。它不影响渲染，却让整页在旋转时重渲染，还和 NativeWind 的断点更新挤在同一次提交里。

第二次提交来自安全区 inset 更新。探针显示，那一刻 CSS 变量 Context（`globalThis.__react_native_css_variable_context`）的引用变了，而且在 `GluestackUIProvider` 之上就已经变了。来源是 `react-native-css/src/components/react-native-safe-area-context.native.tsx`：react-native-css 把 `SafeAreaProvider` 换成了自己的包装，把四个方向的 inset 写成 `--react-native-css-safe-area-inset-*` 变量放进根部的 `VariableContextProvider`，供 `*-safe` 工具类使用。inset 一变，所有带 `className` 的组件都会重新解析样式。这是库的行为，每个页面在旋转后都会经历这一次，本次没有改动它。

尝试过用 agent-device 的 `react-devtools` 抓渲染 profile，Dev Client 连不上 8097 端口的 DevTools 后端，所以改用上述日志。

## 主要变更

### 1. 选图时再读取窗口尺寸

文件引用：`apps/mobile/app/settings/theme/editor.tsx:278`

```tsx
const draft = createYuruCharaUploadDraft(theme, {
  assetId: nextAsset.id,
  imageSize,
  // 只在选图时读取一次窗口尺寸，不在页面顶层订阅：订阅会让整页在旋转时重渲染（约 140ms），
  // 拖慢 md:flex-row 两栏切回单栏。
  viewportSize: Dimensions.get("window"),
  extractedColors: nextExtractedColors,
});
```

`Dimensions.get("window")` 和 `useWindowSize`（现在是 `useWindowDimensions`）是同一个数据源，选图那一刻读到的值不变。改后同样的日志里，第一次提交的渲染耗时从 139ms 降到 1ms，单栏布局在 +121ms 出现。

### 2. 文档

`agent-doc/architecture.md` 的 NativeWind 一节补充两条：只在真正依赖尺寸渲染的组件里订阅 `useWindowSize`，事件处理里用 `Dimensions.get("window")`；以及 react-native-css 的安全区包装会在 inset 变化时让所有 `className` 组件重新解析样式。

## 验证

```bash
pnpm -C apps/mobile exec tsc --noEmit
# exit 0

pnpm -C apps/mobile exec eslint app/settings/theme/editor.tsx
# 0 errors，1 warning：react-hook-form 的 watch 让 React Compiler 跳过这个组件，改动前就有

pnpm -C apps/mobile exec jest features/theme --watchAll=false
# Test Suites: 10 passed；Tests: 67 passed

pnpm -C apps/mobile exec expo export --platform android --clear --output-dir ../../.temp/export-android
# 导出成功

git diff --check
# 无输出
```

真机录屏（`agent:android:rotation --scene theme-editor` / `theme-editor-mascot`，改后标签 `after4`）：

```bash
pnpm -C apps/mobile run agent:rotation:compare -- --before base --after after4 --scene theme-editor --scene theme-editor-mascot
# theme-editor: portrait-start 0.001%, portrait-end 0.000%, landscape 0.000%
# theme-editor-mascot: portrait-start 0.000%, portrait-end 0.000%, landscape 0.000%
```

- 静态截图和 develop（`base`）一致。
- 横转竖过渡：修复前（`after3`）在旋转开始后 0.1–0.66 秒的窗口里一直是两栏；develop 上两栏一直停到约 0.7–0.8 秒。修复后在第 2 帧（约 0.17 秒，系统旋转动画还没结束）就已是单栏，约 0.48 秒后布局完全稳定；随后只剩安全区 inset 更新带来的一次小位移，所有页面都有。
- 看板娘调整模式改前改后一致。

未执行：真机上选图触发 `createYuruCharaUploadDraft`（需要通过系统文件选择器选图）；iOS。

## 提交

```txt
049a64e5 fix(mobile): stop the theme editor page from re-rendering on rotation
```
