# 公共 UI 组件使用规范与组件清单

> 本文档定义 `Desktop Tools`（TASK-007 起生效）的公共 UI 组件使用规范、来源矩阵、状态与无障碍基线及已知限制。所有业务模块必须优先复用公共组件，禁止重复造轮子或凭空仿造官方组件源码。

## 1. 组件复用与选型优先级

1. **现有项目组件**：优先直接复用已落地适配的组件（`src/components/{ui,devl,data-display,feedback,desktop,settings}/`）。
2. **coss ui 官方组件**：通过 `components.json` 已注册的 `@coss` registry 安装真实源码（`pnpm dlx shadcn@latest add @coss/<name>`）。
3. **Devl 官方组件**：通过 `@devl` registry 安装真实 MIT 源码（`pnpm dlx shadcn@latest add @devl/<slug>`）并存放于 `src/components/devl/`，保留来源与 MIT 归属声明。
4. **Base UI 原语封装**：`@base-ui/react`（`Menubar`、`NavigationMenu` 等）结合项目 Design Token 封装。
5. **成熟专业组件**：如 `react-resizable-panels`（`SplitPane` / `ResizablePanel`）。
6. **轻量自定义封装**：仅在官方生态缺失且跨模块必需时补齐（如 `SearchInput` CJK IME 防护、`ConfirmDialog`/`DangerDialog`、`MetricCard`、`RetryPanel`）。

## 2. 全局适配强约束

- **单一 Toast 容器**：全应用仅在 `src/app/providers/AppProviders.tsx` 挂载一次 `@coss/toast` 的 `ToastProvider` + `AnchoredToastProvider`，通过 `toastManager` 触发通知；禁止任何业务模块或 Devl 组件额外挂载独立 Toast 容器。
- **主题同步**：所有组件消费语义 CSS Variables（`--background`、`--foreground`、`--primary`、`--dt-material-*`），禁止硬编码色值，浮层经 `Portal` 继承根级主题与 `high-contrast`。
- **三档密度兼容**：默认绑定 `--dt-control-h-*`、`--dt-control-px-*`、`--dt-space-*`、`--dt-font-size-*`、`--dt-list-item-h`、`--dt-inspector-row-h` 与 `--dt-table-*`；`size` 显式属性优先生效，同时保障 Compact 下 WCAG 2.2 AA ≥24px 点击热区。
- **零硬编码文案**：组件内置 ARIA 标签与默认动作文案统一走 `common` namespace（`zh-CN` / `zh-TW` / `en-US`）。
- **键盘与安全边界**：
  - `DangerDialog` 强制禁用外部点击误关闭（Base UI `AlertDialog`），且初始焦点锁定于“取消”按钮。
  - `SearchInput` 内置 `compositionstart` / `compositionend` 与 `isComposing` 守卫，中文输入法组合选词期间绝不误触发 `onSearch`，按 `Escape` 清空。
  - `ExternalLink` 自动强制附加 `rel="noopener noreferrer"` 并带外链语义提示。

## 3. 公共组件规范与清单矩阵

### 3.1 按钮与操作（4.1）

| 组件                      | 实际来源                        | 目录位置                | 支持状态 / 关键属性                                                                                                  | 已知限制 / 说明                                      |
| ------------------------- | ------------------------------- | ----------------------- | -------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| `Button`                  | `@coss/button`                  | `ui/button.tsx`         | `variant` (`default`/`secondary`/`outline`/`destructive`/`ghost`/`link`), `size`, `disabled`, loading 组合 `Spinner` | 已适配三档密度与 coarse 热区                         |
| `IconButton`              | 自研封装 (`Button`+`Tooltip`)   | `ui/button-extras.tsx`  | `label` 必填（无障碍名称），`icon`, `tooltip`, `size`                                                                | 需祖先存在 `TooltipProvider`                         |
| `CopyButton`              | 自研封装 + `useCopyToClipboard` | `ui/button-extras.tsx`  | `value`, `onCopied`, 自动切 `Check` + `aria-live`                                                                    | 仅用户手势触发剪贴板写入                             |
| `ButtonGroup` / `Group`   | `@coss/group`                   | `ui/group.tsx`          | `orientation` (`horizontal`/`vertical`)，`GroupSeparator`                                                            | 适配相邻描边与焦点层级                               |
| `ToggleButton` / `Toggle` | `@coss/toggle`                  | `ui/toggle.tsx`         | `pressed`, `onPressedChange`, `variant`, `size`                                                                      | 兼容受控与非受控                                     |
| `ToggleGroup`             | `@coss/toggle-group`            | `ui/toggle-group.tsx`   | `multiple`, `value`, `onValueChange`                                                                                 | —                                                    |
| `SplitButton`             | `@devl/split-button` (MIT)      | `devl/split-button.tsx` | `actions`, `defaultActionId`, `onAction`, `remember`, `variant`                                                      | 含 `motion/react` 动态宽度过渡与 Reduced Motion 适配 |

