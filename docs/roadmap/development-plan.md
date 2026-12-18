# 研发推进路线图

Desktop Tools 严格遵循 **单模块设计 → 单模块实现 → 单模块测试 → 单模块交付** 的渐进推进模式，禁止跨任务提前堆叠未授权的业务功能或空壳架构。

## 基础设施与设计系统阶段

- **TASK-001（已完成）**：项目初始化与技术栈搭建（Tauri 2 + Rust + React 19 + TS Strict + Vite + Tailwind CSS 4 + coss ui 最小基础 + i18next 三语基础 + 最小 IPC 验证页）。
- **TASK-002（已完成）**：工程架构与开发规范（模块化单体前后端分层、模块依赖边界守护、统一 IPC 与 `AppError` 错误模型、React Error Boundary、国际化多 namespace 与格式化工具、全套架构规范文档与 AGY 持久规则）。
- **TASK-003（已完成）**：视觉设计探索与 Design System 建立（Precision Desktop Craft 视觉体系、完整 OKLCH 色彩/字体/间距/圆角/边框/Elevation/Z-index/Icon/Motion/Density/Component Tokens、亮暗与高对比度基础变量、GLSL 材质参数预留与 CSS 降级、coss ui 公共组件样式适配与 Design System Preview 页面）。
- **TASK-004（已完成）**：全局主题系统（Rust `storage/settings` 原子持久化与损坏回退、`core/theme` 单调版本号跨窗口同步与原生标题栏联动、`index.html` 首屏防闪烁、全局 `useThemeStore` / `ThemeProvider`、高 DPI 百分比径向 `ThemeTransition` 及降级、`ThemeToggle` / `ThemeSelector` / `ThemePreview` 公共组件、高对比度与 `forced-colors` 适配、第三方组件适配注册表与 `/theme-window` 独立同步验证窗口）。
- **TASK-005（已完成）**：国际化与多语言系统（Windows 原生首选语言读取、`storage/settings` 容错统一持久化、`core/locale` 单调版本号跨窗口同步与原生标题本地化、模块化按需加载与 CLDR 复数、完整 `Intl` 区域格式化（含 SI/IEC 与 Byte/Bit 严格区分）、`LanguageSelector` / `LanguageToggle` / `LocalePreview` / `LocaleSettingsSection`、第三方适配契约、`pnpm i18n:check` 完整性与硬编码检查脚本、专业术语表与 `/i18n-window` 独立同步验证窗口）。
- **TASK-006（已完成）**：界面密度系统（7 大维度非线性 Density Token、`storage/settings` 容错统一持久化、`core/density` 单调版本号跨窗口同步、`index.html` 首屏防尺寸跳动、全局 `useDensityStore` / `DensityProvider`、全量现有 coss ui 组件深度密度适配含 WCAG 2.2 AA ≥24px 点击热区与 `size` 优先级、`DensitySelector` / `DensityToggle` / `DensityPreview` / `DensitySettingsSection`、局部密度锁死隔离、专业组件适配器契约与并排对比预览专区）。
- **TASK-007（已完成）**：基础 UI 组件体系（基于 `@coss` 官方原语与 `@devl` MIT 高级组件建立完整公共组件库，覆盖按钮操作、IME 安全输入与筛选、选择与表单校验、导航与溢出面包屑、菜单与上下文菜单、扁平 `Panel`/`Section` 与 `react-resizable-panels` 分栏、含 `DangerDialog` 焦点保护的浮层、数据展示、全局单一 `ToastProvider` 队列及结构化 `ErrorState`/`RetryPanel` 与桌面辅助原语；同步完善全套三语资源、`UiComponentsSection` 实时交互预览与 Devl 官网组件规划清单）。
- **TASK-008（已完成）**：静态图标与动态图标系统（按需引入 Lucide 静态图标、Motion 驱动 6 类交互触发与窗口/视口暂停守卫、`GlassIcon` 多层 SVG 玻璃与 `jiggicons-react` 免费 80 图标适配器、17 种统一语义状态映射、CC0 核验品牌图标、Windows 原生提取占位槽位、Rust `storage/settings` 持久化 `EffectsPreferences` 及 `IconSystemSection` 实时检索与演示专区）。
- **TASK-009（已完成）**：Motion 动效系统（统一 Motion Token/Easing/Spring 与 CSS `--dt-duration-*`/`--dt-ease-*`、4 档 `MotionMode` 与严格 OS 无障碍减动效优先策略、Rust `EffectsPreferences` 扩充 `motionMode`/`pageTransitions`/`dataAnimations` 跨窗口同步、`useMotionPreference`/`useReducedMotion`/`useWindowVisibility`/`useAnimationEnabled`、统一 Base UI 浮层退场防阻塞及微交互、`PageTransition`/`ExpandableSection`/`AnimatedList`/`AnimatedNumber`/`GestureSurface` 与 `MotionSettingsSection`、GLSL Shader 适配器契约预留及 `MotionSystemSection` 全量演示）。
- **TASK-010（当前已完成）**：GLSL Shader 与玻璃材质系统（8 项材质预设与 4 种 SDF 几何形状、原创 WebGL ES 1.00 液态玻璃折射/Fresnel/色散/指针光照着色器、单共享 WebGL Context 按需合成引擎与 `IntersectionObserver`/隐藏窗口暂停及 Context Lost 恢复、`GLSL → CSS Glass → Solid` 自动降级、`ShaderSurface`/`GlassSurface`/`GlassPanel`/`GlassToolbar`/`GlassButton`/`GlassPopover`/`GlassOverlay` 与 `MaterialSettingsSection`、Rust `EffectsPreferences` 材质持久化跨窗口同步及交互式 `Material Studio`）。
- **TASK-011（已完成）**：应用主框架与窗口管理（Windows 无边框自定义 `WindowTitleBar`/`WindowControls`、分组可折叠 `AppSidebar`、多标签 `WorkspaceTabs`、`react-resizable-panels` 持久化分栏、`InspectorPanel`/`BottomPanel`/`StatusBar`、全部一级业务模块路由与 `navigateToModule` 跨模块解耦通信、`UtilityWindowLayout` 独立浮窗容器、Rust `core::window` + `platform::windows::{display,material,window}` 多显示器/DPI 裁剪与 Windows 11/10 DWM `Mica`/`MicaAlt`/`Acrylic` 原生材质支持、主窗口防闪烁恢复显示、最小权限 Capabilities 与 `Window Management Preview`）。
- **TASK-012（当前已完成）**：全局设置中心（Schema v2 统一配置模型与 v1→v2 无损迁移、强调色预设/自定义 Hex 与字体排版缩放 Token、Rust 诊断日志实时过滤与原生文件对话框安全导入导出、受管存储目录统计与安全缓存清理、`useSettingsStore` / `SettingsProvider` 跨窗口同步、完整 15 分类 `SettingsCenterPage` 含实时多语言检索与联动预览、业务模块设置注册协议及三语资源）。
- **TASK-013（已完成）**：系统托盘、全局快捷键、原生通知、开机自启与任务中心（详见 [`desktop-integration.md`](../architecture/desktop-integration.md)）。
- **TASK-014（已完成）**：开发期 Component Lab 组件实验室（详见 [`component-lab.md`](../architecture/component-lab.md)）。

## 业务模块阶段（逐模块独立交付）

1. 端口及进程管理 (`process`)（TASK-015，已完成，[`process-module.md`](../architecture/process-module.md)）
2. 系统及网络监控 (`monitor`)（TASK-016，已完成，[`monitor-module.md`](../architecture/monitor-module.md)）
3. FRP 管理 (`frp`)（TASK-017，已完成，[`frp-module.md`](../architecture/frp-module.md)）
4. API 调试 (`api`)
5. 剪贴板管理 (`clipboard`)（TASK-019，已完成，[`clipboard-module.md`](../architecture/clipboard-module.md)）
6. 全局搜索 (`launcher`)
7. 截图录屏 (`capture`)
