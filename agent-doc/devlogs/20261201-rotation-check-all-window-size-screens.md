# Bilisound - 20261201 所有 useWindowSize 页面的旋转录屏检查

## 背景

`3140b634` 把 `hooks/useWindowSize` 改为在所有平台返回 `useWindowDimensions`（见 `agent-doc/devlogs/20261201-landscape-tab-bar-and-window-size.md`）。当时只录屏验证了正在播放、歌单列表、歌单详情三页，其余调用方只做了间接确认。用户要求把其他用 `useWindowSize` 的页面也录屏检查一遍。

除已验证的三页和 `(main)` Tab 布局外，剩下的调用方与对应页面：

| 调用方                                                                                    | 页面                             | 用途                          |
| ----------------------------------------------------------------------------------------- | -------------------------------- | ----------------------------- |
| `app/(main)/index.tsx`、`components/yuru-chara.tsx`                                       | 首页（看板娘也出现在其他主 Tab） | 窄高度判断、看板娘定位        |
| `components/action-menu.tsx`                                                              | 各处「更多操作」菜单             | 宽度 ≥ `sm` 时排成两列        |
| `app/utils/cover-picker.tsx`                                                              | 选择歌单封面                     | 列数                          |
| `components/video-detail/MetaData.tsx`、`components/download-button.tsx`                  | 视频详情、歌单详情头部           | 宽度 ≥ 768 时按钮显示完整文字 |
| `app/description.tsx`                                                                     | 视频简介 formSheet               | 最大高度                      |
| `app/settings/theme/editor.tsx`、`features/theme/components/editor-mascot-background.tsx` | 编辑主题、看板娘调整模式         | 看板娘预览定位                |

`app/description.tsx` 目前没有页面内入口，只能通过 `bilisound:///description?id=<BV号>` 打开。

## 主要变更

### 1. 旋转录屏脚本补齐场景

`apps/mobile/scripts/agent-android-rotation.mts` 新增 `home`、`playlist-detail-menu`、`cover-picker`、`video-detail`、`description`、`theme-editor`、`theme-editor-mascot` 七个场景，以及 `--video-id`、`--theme-id` 参数。场景通过 `requires` 声明需要的参数，用 `PLAYLIST_ID` / `VIDEO_ID` / `THEME_ID` 传给 `.ad` 文件；`teardown` 负责关菜单或返回。

文件引用：`apps/mobile/scripts/agent-android-rotation.mts:25`

```ts
const scenes: Record<string, { requires?: Param[]; teardown?: string[][] }> = {
  "now-playing": { teardown: [["press", 'label="收起播放器"']] },
  home: {},
  playlist: {},
  "playlist-detail": { requires: ["playlist-id"] },
  "playlist-detail-menu": { requires: ["playlist-id"], teardown: [["press", 'label="取消"']] },
  // ...
};
```

写场景时遇到两个回放限制：`.ad` 里 `scroll down --until <selector>` 必须带数值 amount（写成 `scroll down 0.6 --until ...`）；`playlist-detail-menu` 最初等待「调整顺序」，但测试歌单是云端绑定的，没有这一项，改为等待「修改信息」。

### 2. 改前改后对比脚本

新增 `pnpm -C apps/mobile run agent:rotation:compare -- --before <label> --after <label> --scene <scene>...`（`apps/mobile/scripts/agent-rotation-compare.mts`）：

- 用 `mpdecimate` + `showinfo` 找出画面变化的时间段，取第一段为竖转横、之后至少 2.5 秒开始的一段为横转竖，各截 9 帧，上排改前、下排改后，输出到 `.temp/ui-capture/compare/<scene>-p2l.png` / `<scene>-l2p.png`。
- 录屏画布固定是设备的自然方向（这台设备是 1440×3200），横屏画面只占中间 1440×648 一条。脚本按画布尺寸算出这条区域并先裁掉黑边，否则横屏帧小到看不清。
- 打印三张静态截图的差异像素占比，默认去掉顶部 150px 状态栏，用 `magick ... -metric AE -compare -format "%[distortion]"` 计算。

## 验证

```bash
pnpm -C apps/mobile exec eslint scripts/agent-rotation-compare.mts scripts/agent-android-rotation.mts
# exit 0

pnpm -C apps/mobile exec tsc --noEmit
# exit 0，无诊断

git diff --check
# 无输出
```

改前在 baseline worktree（`f88be185`，即 `origin/develop`）里用 8082 端口单独起 Metro，Dev Client 连过去拍 `base`；改后连回当前 worktree 的 8081 拍 `after3`。两组按相同顺序拍七个场景，参数为 `--playlist-id 7 --video-id BV1xm4y1D7yE --theme-id 1783266058075`。第一次拍改前时 `playlist-detail-menu` 失败，菜单一直开着，后面几个场景的静态截图都叠在菜单上；所以整组改前按同样顺序重拍了一遍。

```bash
pnpm -C apps/mobile run agent:rotation:compare -- --before base --after after3 --scene home --scene video-detail --scene playlist-detail-menu --scene cover-picker --scene description --scene theme-editor --scene theme-editor-mascot
# home: portrait-start 0.001%, portrait-end 0.000%, landscape 0.117%
# video-detail: portrait-start 0.000%, portrait-end 0.000%, landscape 0.000%
# playlist-detail-menu: portrait-start 0.000%, portrait-end 0.009%, landscape 0.048%
# cover-picker: portrait-start 0.000%, portrait-end 0.000%, landscape 0.000%
# description: portrait-start 0.000%, portrait-end 0.015%, landscape 0.027%
# theme-editor: portrait-start 0.000%, portrait-end 0.000%, landscape 0.000%
# theme-editor-mascot: portrait-start 0.000%, portrait-end 0.000%, landscape 0.000%
```

静态截图：首页、`playlist-detail-menu`、`description` 横屏的差异都在侧边 Tab 栏图标区域（x 210–428px），是 `fe11d8d4` 的修复；`description` 竖屏 0.015% 是弹层背后页面的遮罩淡入时机不同。其余逐像素一致。

过渡帧（Android 真机 Xiaomi 23113RKC6C）：

- 歌单详情 + 菜单，横转竖：改前有「底下页面已是单栏、左侧侧栏还在、菜单仍是两列」的帧；改后三者同一帧切换。
- 视频简介，横转竖：改前背后的歌单详情出现「侧栏 + 单栏」；改后侧栏和单栏同一帧切换。简介浮层的高度会晚一帧调整，改前改后都有，来自原生 formSheet 重新量内容高度。
- 视频详情，竖转横：改前先切成双栏但左栏偏宽、右侧列表标题被截断，约 300ms 后再跳到最终宽度；改后切到双栏那一帧就是最终布局。两边从旋转开始到布局稳定都在 1.2–1.3 秒左右，单次录屏的时间有波动。
- 封面选择器：没有混搭帧；竖转横时改后从 2 列切到 4 列比改前早。
- 首页、编辑主题、看板娘调整模式：改前改后过渡一致，没有混搭帧。
- 编辑主题横转竖后，`md:flex-row` 的两栏会在竖屏里停约 0.7–0.8 秒才变回单栏，改前改后一样。这里只用到 NativeWind 断点，没有和 JS 判断混用，属于既有的慢更新，本次未处理。

`FEATURE_MASS_DOWNLOAD` 为 `true`，下载按钮在歌单详情和视频详情里都会出现：竖屏只显示图标，横屏（宽 914dp ≥ 768）显示「下载」文字，两组截图一致。

未执行：iOS 上这七个场景的录屏。

## 提交

```txt
a784dfd1 chore(mobile): cover every useWindowSize screen in rotation captures
```
