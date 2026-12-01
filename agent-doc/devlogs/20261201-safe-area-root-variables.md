# Bilisound - 20261201 安全区 inset 变化不再让所有样式组件重渲染

## 背景

修主题编辑器旋转慢更新时（`agent-doc/devlogs/20261201-theme-editor-rotation-lag.md`）发现：旋转后约 250ms 安全区 inset 更新时，CSS 变量 Context（`globalThis.__react_native_css_variable_context`）的引用会整个换新，App 里所有带 `className` 的组件都要重新解析样式，主题编辑器的表单子树在这次提交里花了约 78ms。

来源是 react-native-css 的 Metro resolver：它把 `react-native-safe-area-context` 换成自己的包装 `react-native-css/src/components/react-native-safe-area-context.native.tsx`。包装里的 `SafeAreaEnv` 用 `useSafeAreaInsets()` 取 inset，与上层变量合并后通过 `VariableContextProvider` 下发 `--react-native-css-safe-area-inset-*`，供 `*-safe` 工具类和 `env(safe-area-inset-*)` 使用（编译器把 `env(safe-area-inset-top)` 编译成 `var(--react-native-css-safe-area-inset-top)`）。inset 一变，这个 Context 值就换新，所有读取 Context 的样式组件都会重渲染。上游 4.0.0-rc.1 和当前 nightly 仍是同样写法。

App 自身目前没有使用任何 `*-safe` 工具类。

## 主要变更

### 1. 最外层改用 root 变量

react-native-css 解析 `var()` 的顺序是：行内 → universal → 继承的 Context 变量 → `rootVariables`（`src/native/styles/variables.ts`）。`rootVariables(name)` 是可订阅的 observable，用 `set([[value]])` 写入，值不变时不会通知订阅者；只有解析到这个变量的元素会订阅。

patch 把包装拆成两种：

- 最外层（`HasSafeAreaEnvContext` 为 `false`）的 `RootSafeAreaEnv` 在 `useLayoutEffect` 里把四个 inset 写进 `rootVariables("react-native-css-safe-area-inset-*")`，渲染阶段不产生副作用；它向下提供的 Context 值是常量 `true`，inset 变化时子树直接跳过渲染。
- 嵌套的 `NestedSafeAreaEnv` 保留原来的 Context 覆盖。Context 变量优先于 root 变量，子树 inset 不同的语义不变。

文件引用：`patches/react-native-css@3.1.0-rc.1.patch`

```tsx
function RootSafeAreaEnv({ children }: PropsWithChildren) {
  const insets = useSafeAreaInsets();

  useLayoutEffect(() => {
    setRootInsets(insets);
  }, [insets]);

  return <HasSafeAreaEnvContext value={true}>{children}</HasSafeAreaEnvContext>;
}
```

只改了 `src/`：Metro 在原生端按 `react-native` 条件解析 `react-native-css/components/react-native-safe-area-context`，命中的就是这个源文件，dist 里的同名文件不参与原生打包。

限制：同时存在多个互不嵌套的顶层 `SafeAreaProvider` 时，它们会写同一组 root 变量。当前 App 只有 Expo Router 根部的一个。

### 2. 文档

- `agent-doc/architecture.md`：`patches/react-native-css` 一条改为列出两处修改；「安全区变量」一条改为说明原行为和 patch 后的行为。
- `agent-doc/mobile-debugging.md`：补充改了 `patches/` 后的 Metro 缓存问题（见下）。

## 过程中踩到的坑

- `pnpm patch` 的编辑目录里缺少 `CHANGELOG.md`，`pnpm patch-commit` 生成的 patch 里多了一段「删除 CHANGELOG.md」。手动删掉这段后重新 `pnpm install`，patch hash 变为 `9caa5ee4…`。
- 第一次在真机上加载就白屏，报 `RangeError: Maximum call stack size exceeded`，栈里全是 `get NativeModules`。curl bundle 后发现同时打进了旧 hash `0d18952d…` 的副本（147 处）和新 hash 的副本（70 处）：Metro 沿用了旧缓存里的解析结果。旧副本不被 react-native-css 的 resolver 认作内部文件，它对 `react-native` 的引用被重定向回自身，形成递归。用 `expo start --dev-client --clear` 重启 Metro 后，bundle 里只剩新副本，问题消失。
- 用 `CI=1` 启动 Expo 时 Metro 不监听文件变化，后续改动没进 bundle；去掉 `CI=1` 重启后正常。

## 验证

```bash
pnpm -C apps/mobile exec jest --watchAll=false
# Test Suites: 25 passed, 25 total；Tests: 125 passed, 125 total

pnpm -C apps/mobile exec expo export --platform android --clear --output-dir ../../.temp/export-android
# 导出成功；字节码里有 react-native-css-safe-area-inset-top 字符串

git diff --check -- . ':!patches'
# 无输出。patch 文件里有 5 处空白上下文行（统一 diff 中空行的上下文就是一个空格），属于 pnpm 生成的合法内容
```

真机与模拟器（临时代码，已撤回）：

- 在主题编辑器里保留上一轮的 Profiler 与 CSS 变量 Context 探针。Android（Xiaomi 23113RKC6C）横转竖：inset 更新那次提交，表单子树从 78ms 降到 14ms；探针不再报告 Context 变化，剩下的耗时来自内容宽度变化后的正常重排。
- 在根布局里临时放了一个 `pl-safe pt-safe pr-safe pb-safe` 的绝对定位元素，读取子元素位置：
  - Android：竖屏 left 0 / top 39.4，横屏 left 39.4 / top 39.4，转回竖屏 left 0 / top 39.4。
  - iOS 模拟器（iPhone 18 Pro，iOS 27.0）：竖屏 left 0 / top 62，横屏 left 62 / top 0，转回竖屏 left 0 / top 62。
- 用 `agent:android:rotation` 重拍正在播放、歌单详情、首页、编辑主题（标签 `after5`），和打 patch 前的产物比较：

```bash
pnpm -C apps/mobile run agent:rotation:compare -- --before <上一轮标签> --after after5 --scene <scene>
# now-playing: portrait-start 0.000%, portrait-end 0.000%, landscape 0.002%
# playlist-detail: portrait-start 0.000%, portrait-end 0.000%, landscape 0.000%
# home: portrait-start 0.000%, portrait-end 0.000%, landscape 0.000%
# theme-editor: portrait-start 0.001%, portrait-end 0.000%, landscape 0.000%
```

未执行：嵌套 `SafeAreaProvider` 场景（App 里没有）；iOS 真机；Web（这个 patch 只改 `.native.tsx`）。

## 提交

```txt
c5006055 fix(mobile): limit safe-area inset updates to elements that use them
```
