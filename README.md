# Cyreneの罗盘

Cyreneの罗盘是面向 Windows 10/11 与触屏一体机的 Fluent 风格快捷启动器。它使用 Vue 3 与 Tauri 2 构建，默认主题色为桃粉色，并提供自定义单色主题与跟随 Windows 强调色的 Fluent 主题。

当前稳定版本：**27.0.0**。安装包可从 [GitHub Releases](https://github.com/Cyrene2008/CyreneCompass/releases/tag/v27.0.0) 下载。

发布页提供一个适用于普通用户的安装包：`CyreneCompass_27.0.0_x64-setup.exe`。安装到当前用户目录，不需要安装证书，也不要求用户拥有管理员凭据。

## 当前功能

- 常驻桌面的可拖动悬浮球，左键或触摸展开罗盘；右键与触屏长按不会触发操作。
- 桌面罗盘模式：在任意界面长按 Tab（默认 1 秒，可在设置中调整），一个完整的玻璃质感环形应用栏在屏幕中央展开；始终以屏幕中心为原点，鼠标朝某个方向移动即选中并高亮对应应用（中央同步显示其名称），松开 Tab 立即启动，移回中心松开则取消。子菜单选项松开后会直接打开对应的罗盘子菜单。可选劫持 Tab 键：按下时不会立即发送给应用，松开后才生效一次（系统级 Alt+Tab / Win+Tab 不受影响），长按满设定时长依然打开罗盘。
- 触屏拖动使用物理坐标手动定位与串行事件合并，在高 DPI 和多屏环境下避免抖动、跳动和移动距离缩短。
- 3×3 罗盘布局：中央按钮负责关闭或返回上一级，其余 8 个位置可配置动作或子菜单。
- 每次展开都从首页开始；动作执行成功后自动收起。
- 无操作自动收起默认开启，默认 10 秒，可在 3–30 秒间调节。
- 可调悬浮球大小、罗盘窗口大小、UI 缩放、图标大小、字体大小和背景透明度。
- 悬浮球支持最多 4 个字的圆形文字模式、Fluent 图标模式以及图片/GIF 模式；4 个字自动按两行显示，图片可选是否裁剪为圆形。
- UI 缩放最低 50%；无论缩放值如何，每个罗盘元素的物理点击区域均保底为 32 px。
- 简体中文、英文和日语随包提供，第一次打开就能离线使用。在 **常规 → 语言** 中还可选择繁體中文、Français 等 16 种语言。首次获取这些译文需要联网；翻译脚本由项目从 [translate.js 上游源码](https://github.com/xnx3/translate) 构建，随安装包提供。程序分批翻译整份内置文案，包括尚未打开的页面和弹窗。译文优先从微软 Edge 翻译服务获取，连接失败时会尝试 xnx3 的服务。自定义名称、文件路径和命令不会发给翻译服务。
- 译文按语言缓存在 Windows 当前账户的本地应用数据目录，使用 DPAPI 加密并校验完整性。下次启动先读缓存，再后台更新；断网时保留已有译文，缺失或原文已更改的条目暂用英文。显示译文已保存后，无须提前访问每个页面即可离线使用。
- 罗盘恢复好外观和位置后才显示。展开动画支持 Windows 的减少动画偏好，也可在 **常规 → 小习惯 → 减少动画** 手动关闭。
- 桃粉、Fluent、自定义主题色与深色模式；主题色通过单一强调色派生整套界面颜色。
- 离线 Fluent Iconify 图标选择器支持全库搜索与分页。系统文件图标默认优先，也可主动覆盖为自定义图片或 Iconify 图标。
- 原生文件拖放：文件、文件夹、快捷方式、媒体、脚本和可执行文件均由 Windows Shell 解析。
- `.lnk` 会额外解析真实目标用于识别，但执行时保留快捷方式本身，从而保留参数、工作目录和快捷方式行为。
- 支持文件路径、URI、URL、PowerShell 脚本，以及通过 `ShellExecuteW("runas")` 进行的管理员执行。
- 托盘常驻；右键菜单仅提供“打开设置”，退出只能在设置页经过三次确认完成。
- 本机回环 IPC 单实例限制，可检测不同完整性级别启动的已有实例。
- `TOPMOST + WS_EX_NOACTIVATE`：悬浮球和罗盘可显示在普通 UWP 应用及 PPT 放映上方，且不主动抢夺焦点；进入设置时临时恢复焦点以便输入。系统安全桌面、锁屏、登录界面和 `Win+Tab` 不在覆盖范围内。
- 高优先级登录计划任务与普通用户注册表启动项。开机启动直接显示悬浮球，不启动到托盘。
- Per-Monitor V2 DPI 清单，用于多屏和运行时缩放变化的基础适配；从屏幕边角展开时会约束在悬浮球所在显示器的工作区内。启动恢复位置时会完整校验屏幕工作区，越界、压到任务栏或异常坐标会回到主屏中央并自动修正记录。
- 内置更新检查、安装包下载、文件名/大小/Windows PE 文件头校验与安装器启动；关于页也提供仓库与 GPLv3 链接。

## 开发

要求：Node.js 20+、Rust stable、Windows 10/11、WebView2。

检查透明窗口时，可先运行 `bun run build`，再运行 `python scripts/check-window-shape.py`（需 Edge、Python Playwright 和 Pillow）。这个检查使用独立的无头浏览器和测试配置，验证悬浮球、展开中和展开后的罗盘四角透明，不会启动桌面程序。

运行前端回归测试：

```powershell
bun run test
```

Rust 单元测试（桌面罗盘方向计算、迟滞与死区逻辑）：

```powershell
cd src-tauri
cargo test
```

```powershell
bun install
bun run tauri:dev
```

只预览前端：

```powershell
bun run dev
```

## 构建

构建 Windows x64 安装包：

```powershell
bun run tauri:build
```

开发和打包都会先校验仓库内的 translate.js 源码，再把它编译进本地 Worker，无须从 npm 或 CDN 下载翻译脚本。源码版本、固定提交和升级步骤见[翻译 SDK 构建说明](./vendor/xnx3-translate/README.md)。

安装包输出为：

- `src-tauri/target/release/bundle/nsis/CyreneCompass_27.0.0_x64-setup.exe`

应用清单固定使用 `uiAccess=false`。项目不安装自签名证书，不复制系统进程令牌，也不要求安装到受保护目录。

## 权限与启动设计

- 主进程默认以当前用户身份运行，避免整个常驻程序持续持有管理员权限。
- 单个动作勾选“管理员”后才调用 UAC。
- 创建 `/RL HIGHEST` 登录计划任务时，会启动一次独立的提权 helper；主实例继续正常运行。
- 普通启动项写入 `HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run`，可作为无需管理员权限的兜底。
- 计划任务名：`CyreneCompassAutoStart`；注册表值名：`CyreneCompass`。

## 项目结构

```text
src/                         Vue 界面、主题、i18n、离线 Fluent 图标
src/CompassOverlay.vue       桌面罗盘模式的径向罗盘 overlay 界面
src-tauri/src/lib.rs         Windows 窗口、托盘、IPC、动作与启动任务
src-tauri/src/compass_mode.rs 全局 Tab 长按检测、方向跟踪与 overlay 窗口管理
src-tauri/windows-app-manifest.xml  Windows 应用清单
public/cyrene.png            应用 Logo
```

## 说明

项目当前版本为 `27.0.0`。配置以明文 JSON 保存在安装目录的 `data/cyrene-compass.json`，可直接随软件文件夹整体迁移；老版本用户首次启动会自动把 WebView 本地存储迁移到该文件。

- 作者：Cyrene2008 (星海昔涟)
- 版权：Copyright (C) Cyrene2008 2026. All Rights Reserved.
- 开源协议：[GNU General Public License v3.0](./LICENSE)
- 项目仓库：[Cyrene2008/CyreneCompass](https://github.com/Cyrene2008/CyreneCompass)

## 版本历史

### 27.0.0

- 修复悬浮球久置后首次点击可能要等待数秒的问题。Windows 会检查悬浮球能否继续绘制，在页面失去响应时尝试恢复。
- 收起罗盘时保留菜单，减少再次展开时的等待；移除定期扫描系统进程的保活逻辑。

### 26.0.6

- 悬浮球在恢复位置和样式后再显示；罗盘展开时就能打开设置，也可选择减少动画。修正透明窗口四角的黑边，以及浅色主题下的作者卡片。
- 语言菜单新增 17 种可选语言。翻译脚本随程序提供，整份界面译文按语言加密保存；首次翻译完成后，未打开过的页面也能离线显示。
- 图标库改为按需加载，支持全库搜索与分页浏览。

### 26.0.0 - 初次发布（2026-08-01）

- 发布适用于 Windows 10/11 与触屏一体机的首个公开版本。
- 提供可拖动悬浮球、3×3 多级罗盘、Fluent 设置界面和中英双语支持。
- 支持文件、快捷方式、URI、URL、PowerShell 脚本、管理员执行及 Windows Shell 图标解析。
- 支持自定义主题、文字球、图片/GIF 球、自定义动作图标、透明度、尺寸、字体和自动收起。
- 提供多屏/DPI 边界处理、手动物理坐标拖动、单实例 IPC、托盘、置顶与不抢焦点能力。
- 使用单一普通用户安装包，不包含 UIAccess 证书或令牌借用逻辑。