### 3.2 输入组件（4.2）

| 组件                        | 实际来源                        | 目录位置                          | 支持状态 / 关键属性                                             | 已知限制 / 说明                            |
| --------------------------- | ------------------------------- | --------------------------------- | --------------------------------------------------------------- | ------------------------------------------ |
| `Input` / `Textarea`        | `@coss/input`, `@coss/textarea` | `ui/input.tsx`, `ui/textarea.tsx` | `size`, `aria-invalid`, `readOnly`, `disabled`                  | 已接入密度字体与行高                       |
| `NumberField`               | `@coss/number-field`            | `ui/number-field.tsx`             | `min`, `max`, `step`, `onValueChange`, `NumberFieldScrubArea`   | 等宽数字 `dt-tabular`                      |
| `InputGroup` / `InputAddon` | `@coss/input-group`             | `ui/input-group.tsx`              | `align` (`inline-start`/`inline-end`/`block-start`/`block-end`) | 支持前后缀图标与操作按钮                   |
| `ClearableInput`            | 自研封装                        | `ui/input-extras.tsx`             | `startIcon`, `endAddon`, `value`/`defaultValue`                 | `disabled`/`readOnly` 时自动隐藏清空按钮   |
| `PasswordInput`             | 自研封装                        | `ui/input-extras.tsx`             | 显示/隐藏密码切换，`aria-pressed`, `autoComplete="off"`         | 不记录、不日志打印密码值                   |
| `SearchInput`               | 自研封装                        | `ui/input-extras.tsx`             | `onSearch`, `debounceMs` (默认 250ms)                           | 中文 IME 组合期间不触发查询；`Escape` 清空 |

### 3.3 选择组件（4.3）

| 组件                                            | 实际来源                          | 目录位置                                      | 支持状态 / 关键属性                                  | 已知限制 / 说明                 |
| ----------------------------------------------- | --------------------------------- | --------------------------------------------- | ---------------------------------------------------- | ------------------------------- |
| `Select`                                        | `@coss/select`                    | `ui/select.tsx`                               | 受控/非受控、分组、禁用项、`portalProps`             | 浮层应用 Acrylic 材质与降级     |
| `Combobox`                                      | `@coss/combobox`                  | `ui/combobox.tsx`                             | 检索过滤、单选/多选芯片、`useComboboxFilter`         | —                               |
| `MultiSelect`                                   | 自研封装（基于 `@coss/combobox`） | `ui/multi-select.tsx`                         | `options`, `value`/`defaultValue`, `portalContainer` | 支持标签移除与关键字过滤        |
| `Checkbox` / `RadioGroup` / `Switch` / `Slider` | `@coss/*`                         | `ui/{checkbox,radio-group,switch,slider}.tsx` | `checked`/`indeterminate`/`disabled`/键盘方向键      | 符合 WCAG 语义与 Reduced Motion |
| `SegmentedControl`                              | `@coss/segmented-control`         | `ui/segmented-control.tsx`                    | `size`, 滑动指示器 `SegmentedControlIndicator`       | 适用局部视图切换与设置分段      |

### 3.4 表单与校验（4.4）

| 组件                                               | 实际来源                      | 目录位置                       | 说明                                                |
| -------------------------------------------------- | ----------------------------- | ------------------------------ | --------------------------------------------------- |
| `Form` / `Fieldset` / `Label`                      | `@coss/{form,fieldset,label}` | `ui/{form,fieldset,label}.tsx` | 原生表单语义、分组标题与错误联结                    |
| `Field` / `FormField` / `ValidationMessage`        | `@coss/field`                 | `ui/field.tsx`                 | 提供 `FieldLabel`、`FieldDescription`、`FieldError` |
| `FieldGroup` / `RequiredIndicator` / `FormActions` | 自研轻量原语                  | `ui/primitives-extras.tsx`     | 必填 `*` 搭配 `.sr-only` 无障碍说明                 |

