# Desktop Tools 全局 Motion 动效系统规范

> 对应 **TASK-009**：基于 Design System、Theme System、Density System、基础 UI 组件与 Icon System 构建统一、可中断、无障碍优先的全局动效管理体系。

## 1. 设计原则

1. **有目的性（Purposeful）**：动效仅用于操作反馈、焦点与层级指引、状态变化或布局连续性，不添加纯装饰性漂浮或长时间循环演出。
2. **克制与效率优先（Restraint）**：作为专业桌面工程工具箱，微交互控制在 `80ms–180ms`，数值插值控制在 `240ms`，不得拖慢高频键盘/鼠标操作。
3. **可中断（Interruptible）**：快速连续点击、路由切换或实时数据突发更新时，新目标立即打断并平滑接管进行中的动画，严禁动画排队造成响应延迟。
4. **单运行时原则**：前端动画与物理弹簧统一基于 `motion` (`motion/react`)、原生 CSS Transitions 与 View Transitions API（主题切换），禁止引入职责重复的第二套动画运行时。

## 2. Motion Token 与 CSS 变量

统一维护于 [`src/design-system/motion/motionTokens.ts`](../../src/design-system/motion/motionTokens.ts) 与 [`src/design-system/styles/tokens.css`](../../src/design-system/styles/tokens.css)：

| Token 维度                                  | 规格值 / 成员                                                                                                                                                        | 说明                                          |
| ------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| **Duration (`--dt-duration-*`)**            | `instant (80ms)`, `fast (120ms)`, `normal (180ms)`, `medium (240ms)`, `slow (320ms)`                                                                                 | `[data-motion-mode='off']` 时全部归零为 `0ms` |
| **Easing (`--dt-ease-*`)**                  | `linear`, `in`, `out`, `inOut`, `standard`, `emphasized`, `decelerate`, `accelerate`                                                                                 | 对齐 Fluent / Precision Desktop Craft 曲线    |
| **Springs (`MOTION_SPRINGS`)**              | `snappy`, `gentle`, `responsive`, `tactile`                                                                                                                          | 适用于手势拖拽回弹等明确受控物理场景          |
| **Semantic Presets (`MOTION_TRANSITIONS`)** | `hover`, `press`, `focus`, `selection`, `enter`, `exit`, `expand`, `collapse`, `dialog`, `popover`, `tooltip`, `navigation`, `layout`, `feedback`, `themeTransition` | 组件按语义消费，避免散布硬编码参数            |

## 3. 全局动效模式与无障碍优先级

系统支持 4 种用户可配置模式（`MotionMode`：`system` | `full` | `reduced` | `off`），并严格区分：

- `motionMode`：用户选择与持久化配置（存于 Rust `storage/settings` 的 `EffectsPreferences.motionMode`）。
- `systemReducedMotion` / `manualReducedMotion`：Windows 系统与手动无障碍减动效偏好。
- `effectiveMode`（`EffectiveMotionMode`：`full` | `reduced` | `off`）：实际生效模式。

**无障碍优先铁律**（见 `resolveEffectiveMotionMode`）：

1. 若 `motionMode === 'off'`，则返回 `'off'`（关闭全部非必要动画）。
2. 若系统 `prefers-reduced-motion: reduce`、用户手动启用减动效或开启低性能模式（`lowPerformanceMode`），即使选择 `full` 或 `system`，也强制收敛为 `'reduced'`，绝不允许忽略系统无障碍设置。
3. 仅当无上述限制且 `motionMode` 为 `'full'`（或 `'system'` 且系统允许动效）时，`effectiveMode` 为 `'full'`。

## 4. 核心架构与 Hooks

- **唯一持久化与跨窗口同步**：复用 Rust `storage/settings` (`EffectsPreferences`) 与 `core::effects` (`app:effects-changed` + 单调 `revision`)，新增 `motionMode`、`pageTransitions`、`dataAnimations` 字段，与图标系统共用同一套权威状态。
- **桥接层**：[`src/app/providers/EffectsProvider.tsx`](../../src/app/providers/EffectsProvider.tsx) 将 Store 与主题无障碍状态注入 `MotionContextProvider`，同步更新根节点 `data-motion-preference` / `data-motion-mode` 并驱动 `MotionConfig reducedMotion`。
- **公共 Hooks**（从 `@/design-system/motion` 导出）：
  - `useMotionPreference()`：返回完整 `MotionRuntimeState`（含 `motionMode`、`effectiveMode`、`reducedMotion`）。
  - `useReducedMotion()`：返回当前是否处于减动效/关闭限制状态。
  - `useWindowVisibility()`：实时反映窗口前后台可见性（隐藏时自动暂停非必要动画与循环）。
  - `useAnimationEnabled(scope)`：按作用域（`'essential' | 'decorative' | 'page' | 'data' | 'layout' | 'theme'`）返回是否允许播放。
- **扩展适配器契约**：`registerMotionAdapter` / `notifyMotionAdapters` 为后续 **TASK-010 GLSL Shader** 预留 `shaderAnimationsEnabled` 信号。

## 5. 公共动效组件与边界约束

1. **浮层进退场防阻塞**（[`src/components/ui/`](../../src/components/ui/)）：`Dialog`、`AlertDialog`、`Popover`、`Menu`、`ContextMenu`、`PreviewCard`、`Tooltip`、`Drawer` 与 `Toast` 统一绑定 `--dt-duration-*` / `--dt-ease-*`，并在 `data-ending-style` 添加 `pointer-events-none` 防止退场阶段拦截底层点击。
2. **页面切换（`PageTransition`）**：采用克制 `180ms` 淡入与可选轻量横向位移，不卸载上层 Provider，不中断或重置后台运行任务计数。
3. **局部布局动画（`ExpandableSection` / `AnimatedList`）**：仅用于中小型交互列表与设置区块折叠；**严禁在 `SplitPane` 拖拽调节和大数据虚拟表格（TanStack Virtual）全行更新上施加布局动画**。
4. **数值过渡（`AnimatedNumber`）**：
   - 使用单实例可打断 `animate(motionValue, target)`，快速突发更新直接从当前视觉值平滑接管，绝不改变原始计算与存储精度，并与 `src/i18n/formatters/`、`dt-tabular` 结合。
   - **离散技术标识（PID、端口号、IP 地址、HTTP 状态码）必须传入 `discrete` 禁用插值**；紧急告警（`alert`）跳过动画即时显示。
5. **手势拖拽（`GestureSurface`）**：拖拽期间提供有效/无效投放状态指示，释放未命中或按下 `Escape` 立即取消并回弹归位。
6. **设置区块（`MotionSettingsSection`）**：[`src/components/settings/MotionSettingsSection.tsx`](../../src/components/settings/MotionSettingsSection.tsx) 提供完整三语、键盘与 Tooltip 支持。

## 6. 验证入口与测试

- 实时交互验证页面：启动后访问 `/design-system` 默认 `Motion System` 标签页，包含 Token 矩阵、无障碍优先级模拟、微交互、浮层进退场、可中断 `PageTransition`、模拟数值 `AnimatedNumber`（明确标注非真实遥测）、`GestureSurface`（含 `Esc` 取消）与 24 项离屏 `IntersectionObserver` 性能守卫演示。
- 自动化校验：[`tests/motion-system.test.ts`](../../tests/motion-system.test.ts) 与 `src-tauri/src/core/effects/mod.rs`、`src-tauri/src/storage/settings/mod.rs` 单元测试。
