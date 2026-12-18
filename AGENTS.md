# Desktop Tools 项目开发规则（AGY 持久约束）

> 本文件由 Antigravity（AGY）自动持续加载，是本项目长期生效的最高优先级工程开发规则。
> 完整细分架构与规范文档位于 [`docs/`](./docs/)，本文件提炼核心硬约束并索引详细文档，避免多处重复维护冲突规则。

## 1. 产品定位与推进铁律

- **定位**：专业化、现代化、本地优先（Local-first）的 Windows 10/11 x64 原生桌面工具箱，服务开发者、运维工程师与桌面效率用户（详见 [`docs/product/overview.md`](./docs/product/overview.md)）。
- **边界**：非 AI 聚合平台；MVP 阶段不集成 AI、不强制登录、不依赖云端服务。
- **单模块渐进交付**：严格执行**单模块设计 → 单模块实现 → 单模块测试 → 单模块交付**。
- **禁止提前实现未来任务**：严禁跨任务提前开发未授权的业务模块、正式主框架、GLSL Shader 渲染器、Component Lab、实时监控图表/专业 DataGrid 或无实际用途的空壳抽象。
- **禁止模拟数据冒充真实功能**：原生系统状态以 Rust 后端为唯一可信来源，严禁伪造系统监控数据、假进程列表或假执行成功状态。
- **存量保护**：在现有工程上渐进演进，严禁重复初始化或擅自删除已有有效代码。

## 2. 固定技术栈与依赖约束

- **桌面端**：Tauri 2、Rust、Windows API、WebView2（默认普通用户权限运行）。
- **前端**：React、TypeScript（Strict Mode）、Vite、pnpm、Tailwind CSS 4、React Router、Zustand。
- **UI 与动效**：Devl、coss ui、Base UI (`@base-ui/react`)、Lucide React、Jiggicons（商用前核验授权）、Motion (`motion/react`)、GLSL Shader（按任务阶段引入）。
- **国际化**：i18next、react-i18next、`Intl` API。
- **按需专业组件与存储**：TanStack Table/Virtual、ECharts、Monaco Editor、React Resizable Panels、Konva、dnd kit、xterm.js、Three.js、SQLite、Tauri Store、Windows 凭据存储仅在对应任务按需引入，严禁提前安装。
- **版本锁定**：仅使用经兼容性验证的稳定版本，通过 `pnpm-lock.yaml` 与 `src-tauri/Cargo.lock` 固定；禁止擅自更换框架或组件库（完整清单见 [`docs/architecture/overview.md`](./docs/architecture/overview.md)）。

## 3. 模块化单体架构与依赖方向

遵循 **Modular Monolith + Feature-based Architecture + Separation of Concerns + SOLID + DRY + KISS + YAGNI**（详见 [`docs/architecture/frontend.md`](./docs/architecture/frontend.md)、[`docs/architecture/backend.md`](./docs/architecture/backend.md)、[`docs/architecture/module-boundaries.md`](./docs/architecture/module-boundaries.md)）。

- **强制单向依赖**：`App / Layouts` → `Feature Modules` → `Shared Components / Stores / Design System / i18n` → `IPC / Platform / Storage`。
- **ESLint 静态守护已生效**：
  - `src/shared/**`、`src/components/**`、`src/design-system/**`、`src/i18n/**` 禁止反向依赖 `modules/`、`app/`、`layouts/`、`stores/`。
  - `src/stores/**` 仅存放应用级全局状态（设置、主题、语言、密度等），禁止依赖 `modules/` 或 `app/`；模块状态放入 `modules/<name>/stores/`，局部 UI 状态使用 React 本地状态。
  - 禁止模块间循环依赖或直接读写其他模块内部 Store；跨模块仅通过公开 `index.ts`、类型化事件或路由协作。