> 注：`react-hook-form` 与 `zod` 未提前安装，将在出现多字段复杂表单的业务模块中按需评估引入。

### 3.5 导航组件（4.5）

| 组件                        | 实际来源                          | 目录位置                         | 说明                                                        |
| --------------------------- | --------------------------------- | -------------------------------- | ----------------------------------------------------------- |
| `Tabs` / `TabList`          | `@coss/tabs`                      | `ui/tabs.tsx`                    | 支持方向键切换、滑动指示条                                  |
| `Breadcrumb` / `Pagination` | `@coss/{breadcrumb,pagination}`   | `ui/{breadcrumb,pagination}.tsx` | 本地化 `aria-label` 与分页语义                              |
| `OverflowBreadcrumb`        | `@devl/overflow-breadcrumb` (MIT) | `devl/overflow-breadcrumb.tsx`   | 宽度不足时将中间层级自动折叠进菜单，支持双击/点击重命名末项 |
| `NavigationMenu`            | Base UI 封装                      | `ui/navigation-menu.tsx`         | 飞出式二级导航与键盘导航                                    |
| `Stepper`                   | 自研封装                          | `ui/stepper.tsx`                 | `orientation`, `current`, `onStepClick`                     |

### 3.6 菜单组件（4.6）

| 组件                  | 实际来源                  | 目录位置                   | 说明                                                             |
| --------------------- | ------------------------- | -------------------------- | ---------------------------------------------------------------- |
| `Menu` (DropdownMenu) | `@coss/menu`              | `ui/menu.tsx`              | 图标、快捷键 `MenuShortcut`、子菜单 `MenuSub`、Checkbox/Radio 项 |
| `ContextMenu`         | `@coss/context-menu`      | `ui/context-menu.tsx`      | 右键/Menu 键弹出、边缘自动避让                                   |
| `Menubar` / `Toolbar` | Base UI / `@coss/toolbar` | `ui/{menubar,toolbar}.tsx` | 应用内菜单栏（区别于 Windows 原生菜单）                          |

### 3.7 容器与可调分栏（4.7）

| 组件                                                              | 实际来源                          | 目录位置                                                    | 说明                                                             |
| ----------------------------------------------------------------- | --------------------------------- | ----------------------------------------------------------- | ---------------------------------------------------------------- |
| `Panel` / `Section`                                               | 自研桌面容器                      | `ui/panel.tsx`                                              | 扁平 1px 描边桌面工作台容器，避免层层卡片嵌套                    |
| `Card` / `Accordion` / `Collapsible` / `Separator` / `ScrollArea` | `@coss/*`                         | `ui/{card,accordion,collapsible,separator,scroll-area}.tsx` | 覆盖折叠、分隔与自定义滚动区                                     |
| `SplitPane` / `ResizablePanel` / `SplitPaneHandle`                | `react-resizable-panels` v4 (MIT) | `ui/resizable.tsx`                                          | v4 中数字为 px、百分比传 `"30%"`；布局持久化延后至应用主框架阶段 |

### 3.8 浮层组件（4.8）

| 组件                                                                                      | 实际来源                       | 目录位置                                                           | 说明                                                    |
| ----------------------------------------------------------------------------------------- | ------------------------------ | ------------------------------------------------------------------ | ------------------------------------------------------- |
| `Dialog` / `AlertDialog` / `Drawer` / `Popover` / `Tooltip` / `PreviewCard` (`HoverCard`) | `@coss/*`                      | `ui/{dialog,alert-dialog,drawer,popover,tooltip,preview-card}.tsx` | Portal 继承主题/密度，支持焦点恢复与边缘防溢出          |
| `ConfirmDialog` / `DangerDialog`                                                          | 自研封装（基于 `AlertDialog`） | `ui/confirm-dialog.tsx`                                            | 禁止外部点击关闭；`DangerDialog` 初始焦点强制在取消按钮 |

### 3.9 基础数据展示（4.9）

