# TASK-019 剪贴板管理模块架构设计（Clipboard Manager）

## 1. 架构概览与模块边界

本模块遵循项目的 Modular Monolith 与单向依赖原则，真实系统交互严格下沉到 Rust 平台层与模块层：

- **Windows 原生平台层** (`src-tauri/src/platform/windows/clipboard/`):
  - `types.rs`: 原生快照、隐私标记、前景目标窗口与粘贴投递结果数据模型。
  - `formats.rs`: `CF_HTML`（`HTML Format`）字节偏移头解析与构造、`Rich Text Format` 安全纯文本提取、`CF_DIB` / `CF_DIBV5` 与 `PNG` 双向无损编解码（含 32bpp 零 Alpha 截屏修正）。
  - `win32_io.rs`: RAII `ClipboardLock`（`OpenClipboard` 有限指数退避重试 + `CloseClipboard` 自动释放）、`EnumClipboardFormats` / `GetClipboardData` / `SetClipboardData`、自定义内部操作标记 `"DesktopTools.InternalClipboardOp"`、Windows 隐私剪贴板格式读取、来源窗口 PID/进程名解析（不采集完整窗口标题）、目标前景窗口捕获、焦点恢复与 `SendInput` `Ctrl+V` 投递。
  - `listener.rs`: 基于独立消息线程与 `HWND_MESSAGE` 消息窗口的事件驱动监听（`AddClipboardFormatListener`、`WM_CLIPBOARDUPDATE`、`WM_POWERBROADCAST` 休眠恢复、`WTSRegisterSessionNotification` 会话锁屏/解锁、`RemoveClipboardFormatListener` 干净退出），零高 CPU 轮询。
- **Rust 业务模块层** (`src-tauri/src/modules/clipboard/`):
  - `models.rs`: 前后端共享 DTO、监听状态机（`Disabled` / `Monitoring` / `Paused` / `Reading` / `Excluded` / `Error`）、29 种内容分类、9 种敏感类型、去重/敏感处置/快速粘贴位置枚举。
  - `classifier.rs`: 纯本地确定性内容识别（JSON / XML / YAML / TOML / SQL / HTML / CSS / JS / TS / Python / Java / Shell / Markdown / URL / Email / Phone / FilePath / IPv4 / IPv6 / Color / UUID / Base64 / Timestamp / Number / LongText / Text）。
  - `privacy.rs`: 本地敏感内容检测（密码、API Key、JWT/Bearer、私钥、银行卡 Luhn 校验、身份证校验、OTP 提示、数据库连接串、含凭据 URL）、脱敏预览、基于 Windows 凭据管理器（`DesktopTools/clipboard/vault-master-key`）+ AES-256-GCM 的敏感条目录密存储，以及排除应用（exe/路径）匹配。
  - `transform.rs`: 统一 `ClipboardTransformRegistry`（大小写与命名风格、空白与行清理、Base64/URL/HTML/Unicode 编解码、JSON/YAML/TOML/XML/时间戳/UUID/SHA-256/SHA-512、行排序/去重/前后缀/查找替换），带 2 MiB 安全长度上限。
  - `storage.rs`: 本地 `<appDataDir>/clipboard/clipboard.db`（SQLite WAL + FTS5 全文检索 + 中文 `LIKE` 子串兜底）、磁盘图片与缩略图去重存储（SHA-256 `images/` + `thumbs/`）、`SessionOnly` 纯内存隔离缓存（永不落盘且敏感项不进 FTS5）、容量与保留期自动清理（保留收藏/置顶/分组）、多格式导出（JSON/TXT/CSV 公式防注入/ZIP/`.dtclip` Argon2+AES-256-GCM 加密备份）与校验导入。
  - `service.rs` & `commands.rs`: `ClipboardModuleState` 编排、防自写循环抑制、托盘摘要、`clipboard:changed` / `clipboard:status` 事件广播，以及仅允许 `"main"` 与 `"clipboard"` 窗口标签调用的 IPC 权限校验。