- **后端分层边界**：`src-tauri/src/` 划分为 `core/`、`platform/windows/`、`storage/`、`modules/`（按需建立）；Windows 原生 API 封装在 `platform/windows/`，禁止散布业务模块；不为形式完整创建无逻辑的空 `Repository`/`Trait`/`Service`。

## 4. 组件使用与分层规范

详见 [`docs/standards/components.md`](./docs/standards/components.md)、[`docs/standards/ui-components.md`](./docs/standards/ui-components.md)、[`docs/standards/icons.md`](./docs/standards/icons.md) 与 [`docs/standards/devl-catalog.md`](./docs/standards/devl-catalog.md)：

- **优先复用公共组件与官方资源（强制）**：后续业务模块开发前必须先检查 `src/components/{ui,devl,data-display,feedback,desktop,settings}/` 及 `docs/standards/devl-catalog.md`，严禁重复造轮子；未跨模块真实复用的业务组件留在 `modules/*/components/`。
- **`components/ui/`**：通过 `components.json` 已注册的 `@coss` 官方 registry 安装真实 coss ui 源码（`pnpm dlx shadcn@latest add @coss/<name>`）；全应用仅在 `AppProviders` 挂载单一 `ToastProvider`，业务模块经 `toastManager` 触发。
- **`components/devl/`**：通过 `@devl` 官方 registry 安装真实 Devl 源码（`pnpm dlx shadcn@latest add @devl/<slug>`）；**严禁凭空仿造或用自制组件冒充 Devl/coss ui**，必须保留来源声明与 MIT 归属。
- **`components/desktop/`、`charts/`、`editors/`、`data-display/`、`icons/`、`effects/`、`feedback/`**：按需分层建设；检索输入复用 `SearchInput`（CJK IME 防抖守卫），危险确认必须使用 `DangerDialog`（禁用外部点击误关闭、初始焦点锁定取消按钮），面板容器优先使用扁平 `Panel`/`Section` 避免层层卡片嵌套；数据表格优先复用 `src/components/data-display/` 的 `DataGrid`（`@tanstack/react-table` v8 + `@tanstack/react-virtual`）、`TableToolbar`、`ColumnManager`、`SavedViewSelector`、`FilterBar` 与 `PropertyGrid`。
- **统一图标与 Motion 动效体系（已生效，强制接入）**：静态图标以按需命名导入的 `lucide-react` 与 `<Icon />` 为主（**严禁全量 `import *` 破坏 Tree Shaking**）；动态交互图标统一使用 `<AnimatedIcon />`（6 类触发器）；状态反馈统一使用 `<StatusIcon />`（17 种语义状态）；模块入口可使用 `<GlassIcon />` 或免费版 `<JiggiconAdapter />`（`sound={false}`，含 `useId()` `<defs>` 隔离及 `<20px`/高对比降级），严禁未授权引入 Jiggicons 付费图标或高频表格滥用玻璃图标。全局动效统一接入 `@/design-system/motion`（`useMotionPreference` / `useReducedMotion` / `useWindowVisibility` / `useAnimationEnabled`）与 `useEffectsStore` / `EffectsProvider`（4 档 `MotionMode` 与 OS 无障碍减动效严格优先，`MotionSettingsSection` 复用设置面板），页面切换与数值过渡复用 `src/components/motion/`（`PageTransition`、`AnimatedNumber` 严禁用于 PID/端口/HTTP 状态码等离散标识，严禁对 `SplitPane` 拖拽或大数据虚拟表格全行施加布局动画），后续 GLSL Shader 须经 `registerMotionAdapter` 响应 `shaderAnimationsEnabled`。
- 所有组件按语义覆盖完整交互/异步/网络状态，并满足键盘导航、Focus Ring、ARIA 语义、高对比度与 Reduced Motion，禁止仅靠颜色传递状态。

## 5. 国际化（i18n）强制约束

详见 [`docs/standards/internationalization.md`](./docs/standards/internationalization.md) 与术语表 [`docs/standards/glossary.md`](./docs/standards/glossary.md)：

