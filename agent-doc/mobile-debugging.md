# Mobile 调试入口

本页用于 agent 调试 `apps/mobile`，尤其是已连接的物理 Android 设备。目标是减少进入主界面的试错成本。

## Android 物理机 + Expo Dev Client

1. 使用 `agent-device` 前，先按 skill 要求确认版本并读取工作流帮助。
2. 设备可能已被 `bilisound-tablet` 会话占用。遇到 `DEVICE_IN_USE` 时，复用提示中的 session，不要强行抢设备。
3. 遵守 `AGENTS.md` 的 [Agent Temporary Files](../AGENTS.md#agent-temporary-files) 规则：只用 Bilisound Expo Dev Client（`moe.bilisound.app.dev`），不用 Expo Go；临时截图、快照、日志、pid 文件写入仓库根目录 `.temp/`。
4. 先检查 Android dev client 是否可能落后于 native 相关提交：

```bash
pnpm -C apps/mobile run agent:android:doctor
```

该脚本只读取 adb / git 状态，不会重装 app。若它提示 stale 或 native-sensitive working tree changes，先重装 dev client：

```bash
pnpm -C apps/mobile exec expo run:android --no-bundler
```

5. 用 agent 专用脚本启动 Metro 并打开 dev app：

```bash
pnpm -C apps/mobile run agent:android:metro
pnpm -C apps/mobile run agent:android:open
```

`agent:android:metro` 先执行 `adb reverse tcp:8081 tcp:8081`，再用 `agent-device metro prepare` 启动或复用 Expo Metro；`agent:android:open` 以 `bilisound-tablet` 会话重启 dev app。需要手动执行或调整参数时，以 `apps/mobile/package.json` 中这两个脚本的命令为准。不要裸跑长期运行的 `expo start`。

6. 首屏通常是 Expo Dev Client 服务器列表，不是业务主界面。选择 `http://127.0.0.1:8081` 对应的 `Bilisound Dev`。
7. 看到 `歌单`、`查询`、`设置` 后，才算进入业务主界面。
8. 若 `snapshot -i` 为空，或 raw tree 只看到 `ComposeView` / `Tools`，通常是 Expo Dev Client 右上角 `Tools button` 浮层污染了 accessibility tree。打开 Expo dev menu，关闭 `Tools button` 开关，再重新抓 snapshot。
9. 当前未发现项目级 npm / Expo 配置能在启动时强制关闭 `Tools button`。不要用固定坐标脚本假装自动关闭；该开关属于设备本地 dev menu 状态，先手动关闭一次更可靠。
10. 调试结束后停止 `metro prepare` 输出里的 `pid`，并删除它生成的 `apps/mobile/.agent-device/` 临时日志目录。

## 歌单详情截图

进入 Dev Client 的业务主界面后，准备一个至少含两首曲目的本地歌单和一个云端绑定歌单。传入两个歌单的数字 ID。`--session` 默认使用 `bilisound-tablet`，如果设备已由其他会话占用，就传入提示中的会话名。多台设备连接时可以指定 `--device <adb 序列号>`。

```bash
pnpm -C apps/mobile run agent:android:capture -- --label before --local-id <本地歌单ID> --cloud-id <云端歌单ID>
pnpm -C apps/mobile run agent:android:capture -- --label after --local-id <本地歌单ID> --cloud-id <云端歌单ID>
```

场景文件位于 `apps/mobile/ui-capture/scenarios/`。脚本用 agent-device 打开歌单详情并验证场景，然后将 PNG 写入仓库根目录 `.temp/ui-capture/<label>/`。两次都会生成本地歌单详情、本地歌单菜单和云端歌单菜单。`after` 还会拍摄本地歌单的排序模式。

## 旋转录屏

进入 Dev Client 的业务主界面后，用同一个脚本录制竖屏 → 横屏 → 竖屏的旋转过程。`--session` / `--device` 与歌单详情截图相同。

```bash
pnpm -C apps/mobile run agent:android:rotation -- --label before
pnpm -C apps/mobile run agent:android:rotation -- --label before --scene playlist-detail --playlist-id <歌单ID>
pnpm -C apps/mobile run agent:android:rotation -- --label before --scene video-detail --video-id <BV号>
```

| `--scene`              | 页面                                       | 需要的参数 / 前提                              |
| ---------------------- | ------------------------------------------ | ---------------------------------------------- |
| `now-playing`（默认）  | 正在播放（底部播放面板）                   | 底部有「当前播放」迷你栏，播放面板处于收起状态 |
| `home`                 | 首页（查询）                               | 无                                             |
| `playlist`             | 歌单列表                                   | 无                                             |
| `playlist-detail`      | 歌单详情                                   | `--playlist-id`                                |
| `playlist-detail-menu` | 歌单详情 +「更多操作」菜单（`ActionMenu`） | `--playlist-id`                                |
| `cover-picker`         | 选择歌单封面                               | `--playlist-id`                                |
| `video-detail`         | 视频详情                                   | `--video-id`                                   |
| `description`          | 视频简介（formSheet）                      | `--video-id`                                   |
| `theme-editor`         | 编辑主题                                   | `--theme-id`                                   |
| `theme-editor-mascot`  | 编辑主题的看板娘「调整位置和大小」模式     | `--theme-id`，且该主题已上传看板娘图片         |

脚本先回放 `apps/mobile/ui-capture/scenarios/<scene>-rotation.ad` 打开页面并拍竖屏起始截图，再直接调用 agent-device 录屏并旋转，最后补拍横竖屏静态截图并按场景恢复现场（收起面板、关菜单或返回）。`record start` 不能写进 `.ad` 回放，否则会报设备锁错误，所以录屏放在脚本里执行。新增页面时加一个 `<scene>-rotation.ad`，并在脚本的 `scenes` 里登记。产物写入仓库根目录 `.temp/ui-capture/<label>/`，文件名以场景名开头：

- `<scene>-rotation.mp4`：旋转全过程录屏。
- `<scene>-rotation-sheet.png`：用 ffmpeg `mpdecimate` 去掉近似重复帧后拼成的总览图，旋转过渡中每个有变化的画面占一格。
- `<scene>-portrait-start.png`、`<scene>-portrait-end.png`、`<scene>-landscape.png`：静态截图。

歌单、视频、主题 ID 可以从设备上的数据库副本里查：`adb exec-out run-as moe.bilisound.app.dev cat files/SQLite/playlist > .temp/playlist.db`，再用 `sqlite3 -readonly` 查 `playlist_meta`、`playlist_detail`、`theme_profile`。`playlist-detail-menu` 的场景等待「修改信息」，云端绑定和本地歌单都能用。

### 改前改后对比

两组产物拍好后，用对比脚本生成过渡帧对比图并比较静态截图：

```bash
pnpm -C apps/mobile run agent:rotation:compare -- --before before --after after --scene now-playing --scene playlist-detail
```

- 每个场景在 `.temp/ui-capture/compare/` 下生成 `<scene>-p2l.png`（竖转横）和 `<scene>-l2p.png`（横转竖），上排是 `--before`，下排是 `--after`，每排是旋转开始后 0.1–0.66 秒的 9 帧。录屏画布固定是设备的自然方向，脚本会裁掉另一方向画面的黑边。
- 终端打印三张静态截图的差异像素占比，默认去掉顶部 150px 状态栏（`--status-bar` 可调）。

改前要拍集成分支上的版本时，按 tuu-create-feature 的 UI 验收约定另建 baseline worktree，装依赖后用另一个端口起 Metro，让 Dev Client 连过去：

```bash
adb reverse tcp:8082 tcp:8082
# 在 baseline worktree 的 apps/mobile 下
EXPO_PUBLIC_ENV=development agent-device metro prepare --project-root . --kind expo --public-base-url http://127.0.0.1:8082 --port 8082
agent-device open moe.bilisound.app.dev "exp+bilisound-client-mobile://expo-development-client/?url=http%3A%2F%2F127.0.0.1%3A8082" --platform android --session bilisound-tablet
```

两组产物要按相同的场景顺序拍：前一个场景留下的页面会出现在弹层后面，顺序不同会让静态截图产生和改动无关的差异。

拍完 baseline 后，先用同样的 `agent-device open ... ?url=http%3A%2F%2F127.0.0.1%3A8081` 把 Dev Client 连回当前分支的 Metro，再停掉 8082。停掉 Metro 不会卸载已经加载的 JS，否则设备会一直跑 baseline 的旧代码，看起来像修复又回退了。用 `adb shell dumpsys activity activities | grep dat=` 能看到 Dev Client 最后一次打开的 URL。

本机需要 `ffmpeg` 和 ImageMagick 7（`magick`）。旋转过渡只持续几百毫秒，静态截图看不出来，判断旋转时布局是否同步要看总览图、对比图或录屏。

## 常见判断

- `snapshot -i` 能确认页面结构和可点击节点，但不能证明图片、阴影、透明度等视觉内容正确。
- 图片、布局、横屏、SafeArea、NativeWind/StyleSheet 迁移必须截图验证。
- `agent-device metro reload` 后如果掉回系统桌面或 Dev Client 页，重新打开 app 并再次选择 `127.0.0.1:8081`。
- Expo Dev Client 的 `Tools button` 是 a11y 验证常见干扰源；业务 UI 视觉正常但 snapshot 为空时，优先检查它，而不是直接判定页面无语义。

## Metro 编译环境异常排查（布局错位 / a11y 树异常 / className 不生效）

下面的现象记录于 NativeWind v4 时期（当时靠 Babel JSX 转换处理 `className`）。v5 改由 `react-native-css` 的 Metro resolver 与 CSS transformer 处理，组件名不再是 `CssInterop.*`，但 Metro 缓存与 watchman 失效时同样会表现为大面积 `className` 不生效，排查步骤不变。

**现象**（2026-08 真机会话实测）：

- NativeWind 样式大面积失效：AlertDialog 内容堆叠在屏幕左上角、无遮罩、按钮全宽垂直堆叠（flex-row / justify-center / w-full 全部不生效）。
- a11y 树不稳定：对话框按钮时隐时现、bounds 与实际渲染位置错位，导致 agent-device 点击/ref 操作失败，被迫用 raw ref 或坐标盲点。
- Metro 日志持续刷 `Cannot update a component (CssInterop.View) while rendering a different component (CssInterop.Modal/View/Text/Image)`，且告警横幅会遮挡底部 tab 栏。

**根因**：watchman 的 fsevents watch 反复 recrawl（事件丢失）→ Metro 感知不到文件变化、转换缓存不一致 → 部分模块（尤其 node_modules 里的 @gluestack-ui 等）拿到未走 NativeWind JSX 转换的旧编译产物 → className → style 转换失效。**与业务代码无关**，同一份代码在干净环境下完全正常。

**排查步骤**：

1. 检查 watchman 状态：

```bash
watchman watch-project <仓库根目录>
```

出现 `Recrawled this watch N times` 警告即命中本问题。

2. 确认代码改动真的进了 bundle（`agent-device metro reload` 不生效 ≠ 代码无效，先验证）：

```bash
curl -s "http://127.0.0.1:8081/.expo/.virtual-metro-entry.bundle?platform=android&dev=true&minify=false" -o .temp/bundle.js
# 在仓库根目录执行；检查你最近的改动标记是否出现在 bundle 里
```

3. 修复：重置 watchman 并重启 Metro：

```bash
watchman watch-del <仓库根目录>
watchman watch-project <仓库根目录>
# kill 旧 Metro 后重新启动（必要时带 --clear 清 Metro 缓存）
```

**改了 `patches/` 之后**：pnpm 会把打过 patch 的包装进带新 hash 的目录，旧 hash 目录仍留在 `node_modules/.pnpm` 里。Metro 复用旧缓存时，可能把新旧两份 `react-native-css` 打进同一个 bundle。旧副本不被 resolver 识别为「内部文件」，它对 `react-native` 的引用会被重定向回自己，启动时报 `RangeError: Maximum call stack size exceeded`，栈里全是 `get NativeModules`。确认方法：

```bash
curl -s "http://127.0.0.1:8081/.expo/.virtual-metro-entry.bundle?platform=android&dev=true&minify=false" -o .temp/bundle.js
grep -o 'node_modules/\.pnpm/react-native-css@[^/]*' .temp/bundle.js | sort | uniq -c
```

出现两个 hash 就清缓存重启 Metro。`agent-device metro prepare` 没有清缓存选项，用 `pnpm -C apps/mobile exec expo start --dev-client --clear --port 8081` 在后台启动（遵守长期运行进程规则）。不要加 `CI=1`：CI 模式下 Expo 不监听文件变化，之后的改动都不会进 bundle。

**教训**：在 Metro watch 失效的情况下做过多个「修复实验」（cssInterop 注册、硬编码 className 等）都看似无效，实际是改动从未进入 bundle。凡是在改代码后怀疑「修复不生效」，**先 curl bundle 确认改动已编译**，再讨论代码本身。
