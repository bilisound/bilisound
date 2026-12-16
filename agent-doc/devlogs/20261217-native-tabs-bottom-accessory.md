# Bilisound - 20261217 iOS 26+ 改用原生标签栏，正在播放条变成底部附件

## 背景

计划把导航换成原生实现：iOS 26+ 的底部标签栏是 Liquid Glass，也为 iPhone Duo 这类新形态铺路。改动前 `apps/mobile/app/(main)/_layout.tsx` 用 `expo-router/ui` 的 `Tabs` / `TabList` 自绘标签栏，「正在播放」是标签栏上方一条 64pt 的 `CurrentPlaying`（宽屏时是侧边栏里的 `CurrentPlayingTablet`）。换成原生标签栏后，这条指示放哪里没有现成答案，所以先在模拟器上做了 spike。

关键约束：

- `NativeTabs.BottomAccessory`（expo-router 58.0.27）只在 iOS 26+ 有实现，Android、Web 和 iOS 17–25 不渲染；项目 `deploymentTarget` 是 17.0。
- 系统会同时渲染两份附件内容（`regular` 与 `inline` 两种位置），状态必须放在组件外。播放状态本来就来自 `~/features/player` 的 hooks，满足这一点。
- 标签栏和附件悬浮在内容上方，屏幕内容需要自己留出底部空间。

## 主要变更

### 1. 运行时二选一

`apps/mobile/constants/platform.ts:6` 新增 `USE_NATIVE_TABS`（iOS 且主版本 ≥ 26）。`apps/mobile/app/(main)/_layout.tsx:300` 据此选择布局，原来的自绘布局改名为 `CustomTabLayout`，内容没有改动：

```tsx
export default function TabLayout() {
  return USE_NATIVE_TABS ? <MainNativeTabs /> : <CustomTabLayout />;
}
```

### 2. 原生标签栏与正在播放附件

新文件 `apps/mobile/components/main-native-tabs.tsx`：

```tsx
<NativeTabs minimizeBehavior="never" sidebarAdaptable tintColor={colorValue("--color-accent-500")}>
  {currentTrack && (
    <NativeTabs.BottomAccessory>
      <MiniPlayer />
    </NativeTabs.BottomAccessory>
  )}
  <NativeTabs.Trigger name="(playlist)" disableAutomaticContentInsets>
    {/* ... */}
  </NativeTabs.Trigger>
  {/* ... */}
</NativeTabs>
```

- 没有当前曲目时不渲染附件，标签栏收窄成单独的胶囊。
- `MiniPlayer` 用 `NativeTabs.BottomAccessory.usePlacement()` 区分 `regular` 和 `inline`，`inline` 只是封面更小。点击主体打开 `MainBottomSheet`（`useBottomSheetStore`），右侧按钮切换播放；缓冲中或占位曲目时显示转圈，与旧的 `CurrentPlaying` 一致。
- 附件高度由系统决定，没有沿用旧的 64pt。
- `sidebarAdaptable`：iPad 上标签栏变成顶部胶囊，可展开为侧边栏。iOS 26+ 的 iPad 因此不再显示旧的自绘侧边栏。
- 看板娘 `YuruChara` 挪到包在 `NativeTabs` 外的 View 里，仍然不可交互，会画在玻璃标签栏之上。

### 3. 内容留白只用 JS 的 safe area

expo-router 在 iOS 的 `NativeTabsView` 里给每个标签页内容各包了一层 `SafeAreaProvider`，它上报的是那块视图自己的 safe area，已经包含悬浮标签栏和附件。所以 `apps/mobile/hooks/useTabSafeAreaInsets.tsx:14` 在原生标签栏模式下直接取当前页面的值：

```tsx
const contextInsets = useContext(TabSafeAreaContext);
const providerInsets = useSafeAreaInsets();
const edgeInsets = USE_NATIVE_TABS ? providerInsets : contextInsets;
```

模拟器（iOS 27.2）上量到的 `bottom`：

| 设备与状态 | 根 provider | 标签页 provider |
| --- | --- | --- |
| iPhone 18 Pro 竖屏，无曲目 | 34 | 83 |
| iPhone 18 Pro 竖屏，有附件 | 34 | 139 |
| iPhone 18 Pro 横屏，有附件 | 20 | 120 |
| iPad Air 11"，有附件 | 20 | 84 |