- **统一全局国际化系统（已生效，强制接入）**：
  - 首批支持 `system`（跟随系统）、`zh-CN`、`zh-TW`、`en-US`，回退语言 `en-US`；权威持久化位于 Rust `storage/settings`，跨窗口通过带单调 `revision` 的 `app:language-changed` 同步。
  - 所有页面与独立窗口必须接入全局 `useLocaleStore` / `I18nProvider`，严格区隔 `LanguageMode`、`SystemLocale`、`ResolvedLocale` 与 `FormattingLocale`，系统语言变化绝不覆盖用户手动配置。
  - 语言切换 UI 优先复用 `src/components/settings/` 的 `LanguageSelector` / `LanguageToggle` / `LocaleSettingsSection`，后续第三方专业组件通过 `registerLocaleAdapter` 接入。
- **翻译与格式化铁律**：
  - **禁止在任何业务或 UI 组件中硬编码面向用户的文案**，禁止使用中文句子作为翻译键或字符串拼接完整句子；后续所有业务模块必须在同一次交付内补齐三语翻译，禁止延后集中补译。
  - 繁体中文遵循 [`docs/standards/glossary.md`](./docs/standards/glossary.md) 自然地区用词；协议、代码、原始日志与路径保留原文。
  - 日期时间、数字、货币、相对时间、SI/IEC 文件大小（严格区分 `KB`/`KiB`）及字节/比特网络速率（严格区分 `MB/s` 与 `Mbps`）统一经 `src/i18n/formatters/` 处理，严禁改动原始数值精度。
  - 交付前必须通过 `pnpm i18n:check`（已集成至 `pnpm check`）与 `tests/i18n.test.ts` 全量校验。

## 6. 主题、密度与 Design Token 约束

详见 [`docs/design-system/overview.md`](./docs/design-system/overview.md)、[`docs/design-system/tokens.md`](./docs/design-system/tokens.md)、[`docs/design-system/materials.md`](./docs/design-system/materials.md)、[`docs/design-system/theme-system.md`](./docs/design-system/theme-system.md) 与 [`docs/design-system/density-system.md`](./docs/design-system/density-system.md)：

- **统一 Design System（Precision Desktop Craft）**：全部样式变量统一维护在 `src/design-system/` 并经 `src/styles/globals.css` 桥接至 Tailwind CSS 4、`coss ui` 与 `Devl`；主色为 Cobalt Steel（`--dt-brand-primary`），辅助色为 Signal Teal（`--dt-brand-accent`），表面采用四层 Slate-Zinc 阶梯与 Fluent 1px 描边层级。
- **严禁硬编码与绕过 Token**：禁止在业务页面硬编码主题色、随机大圆角、无规范 `z-index` 或重复定义全局变量。
- **统一全局主题系统（已生效，强制接入）**：
  - 所有页面、业务模块与新建独立窗口必须接入全局 `useThemeStore` / `ThemeProvider`（权威持久化在 Rust `storage/settings`，跨窗口通过带单调 `revision` 的 `app:theme-changed` 同步，前端严禁私自维护独立主题状态或绕过统一 IPC）。
  - 必须严格区隔 `ThemeMode`、`SystemTheme` 与 `ResolvedTheme`，系统主题变更不得覆盖用户手动选择的模式。
  - 主题切换入口优先复用 `src/components/settings/` 提供的 `ThemeToggle` / `ThemeSelector` / `ThemePreview`，禁止重复造轮子或引入 `next-themes`；过渡动画遵循 Windows WebView2 高 DPI 百分比坐标方案并在 Reduced Motion、`forced-colors` 或不支持 View Transitions API 时自动降级为即时切换。
  - 后续第三方专业组件（Monaco、ECharts、Jiggicons、TanStack Table、GLSL Shader、Konva、xterm.js）必须通过 `registerThemeAdapter` 与 `resolveReservedAdapterThemes` 响应全局主题，不得独立维护主题配置。
