# Component Lab 组件实验室架构规范（TASK-014）

> 本文档规范项目内置开发者工具工作台（`src/devtools/component-lab/`）的设计架构、沙盒隔离铁律、组件注册协议与生产安全边界。

## 1. 定位与路由边界

- **开发者专属内置工具台**：整合 Design Tokens、主题工作室、界面密度、公共 UI 组件展示与属性调节、Devl 注册表、图标、动效、材质、GLSL Shader 实验场、国际化伪本地化、无障碍检测、布局模拟器、窗口管理追踪、桌面能力诊断与性能压力测试台。
- **惰性分包与开发模式门控**：
  - `/devtools`、`/design-system` 与 `/ipc` 路由在 [`src/app/router/AppRouter.tsx`](../../src/app/router/AppRouter.tsx) 通过 `React.lazy(() => import('@/devtools/component-lab'))` 按需加载，避免拖累正式用户首屏打包体积。
  - 所有开发者路由受 `DevOnlyRoute` 与 [`isDeveloperRoutesAllowed`](../../src/app/navigation/navigationConfig.ts) 门控：生产构建默认关闭，仅在显式开启本地 `developerModeEnabled` 时解锁。
  - Rust 端开发示例命令 `task_create_dev_sample`（[`src-tauri/src/core/tasks/mod.rs`](../../src-tauri/src/core/tasks/mod.rs)）在 Release 构建下强制检查 `SettingsManagerState` 的 `developer_mode_enabled`，未解锁时返回 `PERMISSION_DENIED`。

## 2. 16 个核心实验专区

1. `overview`：实验室概览、注册条目数统计、快捷直达、收藏与最近查看。
2. `tokens`：动态计算 CSS Variables 检索、色彩预览及 Variable 名称一键复制。
3. `themes`：沙盒主题与品牌强调色测试，需经显式 `ConfirmDialog` 确认方可写入正式应用设置。
4. `density`：Compact / Standard / Comfortable 三档密度对比与局部尺寸调节。
5. `ui-gallery`：基于 `componentRegistry` 的组件画布、Stories、状态矩阵与延迟引入清单。
6. `devl-gallery`：严格区分已安装真实源码组件与 `devl-catalog.md` 未安装候选组件。
7. `icons`：复用静态 Lucide、动态 `AnimatedIcon`、状态 `StatusIcon` 与玻璃 `GlassIcon` / `JiggiconAdapter`。
8. `motion`：时长/弹簧物理调节器、连续中断测试与 Reduced Motion 降级开关。
9. `materials`：Solid / CSS Glass / WebGL Liquid Glass / 原生 DWM 边界展示与材质实验室。
10. `shaders`：真实 WebGL Uniform 调节与仅开发模式下启用的有限长度（8KB 上限）GLSL 试编译校验器。
11. `localization`：沙盒独立语言实例、伪本地化（保留 `{{var}}` 占位符）长文案压力与命名空间统计。
12. `accessibility`：沙盒 DOM 可访问名称扫描、WCAG 对比度测量、24px 点击目标检查与 Dialog 焦点恢复验证。
13. `layout`：`SplitPane`、`WorkspaceTabs`、`PageHeader`、`InspectorPanel`、`BottomPanel` 窄窗口与长文本溢出模拟。
14. `windows`：多显示器信息、原生背景材质状态与可追踪开发测试窗口一键清理。
15. `desktop`：全局快捷键、托盘、通知、后台任务与自启安全门控（打开实验室绝不擅自注册开机自启）。
16. `performance`：真实 `requestAnimationFrame` FPS、`PerformanceObserver` Long Tasks、DOM 节点数、WebGL 引擎统计及上限为 200 实例的可控压力测试台（绝不伪造 CPU/GPU/VRAM 数据）。

## 3. 沙盒隔离机制（强制约束）

- **状态隔离**：[`useComponentLabStore`](../../src/devtools/component-lab/stores/useComponentLabStore.ts) 仅写入 `desktop-tools.component-lab.v1`，禁止修改 `useSettingsStore`、`useThemeStore`、`useDensityStore`、`useLocaleStore`、`useEffectsStore`。
- **样式与上下文隔离**：[`PreviewSandbox`](../../src/devtools/component-lab/preview/PreviewSandbox.tsx) 通过局部 `data-theme`、`data-contrast`、`data-density`、`data-reduced-motion` 属性配合独立 `i18next.createInstance()`、`MotionContext.Provider`、`MaterialContext.Provider` 与 `IconConfigProvider` 包裹预览树；[`globals.css`](../../src/styles/globals.css) 的 `@custom-variant dark` 支持嵌套亮暗作用域防穿透。
- **严格清理**：离开实验室页面或组件卸载时，必须清除全部 `setInterval` / `requestAnimationFrame` / `PerformanceObserver`、终止压力测试并关闭由 Window Lab 创建的追踪测试窗口。

## 4. 组件注册协议（面向 TASK-015+）

1. 在 `src/components/` 新增可复用公共组件后，应通过 [`registerLabComponent`](../../src/devtools/component-lab/registry/componentRegistry.tsx) 或在 `componentRegistry.tsx` 中注册：
   - 必填字段：`id`、`nameKey`、`category`、`source`、`sourcePath`、`dependencies`、`license`、`status`、`defaultProps`、`controls`、`stories`、`render`、`codeSnippet`、`docs`。
   - 严禁创建动态 `eval` / `new Function` 运行任意 JS 或本地路径文件读取。
2. 状态矩阵展示必须明确区分「真实交互 Props」与「视觉状态模拟」，严禁用假状态冒充真实组件能力。
3. 未进入当前开发任务的重型专业组件（TanStack Table/Virtual、ECharts、Monaco、Konva、xterm.js、Three.js）仅可索引在 `PLANNED_FUTURE_COMPONENTS`，禁止提前安装依赖。