iPad 上 `top` 从 32 变成 96，正好让出顶部的标签胶囊，页面标题不再被盖住。iPhone Duo 外屏有曲目时是 T0 / R84 / B72 / L0，标签栏是右下角的竖向胶囊。

歌单列表、歌单详情和拖拽排序列表原本就按这个 hook 给列表留白，不用改。另外两页把留白放进滚动内容里，内容可以滚到玻璃下面，末项也不会被挡住：

- `apps/mobile/app/(main)/settings.tsx:88`：`ScrollView` 加 `contentContainerStyle`。
- `apps/mobile/app/(main)/index.tsx:54`、`:78`：`Layout` 的底部留白改成 0，移到 `ScrollView` 的内容上。

这些改动都以 `USE_NATIVE_TABS` 为条件，其它平台算出的值与之前相同。

每个 `Trigger` 都加了 `disableAutomaticContentInsets`：expo-router 默认会让标签页里「首个后代链」上的 ScrollView 打开 UIKit 自动内容边距，和 JS 留白叠加后会出现双份空白。

### 4. 暂不开滚动收起

`minimizeBehavior` 写成 `never`。spike 里试过 `onScrollDown`，结论：

- UIKit 只沿每层第一个子视图往下找内容 ScrollView（react-native-screens 4.30 的 `findScrollViewInFirstDescendantChainFrom`），而 `components/layout.tsx` 先渲染页头，所以找不到，标签栏不收起。
- react-native-screens 的 `ScrollViewMarker` 可以显式登记 ScrollView，但原生实现在 `ios/gamma/` 下，必须在 pod install 时带 `RNS_GAMMA_ENABLED=1`，属于实验性 API；被标记的 ScrollView 还要设 `contentInsetAdjustmentBehavior="automatic"`，这又会和 JS 留白重复。
- 带 gamma 的构建能编过，设置页和歌单列表能收起；嵌套 Stack 里的歌单详情能收起但原生边距不生效。收起瞬间标签页的 `bottom` 会在 139 和 83 之间跳变。

第一版不引入这个开关，等 `ScrollViewMarker` 稳定后再考虑。

### 5. 测试

新增 `apps/mobile/hooks/__tests__/useTabSafeAreaInsets.test.tsx`，覆盖两种模式：原生标签栏下返回 provider 的值，其它情况返回 `TabSafeAreaContext` 的值。

## 验证

```bash
pnpm check
# exit 0：ESLint 0 errors，tsc 0 errors，Jest 30 suites / 142 tests passed，agent docs ok

git diff --check
# 无输出
```

iOS 模拟器（iOS 27.2，Expo Dev Client，未重新编译的原版 dev build，证明第一版不需要 gamma）：

- iPhone 18 Pro 竖屏，有曲目和无曲目：设置、查询、歌单列表、100 首的歌单详情，末行都在附件和标签栏上方，滚动时内容从玻璃下方经过，没有双份空白，标签栏不收起。
- 歌单详情的排序模式：末行和拖动把手没有被挡住，从最后一个把手往上拖能移动条目。
- 附件：播放 / 暂停、点击打开播放面板、从无曲目到有曲目时出现、删掉队列里最后一首后消失、杀进程重开后恢复。
- 标签页之外的页面（视频详情、设置的子页面）没有标签栏和附件，返回后恢复。
- iPhone 18 Pro 横屏、深色模式、查询页弹出键盘、连续快速点击标签和播放键：正常。
- iPad Air 11" 横竖屏：三个标签页的标题都在顶部胶囊下方，末行在附件上方，侧边栏可以展开和收起。
- iPhone Duo 外屏：内容停在竖向标签胶囊左侧，末行在附件上方。

独立 QA（另一个没有参与实现的 agent）录了 13 段屏并逐段抽帧检查，没有发现缺陷。

未执行：真机；iPhone Duo 展开态与横屏；iOS 26 以下的回退分支（只读了代码）；Android 与 Web 的设备验证（只有类型检查和测试）；`expo export`。截图与录屏在本地 `apps/mobile/.temp/native-tabs-spike/`，没有入库，也没有沉淀成可复用的截图脚本。

## 提交

```txt
54de1e72 feat(mobile): use native tabs with a now-playing accessory on iOS 26+
```