- **统一全局界面密度系统（已生效，强制接入）**：
  - 全面支持 `compact` / `standard`（默认）/ `comfortable` 三档密度；权威持久化复用 Rust `storage/settings`，跨窗口经带单调 `revision` 的 `app:density-changed` 同步，严禁新建重复尺寸或持久化体系，严禁通过 `transform`、WebView Zoom 或修改根字号实现密度。
  - 所有公共组件与后续业务模块必须默认消费 `--dt-control-h-*`、`--dt-control-px-*`、`--dt-space-*`、`--dt-table-*`、`--dt-nav-*`、`--dt-font-size-*` 等 CSS Variables（不逐组件订阅 `useDensityStore` 避免重挂载）；显式 `size` 属性在密度步阶上优先覆盖默认规格，同时须保障 Compact 下的 WCAG 2.2 AA ≥24px 点击热区。
  - 密度切换入口优先复用 `src/components/settings/` 的 `DensitySelector` / `DensityToggle` / `DensityPreview` / `DensitySettingsSection`；依赖物理像素坐标的特殊窗口（如截图覆盖层）使用 `getScopedDensityAttributes` 局部锁定密度；虚拟列表（TanStack Virtual）、ECharts、Monaco Editor（绝不强覆用户自定义编辑器字号）与日志查看器统一经 `registerDensityAdapter` 接入。