## 2. 隐私同意、安全边界与真实能力限制

- **首次启用知情同意**：`consentAccepted` 与 `historyEnabled` 默认均为 `false`，在用户明确点击知情同意按钮前，不会自动后台记录剪贴板内容。
- **Windows 隐私标记遵循**：检测到 `ExcludeClipboardContentFromMonitorProcessing` 或 `CanIncludeInClipboardHistory = 0` 时直接跳过并进入 `Excluded` 状态。
- **HTML / RTF 安全预览**：HTML 片段采用静态正则剔除脚本/内联事件/外链与 `<iframe sandbox="">` 空权限沙盒渲染；RTF 仅提取纯文本预览，不在 WebView 中执行脚本或远程请求，同时保留原始格式用于再次粘贴。
- **Quick Paste 目标粘贴限制**：若目标窗口已关闭、拒绝 `SetForegroundWindow`，或目标窗口为高权限/管理员进程（受 Windows UIPI 隔离限制，普通用户权限无法向其 `SendInput`），系统如实返回 `TargetUnavailableCopiedOnly` 或 `PermissionOrUipiBlockedCopiedOnly`，保留剪贴板内容并提示用户手动按 `Ctrl+V`，绝不尝试绕过 UAC/UIPI。
- **安全变量模板**：Snippets 仅支持内置安全变量（`{{date}}`、`{{time}}`、`{{datetime}}`、`{{uuid}}`、`{{clipboard}}`）与前端弹窗用户输入变量，禁止执行任意脚本或 Shell 命令。

## 3. 前端组织与公共能力接入

- `src/shared/ipc/clipboard.ts`: 全部 Clipboard IPC 类型与 `invokeIpc` 封装。
- `src/modules/clipboard/`:
  - `stores/useClipboardStore.ts`
  - `services/clipboardService.ts`
  - `settings/registerClipboardSettings.ts`（接入全局设置中心 `modules` 分类）
  - `commands/registerClipboardCommands.ts`（注册 `clipboard.open`、`clipboard.openOverlay`、`clipboard.togglePrivacy` 等命令）
  - `components/`: `ConsentOnboardingCard`、`ClipboardSidebar`、`ClipboardToolbar`、`ClipboardHistoryList`（`@tanstack/react-virtual`）、`ClipboardInspector`（复用 `CodeEditor`、`ConfigDiffViewer`、`KeyValueList`）、`ClipboardSnippetsView`、`ClipboardStatsView`（复用 `RealtimeChart`、`MetricCard`）、`ClipboardBackupDialogs`。
  - `pages/ClipboardPage.tsx`（`/clipboard`）与 `pages/QuickPasteWindowPage.tsx`（`/quick-paste` 独立浮窗，复用 `GlassSurface` 与 CJK IME 安全键盘导航）。
- `src/i18n/locales/{zh-CN,zh-TW,en-US}/clipboard.json`: 完整三语词条。

## 4. 验证边界记录

- **已执行验证**：Rust 单元测试（含 DIB<->PNG、`CF_HTML`、RTF 提取、内容分类、敏感识别与 AES-GCM 加解密、SQLite + FTS5 + 中文 `LIKE` 检索、格式转换、Snippet 变量替换与哈希区分）、`cargo clippy --all-targets -- -D warnings`、前端 `pnpm check`（typecheck / lint / format / i18n / vitest）、`pnpm build` 与浏览器预览页面级交互测试。
- **实机真机测试说明**：真实跨进程 `HWND_MESSAGE` 全局监听、UWP/管理员窗口 UIPI 拒绝反馈、`SendInput Ctrl+V` 向外部第三方应用粘贴与多显示器工作区坐标定位需在 Windows 桌面真实运行时环境中人工复核，浏览器预览环境不伪造系统剪贴板监听行为。
