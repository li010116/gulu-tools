# 主题切换组件选型与适配方案（TASK-004 执行依据）

> 本文档在 TASK-003 结束后、TASK-004 开始前确立，基于对官方组件源码与 registry 依赖的实地核查制定。**实际功能实现与全局 Theme Manager 统一在 TASK-004 落地。**

## 1. 候选组件实地调研对比

| 候选组件                            | 官方来源 / Registry                                                                                                                | 核心依赖                                                                                             | 源码评估与本项目适配结论                                                                                                                                                                                                                                                           |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Devl Appearance Settings**        | `https://devl.dev/screens`<br>`https://devl.dev/r/appearance-settings.json`                                                        | `lucide-react`、`motion`、coss ui (`button`, `radio-group`, `segmented-control`, `slider`, `switch`) | 与本项目技术栈（Base UI + coss ui + Tailwind CSS 4 + Motion）**100% 同源**；包含精致的 `system / light / dark` 三态可视化选择交互。原始整屏模板含演示假数据与局部状态，TASK-004 中提取并适配其三态外观选择 UI，接入统一全局主题状态。                                              |
| **Animate UI Theme Toggler**        | `https://animate-ui.com/docs/components/buttons/theme-toggler`<br>`https://animate-ui.com/r/primitives-effects-theme-toggler.json` | 原语层零主题库依赖；上层按钮依赖 `next-themes`                                                       | **原语层（`ThemeToggler` primitive）设计极佳**：原生支持 `light / dark / system` 三态受控接口、自动在 `system` 与当前解析主题一致时跳过冗余动画、并在不支持 View Transitions API 或启用 Reduced Motion 时自动即时降级。**不引入 `next-themes`**，仅复用原语层状态机逻辑。          |
| **Magic UI Animated Theme Toggler** | `https://magicui.design/docs/components/animated-theme-toggler`<br>`https://magicui.design/r/animated-theme-toggler.json`          | `lucide-react`、`react-dom` (`flushSync`)                                                            | 提供轻量优雅的 `circle` 径向扩散 View Transition 动画，并包含关键的 **Windows 高 DPI（如 125% / 150%）兼容修复**：`::view-transition-new(root)` 的 `clip-path` 必须使用百分比坐标而非绝对 `px`，避免 Chromium/WebView2 首次过渡坐标偏移。原生仅二态，TASK-004 扩展为三态受控接入。 |
| **Devl Theme Studio**               | `https://devl.dev/components/theme-studio`<br>`https://devl.dev/r/theme-studio.json`                                               | `@base-ui/react`、`lucide-react`、`motion`、coss `slider`                                            | 定位为自定义色相/圆角/密度的交互式调色台与 CSS 导出器，并非亮/暗/系统三态切换器。保留作为未来 Component Lab 参考，**不作为 TASK-004 主题切换主控件**，以维护 Cobalt Steel 统一品牌识别与对比度基线。                                                                               |

## 2. TASK-004 最终选型组合

为了兼顾桌面快捷操作与完整外观设置两种高频场景，同时杜绝重复造轮子与状态割裂，TASK-004 采用**双入口、单一全局主题状态**架构：

### 2.1 快捷切换按钮（用于顶部栏 / 快捷工具条）

- **复用来源**：复用 **Animate UI `ThemeToggler` 原语**的三态受控切换逻辑 + 融合 **Magic UI `AnimatedThemeToggler`** 的百分比坐标 `circle` 径向扩散过渡；外层按钮采用本项目已适配的 **coss ui `Button`** 与 **Lucide 图标**（`Sun` / `Moon` / `Monitor`）。
- **交互模式**：支持 `light`、`dark`、`system` 三态循环或快速切换（可搭配提示 Tooltip 清晰标识当前模式及 `system` 实际解析值）。
- **零额外主题框架**：严禁引入 `next-themes`，完全由项目统一的 Zustand Theme Manager Store 驱动。

### 2.2 外观设置三态选择器（用于设置面板 / 预览控制台）

- **复用来源**：参考并复用 **Devl Appearance Settings（`@devl/appearance-settings`）** 的 `system / light / dark` 三态可视化预览卡片与 **coss ui `SegmentedControl` / `RadioGroup`** 结构。
- **适配要求**：移除原始模板中的演示假数据与独立局部 `useState`，改用本项目 `--dt-*` Design Token、三档密度变量与 `zh-CN / zh-TW / en-US` 三语翻译键。

## 3. 强制技术与兼容性约束（TASK-004 验收红线）

1. **单一全局状态真相源**：所有主题切换组件（快捷按钮、设置页三态选择器、预览控件、后续独立浮窗及托盘菜单）必须统一读写同一全局 Theme Manager 状态，严禁任何组件维护独立主题状态或私自读写 `localStorage` / `document.documentElement`。
2. **完整三态支持**：统一支持 `light`、`dark`、`system` 三种模式；当切换为 `system` 且实际解析结果与当前视觉主题一致时，仅更新模式状态与持久化配置，不触发多余全屏过渡动画。
3. **Windows WebView2 兼容性与高 DPI 修复**：
   - 仅使用基于百分比坐标的 `::view-transition-new(root)` `clip-path` 动画（`circle(0% at x% y%)` → `circle(r% at x% y%)`），避免 Windows 125% / 150% 缩放比例下的首次过渡错位。
   - 过渡时长克制在 `220ms–300ms` 区间，动画期间锁定冗余重复点击或平滑取消上次未完成过渡，避免 WebView2 闪烁。
4. **Reduced Motion 与优雅降级**：
   - 当检测到 `@media (prefers-reduced-motion: reduce)`、用户关闭应用动效、或运行环境不支持 `document.startViewTransition` 时，自动跳过 View Transition，降级为无闪烁的普通即时切换。
   - 保持无障碍完整：提供清晰的国际化 `aria-label`、`aria-pressed` / `role="radiogroup"` 与键盘焦点环，不单靠图标形状或颜色传达当前主题模式。