- **材质边界与统一玻璃渲染体系（已生效，强制接入）**：数据表格、日志与代码区必须保持 `Solid` 不透明；玻璃材质仅限浮层/悬浮工具条，严格区分 SVG 玻璃图标、CSS `backdrop-filter`（`.dt-material-frosted`/`.dt-material-acrylic`）、WebGL 纹理折射（`ShaderSurface` 仅采样可控纹理背景，严禁持续截屏 DOM/桌面伪造玻璃）与 TASK-011+ 原生 Windows DWM 材质（`Mica` / `MicaAlt` / `Acrylic`，由 `core::window` 与 `platform::windows::material` 控制并遵循 High Contrast 降级）。公共浮层与面板优先复用 `src/components/effects/`（`GlassSurface`、`GlassPanel`、`GlassToolbar`、`GlassButton`、`GlassIconButton`、`GlassPopover`、`GlassOverlay`），共享单 WebGL Context 引擎 `sharedWebGLGlassEngine`（严禁各组件自建 WebGL Context）与 `useMaterialPreference`/`MaterialContextProvider`，设置面板复用 `MaterialSettingsSection`（持久化于 Rust `EffectsPreferences`）。强制遵守 `GLSL → CSS Glass → Solid` 自动降级及 High Contrast / `forced-colors` / `prefers-reduced-transparency` / Reduced Motion 保护；数据类数值启用 `tabular-nums`，所有组件须兼容 Light/Dark/System、三档密度、Windows 高 DPI 与多语言文案伸缩。
- **统一应用主框架与窗口管理（已生效，强制接入）**：详见 [`docs/architecture/app-shell.md`](./docs/architecture/app-shell.md)。所有后续业务模块作为子路由接入 `AppShell`（禁止自建外层壳或侧边栏），独立辅助浮窗复用 `UtilityWindowLayout` 与 `useWindowStore.openWindow`（内部路由白名单校验 + 多屏安全坐标裁剪），布局持久化与检查器/底部面板接入 `useLayoutStore`，跨模块跳转统一经 `navigateToModule` / URL 查询参数传递，后台运行任务注册到 `src/app/lifecycle` 脱离页面切换生命周期。
- **统一全局设置中心（已生效，强制接入）**：详见 [`docs/architecture/settings.md`](./docs/architecture/settings.md)。禁止任何业务模块独立建立设置持久化、导入导出或设置管理页面；业务模块配置通过 `src/modules/settings` 导出的 `registerModuleSettings` 注册描述并在 `useSettingsStore.updateModuleConfig`（Rust `AppSettings.module_settings`）持久化，严禁将密码、Token、API Key 等敏感凭据存入普通设置。未完成功能（后续模块专属配置项）必须明确标注 `reservedForTask`，严禁提供虚假可用开关。
- **统一桌面公共交互系统（已生效，强制接入）**：详见 [`docs/architecture/desktop-integration.md`](./docs/architecture/desktop-integration.md)。所有全局/应用内/上下文快捷键、命令面板入口、系统托盘动作、通知分发与后台任务/服务状态必须统一接入 `commandRegistry`、`useShortcutStore`、`HotkeyRecorder`、`useNotificationStore`、`useTaskStore` 与 `useLifecycleStore`（禁止各业务模块私自绑定全局热键、创建重复 Toast 容器或绕过任务/通知状态机）。未实现的业务模块快捷键与命令必须标记 `implemented: false` 并保持禁用。
- **内置 Component Lab 组件实验室（已生效，开发约束）**：详见 [`docs/architecture/component-lab.md`](./docs/architecture/component-lab.md)。`/devtools`、`/design-system` 与 `/ipc` 统一由惰性分包的 Component Lab 承载（受 `DevOnlyRoute` 与 Rust `developer_mode_enabled` 门控）。后续任务（TASK-015+）若在 `src/components/` 新增可复用公共组件，必须同步注册至 Component Lab 的 `componentRegistry`（含真实 Props Controls、Stories、状态矩阵说明与无障碍/使用文档），并确保实验室预览沙盒绝不修改正式应用设置或擅自启用开机自启。
- **端口及进程管理（已交付，TASK-015）**：详见 [`docs/architecture/process-module.md`](./docs/architecture/process-module.md)。后端进程、TCP/UDP 端点与 Windows 服务采集严格封装在 `src-tauri/src/platform/windows/{process,network,services,icons}.rs` 与 `src-tauri/src/modules/process/`；CPU 计算严格以 `(pid, creation_time_100ns)` 键控防 PID 复用，不可读/尚未稳定字段以 `FieldAvailability` 显式标记；所有进程关闭/终止/进程树清理/端口释放/服务停止操作必须通过 `(pid, creationTime100ns)` 二次校验与关键系统进程保护拦截，并在前端经 `DangerActionDialog` 二次确认。
- **系统及网络监控（已交付，TASK-016）**：详见 [`docs/architecture/monitor-module.md`](./docs/architecture/monitor-module.md)。后端采集器封装于 `src-tauri/src/platform/windows/monitor_*.rs`，时间序列/按日流量与告警持久化于 `src-tauri/src/storage/database/mod.rs`（bundled SQLite WAL），复用 `ProcessModuleState` 提供排行而不重复采集；前端可视化统一复用按需树摇的 `src/components/charts/`（ECharts Canvas + 主题/密度/Reduced Motion 适配），支持 `/monitor` 工作区与 `/floating-monitor` 单实例悬浮窗（鼠标穿透必须保留托盘与快捷命令恢复通道）。
- **FRP 管理（已交付，TASK-017）**：详见 [`docs/architecture/frp-module.md`](./docs/architecture/frp-module.md)。后端基于真实 `frpc.exe`（GitHub Release SHA256 校验下载 / 本地导入）与受限回环 Admin API 实现多实例管理，Windows 凭据与服务安全边界封装于 `src-tauri/src/platform/windows/{frp_credentials,frp_service}.rs`（凭据管理器 + DPAPI + 按需 UAC `LocalService` 服务托管），元数据与轮转历史持久化于 `src-tauri/src/storage/frp_db.rs`，核心逻辑在 `src-tauri/src/modules/frp/`；前端公共编辑与虚拟日志流沉淀在 `src/components/{editors,logs}/`（Monaco Vite `?worker` 本地打包 + `@tanstack/react-virtual` 脱敏流，已注册 Component Lab），业务工作区接入 `/frp`、`/frp-logs`、设置、命令、托盘与跨模块联动。
- **剪贴板管理（已交付，TASK-019）**：详见 [`docs/architecture/clipboard-module.md`](./docs/architecture/clipboard-module.md)。后端基于事件驱动 Win32 `HWND_MESSAGE` + `AddClipboardFormatListener` 监听（严禁高 CPU 轮询或键盘记录）、`CF_UNICODETEXT` / `CF_HDROP` / `HTML Format` / `Rich Text Format` / `PNG` / `CF_DIB` 多格式适配、Windows 隐私剪贴板标记遵循与自写标记防循环，核心实现位于 `src-tauri/src/platform/windows/clipboard/` 与 `src-tauri/src/modules/clipboard/`（SQLite WAL + FTS5/CJK `LIKE`、敏感检测与 Credential Manager + AES-GCM 加密、`SessionOnly` 隔离、格式转换注册表、安全变量 Snippets 与 `.dtclip` 备份）；IPC 严格校验仅 `"main"` / `"clipboard"` 窗口可访问，首次启用历史监听强制要求用户知情同意；前端接入 `/clipboard` 主工作区、`/quick-paste` 独立快速粘贴浮窗、设置中心、命令面板、系统托盘与全局快捷键（`global.clipboard`）。

