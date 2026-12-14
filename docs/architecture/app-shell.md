# 应用主框架与窗口管理架构规范（TASK-011）

> 本文档定义 **Desktop Tools** 的应用主框架（App Shell）、多模块导航与路由规范、公共工作区容器、多窗口协调机制、Rust 原生窗口管理、多显示器/高 DPI 适配与 Windows 原生材质边界。所有后续业务模块（`process` / `monitor` / `frp` / `api` / `clipboard` / `launcher` / `capture`）必须直接嵌入本框架与布局规范，禁止各自重建外层壳或独立持久化窗口布局。

## 1. App Shell 分层设计

Desktop Tools 采用 Windows 10/11 原生客户端形态，主窗口与独立工具窗口严格全视口锁定（`h-screen w-screen overflow-hidden`），由内部工作区各自管理局部滚动区：

```text
+-------------------------------------------------------------------+
| WindowTitleBar (App Icon · Title · Search Entry · Theme/Locale ·  |
|                 AlwaysOnTop · Min / Max-Restore / Close)          |
+-----------+-----------------------------------+-------------------+
|           | PageHeader / WorkspaceTabs        |                   |
| AppSidebar|-----------------------------------| InspectorPanel    |
| (Grouped, |                                   | (Optional Right   |
|  Collapse | Active Module Route (<Outlet />)  |  SplitPane)       |
|  to Icon  | (Wrapped in AppErrorBoundary +    |                   |
|  Rail)    |  PageTransition)                  |                   |
|           |-----------------------------------|                   |
|           | BottomPanel (Output / Diagnostics)|                   |
+-----------+-----------------------------------+-------------------+
| StatusBar (Module · Desktop/Browser · Tasks · Locale/Density/     |
|            Theme · Backdrop · Panel Toggles · Version)            |
+-------------------------------------------------------------------+
```

### 各区域职责与目录映射

| 区域               | 组件实现                                                    | 职责说明                                                            |
| ------------------ | ----------------------------------------------------------- | ------------------------------------------------------------------- |
| **Main Shell**     | `src/layouts/app-shell/AppShell.tsx`                        | 主窗口壳层，组合标题栏、可调分栏、错误边界、页面过渡与状态栏        |
| **Utility Shell**  | `src/layouts/utility-window/UtilityWindowLayout.tsx`        | 独立辅助窗口统一壳层，复用全局 Theme / Locale / Density / 窗口控制  |
| **TitleBar**       | `src/components/desktop/titlebar/WindowTitleBar.tsx`        | 拖拽热区、双击最大化/还原、`Alt+Space`/右键系统菜单、失焦态透明度   |
| **WindowControls** | `src/components/desktop/window-controls/WindowControls.tsx` | 置顶、全屏、最小化、最大化/还原、关闭（危险 hover 高亮）            |
| **Navigation**     | `src/components/desktop/navigation/AppSidebar.tsx`          | 分组导航、折叠为图标轨道、键盘上下导览、右键菜单派生浮窗/收藏       |
| **PageHeader**     | `src/components/desktop/workspace/PageHeader.tsx`           | 面包屑、标题、状态槽、主次操作与紧凑工具栏插槽                      |
| **WorkspaceTabs**  | `src/components/desktop/workspace-tabs/WorkspaceTabs.tsx`   | 新建、关闭、关闭其他/右侧、固定、未保存标记、拖拽排序、溢出左右滚动 |
| **InspectorPanel** | `src/components/desktop/inspector/InspectorPanel.tsx`       | 右侧可拖拽详情检查器，完整覆盖 loading / error / empty / ready      |
| **BottomPanel**    | `src/components/desktop/panels/BottomPanel.tsx`             | 底部可折叠/可拖拽输出与诊断面板                                     |
| **StatusBar**      | `src/components/desktop/status-bar/StatusBar.tsx`           | 真实运行时模式、后台任务计数、全局设置态与面板开关                  |

## 2. 信息架构与跨模块导航

导航配置集中维护在 `src/app/navigation/navigationConfig.ts`：

- **工作台**：`/overview`
- **系统工具**：`/process`（端口及进程管理）、`/monitor`（系统及网络监控）
- **网络与开发工具**：`/frp`（FRP 管理）、`/api`（API 调试）
- **桌面效率工具**：`/clipboard`（剪贴板管理）、`/launcher`（全局搜索）、`/capture`（截图录屏）
- **应用管理**：`/settings`（全局设置入口）、`/about`（关于应用）、`/devtools`（开发调试与 Window Management Preview，生产构建默认隐藏）

### 跨模块解耦约定