| 组件                                                  | 实际来源                       | 目录位置                       | 说明                                                               |
| ----------------------------------------------------- | ------------------------------ | ------------------------------ | ------------------------------------------------------------------ |
| `Table` / `Badge` / `Avatar`                          | `@coss/{table,badge,avatar}`   | `ui/{table,badge,avatar}.tsx`  | 基础桌面表格与状态徽章（专业虚拟 DataGrid 延后至 `process` 模块）  |
| `StatusPill`                                          | `@devl/status-pill` (MIT)      | `devl/status-pill.tsx`         | 多阶段平滑宽度轮播与完成打勾动画                                   |
| `Tag`                                                 | 自研封装                       | `data-display/Tag.tsx`         | 语义标签，支持前置图标与 ≥24px 可点击移除热区                      |
| `List` / `ListItem` / `KeyValueList` / `PropertyList` | 自研封装                       | `data-display/List.tsx`        | 行高绑定 `--dt-list-item-h` / `--dt-inspector-row-h`，支持键盘选中 |
| `MetricCard`                                          | 自研封装                       | `data-display/MetricCard.tsx`  | `dt-tabular` 指标数值 + 非纯色趋势图标                             |
| `EmptyState` / `NoResults`                            | 自研封装（基于 `@coss/empty`） | `data-display/EmptyState.tsx`  | 本地化空态与无搜索结果恢复操作                                     |
| `TruncatedText` / `CopyableText`                      | 自研封装                       | `data-display/TextHelpers.tsx` | 单行省略自动检测并按需挂载 Tooltip 揭示完整路径                    |

### 3.10 操作反馈与容错（4.10）

| 组件                                                           | 实际来源             | 目录位置                                   | 说明                                                                                                        |
| -------------------------------------------------------------- | -------------------- | ------------------------------------------ | ----------------------------------------------------------------------------------------------------------- |
| `ToastProvider` / `toastManager` / `AnchoredToastProvider`     | `@coss/toast`        | `ui/toast.tsx`                             | 全应用单一 Toast 队列与 Promise 状态流转                                                                    |
| `Alert` / `Spinner` / `Skeleton` / `Progress`                  | `@coss/*`            | `ui/{alert,spinner,skeleton,progress}.tsx` | Reduced Motion 自动停用非必要骨架/渐变动画                                                                  |
| `Banner` / `CircularProgress`                                  | 自研封装             | `feedback/{Banner,CircularProgress}.tsx`   | 区块级提示横幅（含 `offline`）与 SVG 环形进度                                                               |
| `LoadingState` / `ErrorState` / `RetryPanel` / `InlineMessage` | 自研封装             | `feedback/StatusStates.tsx`                | `ErrorState` 与 `RetryPanel` 直接消费 `normalizeAppError` + `formatAppError` 国际化展示错误码与权限解决引导 |
| `AppErrorBoundary`                                             | 自研边界（TASK-002） | `feedback/AppErrorBoundary.tsx`            | 捕获单页渲染异常防白屏                                                                                      |

### 3.11 辅助与桌面原语（4.11）

| 组件                                           | 实际来源                   | 目录位置                     | 说明                                          |
| ---------------------------------------------- | -------------------------- | ---------------------------- | --------------------------------------------- |
| `Kbd` / `ExternalLink`                         | `@coss/kbd` + 自研         | `ui/{kbd,external-link}.tsx` | 快捷键帽与安全的 `noopener noreferrer` 外链   |
| `ShortcutLabel`                                | 自研桌面组件               | `desktop/ShortcutLabel.tsx`  | 自动拆分 `"Ctrl+Shift+P"` 为无障碍 `KbdGroup` |
| `VisuallyHidden` / `FocusRing` / `ColorSwatch` | 自研原语                   | `ui/primitives-extras.tsx`   | 屏幕阅读器隐藏文本、统一焦点环与色块展示      |
| `ColourField`                                  | `@devl/colour-field` (MIT) | `devl/colour-field.tsx`      | OKLCH/Hex 颜色编辑与 sRGB 色域提示            |

## 4. 后续业务模块按需规划清单（当前未提前引入）

以下组件已列入规划，仅在对应业务模块任务启动时按需引入与适配：

- **专业数据表格与虚拟列表**：`@tanstack/react-table`、`@tanstack/react-virtual`（`process` 端口及进程管理、`clipboard` 剪贴板历史）
- **实时监控图表**：`echarts`（`monitor` 系统及网络监控）
- **代码与配置编辑器**：`monaco-editor`（`api` API 调试、`frp` 配置编辑）
- **文件/日期/时间选择器**：业务确需日期过滤或复杂上传交互时再基于 `@coss` / Base UI 补充，不提前安装。
- **动态图标与 GLSL Shader 运行时**：`Jiggicons` 完整运行时与 WebGL Shader 渲染器（专项任务接入）。