## 7. IPC 通信、统一错误模型与原生安全边界

详见 [`docs/architecture/ipc.md`](./docs/architecture/ipc.md) 与 [`docs/standards/security.md`](./docs/standards/security.md)：

- **统一 IPC 封装**：禁止在 `src/shared/ipc/**` 以外直接调用 `@tauri-apps/api/core` 的 `invoke`；统一经 `invokeIpc` 封装超时与 `AbortSignal` 取消。
- **统一错误模型**：前后端严格对齐 `AppError`（`code`、`messageKey`、`params?`、`retryable?`、`requestId?`）及 11 个标准错误码；Rust 禁止泄露内部堆栈，前端按错误码国际化展示，`CANCELLED` 不可按系统异常提示，`PERMISSION_DENIED` 须附带解决提示；使用 `AppErrorBoundary` 防止单页渲染异常导致白屏。
- **原生安全红线**：
  - Tauri `capabilities/` 严格最小授权，禁止开放任意 Shell 执行权限，默认不以管理员权限运行。
  - Rust 独立校验全部 IPC 参数与文件路径边界；系统危险操作必须有明确二次确认。
  - 敏感凭据仅存 Windows 系统凭据存储；日志统一使用 `core::logging` 分级并脱敏，严禁输出 Token、密码、密钥或认证头。

## 8. 命名、性能、测试与 Git 基线

- **命名**：遵循 [`docs/standards/coding.md`](./docs/standards/coding.md)（TS 组件 `PascalCase`、Hook `use*`、目录 `kebab-case`；Rust `snake_case` / `PascalCase`；禁止万能 `Manager`/`Helper`/`Common`）。
- **性能**：大表虚拟滚动、实时数据批量更新、图表限容、重型组件懒加载、长任务可取消、隐藏窗口暂停非必要渲染与动画、资源/监听器/定时器完整释放。
- **测试真实性**（[`docs/standards/testing.md`](./docs/standards/testing.md)）：禁止伪造测试结果、篡改断言或删除失败测试；浏览器测试不可替代 Windows 原生实机测试。
- **Git 规范**（[`docs/standards/git.md`](./docs/standards/git.md)）：遵循 Conventional Commits，未经明确授权禁止 `git push` 或破坏性 Git 操作。
- **交付必检**：每次交付前必须全部通过 `pnpm check`（含 `typecheck`、`lint`、`format:check`、`i18n:check`、`test`、`rust:fmt:check`、`rust:clippy`）、`cargo test --manifest-path src-tauri/Cargo.toml` 与 `pnpm build`。