- 模块之间严禁直接读写彼此的 Zustand Store 或私有状态。
- 跨模块跳转统一通过 `src/app/navigation/crossModuleNav.ts` 导出的 `navigateToModule(navigate, moduleId, params)` 与 `buildModuleRouteUrl(moduleId, params)` 传递路由查询参数。

## 3. 窗口管理架构（Tauri 2 + Rust）

### 3.1 前后端分层

- **Rust 窗口拓扑与材质原语**：
  - `src-tauri/src/platform/windows/display/mod.rs`：采集显示器物理与逻辑 `work_area`、`scale_factor`，执行 `clamp_bounds_to_monitors` 多屏边界裁剪（防止窗口偏移至离线屏幕或任务栏下，兼容负坐标副屏）。
  - `src-tauri/src/platform/windows/window/mod.rs`：安全应用裁剪后逻辑边界并读取窗口几何状态（自动跳过 Windows `-32000` 最小化哨兵坐标）。
  - `src-tauri/src/platform/windows/material/mod.rs`：通过 `RtlGetVersion` 查询真实 Windows Build，并经 Tauri `EffectsBuilder` 切换 `none | mica | mica-alt | acrylic`。
- **Rust 生命周期与管理器**：
  - `src-tauri/src/core/window/mod.rs`：`WindowKind` 策略、`WindowManagerState`、`LayoutManagerState`，严格校验 `label` 字符集与内部路径白名单（拒绝外部协议/双斜杠），提供 18 个标准化 Tauri 命令并通过 `app:layout-changed` 与 `app:window-*` 广播跨窗口状态。
  - `src-tauri/src/core/lifecycle/mod.rs`：主窗口设置 `"visible": false` 与 `"decorations": false` 启动，在 Rust `setup` 阶段先完成裁剪后窗口位置/最大化/置顶/主题/语言/原生材质恢复，再执行 `show()`，杜绝启动闪烁与位置跳动。

### 3.2 窗口类型策略（`WindowKind`）

| `WindowKind`        | 实例策略 | 持久化位置 | 典型用途                                 |
| ------------------- | -------- | ---------- | ---------------------------------------- |
| `main`              | 单实例   | 是         | 桌面应用主框架                           |
| `utility`           | 多实例   | 按需       | `/utility-window` 独立模块工具浮窗       |
| `preview`           | 多实例   | 按需       | `/theme-window`、`/i18n-window` 验证窗口 |
| `developer`         | 多实例   | 按需       | 开发期预览与调试窗口                     |
| `launcher`          | 单实例   | 否         | TASK-017 全局搜索浮窗                    |
| `clipboard`         | 单实例   | 否         | TASK-016 剪贴板快捷浮窗                  |
| `capture-overlay`   | 单实例   | 否         | TASK-018 全屏截图遮罩（锁定标准密度）    |
| `recording-control` | 单实例   | 否         | TASK-018 录屏浮动控制条                  |

## 4. 布局持久化与后台生命周期分离

- **布局持久化**：全局 `AppLayoutPreferences`（`sidebarExpanded`、`sidebarWidth`、`inspectorOpen`、`inspectorWidth`、`bottomPanelOpen`、`bottomPanelHeight`、`bottomPanelTab`、`moduleLayouts`）由 Rust `storage/settings` 原子写入，并通过单调递增 `revision` 经 `app:layout-changed` 同步至多窗口。
- **拖拽防抖与边界守卫**：`SplitPane` 仅在用户交互拖拽结束（`meta.isUserInteraction`）后提交新宽度/高度，避免程序化同步导致状态循环更新。
- **生命周期分离**：`src/app/lifecycle/appLifecycle.ts` 提供全局后台任务注册表，切换模块路由、开启/关闭侧边栏或关闭独立工具窗口绝不中断正在运行的后台服务或采集任务。

## 5. 原生标题栏与 Windows 材质边界

- **自定义标题栏**：主窗口启用 `"decorations": false`，非拖拽控制按钮显式标注 `data-no-drag`，拖拽区调用官方 `getCurrentWindow().startDragging()`（受 `core:window:allow-start-dragging` 最小权限保护），同时保留窗口最小化、最大化/还原、置顶与 `Alt+Space` / 右键系统控制菜单。
- **Windows 原生材质**：仅对允许透明通道的顶层窗口应用 `Mica` / `Mica Alt` / `Acrylic`，数据表格、代码与日志区保持 `Solid` 不透明；开启高对比度或降级为 `none` 时自动回归不透明底色，确保无障碍可读性。
- **最小权限安全边界**：`src-tauri/capabilities/default.json` 严格按受管窗口标签模式授权，禁止任意外部 URL 注入与任意 Shell 执行权限。
