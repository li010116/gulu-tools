# FRP 管理模块架构与工程规范（TASK-017）

> 对应实现目录：`src-tauri/src/modules/frp/`、`src-tauri/src/platform/windows/{frp_credentials,frp_service}.rs`、`src-tauri/src/storage/frp_db.rs`、`src/modules/frp/`、`src/components/{editors,logs}/`。

## 1. 模块定位与核心能力边界

- **本地优先的真实 FRPC 桌面工作台**：通过 Tokio 异步管理真实 `frpc.exe` 子进程与 Windows Service Control Manager (SCM) 服务，**严禁自行模拟 FRP 协议或伪造代理连接状态、服务端流量数据**。
- **独立分层**：
  - `compatibility/`：版本能力注册表（`VersionCapabilityRegistry`），区分 `< 0.52.0` 旧版 INI 与 `>= 0.52.0` TOML/YAML/JSON、`>= 0.60.0` FeatureGates、`>= 0.72.0` 动态 `[store]` API 与热证书重载。
  - `versions/` & `downloads/`：官方 GitHub Release 查询、可选公益加速前缀（`gh-proxy.com` / `ghfast.top`）或自定义 HTTPS 镜像、HTTP/HTTPS/SOCKS5 代理配置、按版本号免列表直接下载、SHA256 校验（Asset Digest 或随加速前缀同步拉取的 `frp_sha256_checksums.txt`）、防 Zip Slip 与防压缩炸弹解压、支持默认 `AppData/DesktopTools/frp/binaries/` 或经系统保护路径校验的自定义目录及一键安全迁移（复制 → SHA256 校验 → 入库 → 清理旧文件）、本地 `frpc.exe` 导入及损坏/杀软隔离排查提示（绝不自动关闭 Defender 或添加排除项）。
  - `configuration/`：`toml_edit` 保注释与未知字段解析/渲染、YAML/JSON/旧版 INI 迁移预览、五层校验（语法、Schema、真实 `frpc verify -c`、本地环境/TLS/端口冲突、按需连通性探测）、导入及三种导出模式（安全占位符 / 原生配置 / 跨设备 Argon2id + AES-256-GCM 加密包 `.dtfrp`）。
  - `supervisor/`、`admin_api/`、`server_api/`：每 Profile 异步互斥锁与状态机（严格区隔 `ProcessRunState`、`ConnectionState` 与 `ProxyRunState`）、每实例独立回环 `127.0.0.1:<adminPort>` 与内存级随机认证密码、多模式敏感信息日志脱敏与按大小轮转文件落盘、智能退避重连（认证失败/手动停止绝不死循环重启）、可选 FRPS Dashboard HTTP API 接入与外部 `frpc.exe` 只读识别。
  - `diagnostics/` & `templates/`：三阶段连接诊断（本地环境、服务端 DNS/TCP/RTT、本地服务端口探测）、基于真实日志特征的本地可解释错误规则库、按场景与暴露风险分级的模板库（数据库/RDP/NAS 默认优先推荐 STCP 私有模式）。

## 2. 凭据管理与加密导出边界

- **交互式桌面用户凭据**：通过 `CredWriteW` / `CredReadW` / `CredDeleteW` 写入 Windows 凭据管理器（前缀 `DesktopTools/frp/`），配置库（`frp.db`）与配置历史/安全导出仅保存凭据引用 ID，严禁明文入库、入日志或通过事件广播。
- **运行时配置与目录 ACL**：启动或热重载必需的运行时配置生成于受限 `runtime/<profileId>/` 目录并通过 SDDL (`D:P(A;OICI;FA;;;SY)(A;OICI;FA;;;BA)(A;OICI;FA;;;OW)`) 收紧 NTFS 访问权限；退出或停止实例时清理临时运行配置。
- **跨设备便携加密导出（`.dtfrp`）**：明确区分本机 DPAPI 与跨设备导出，采用 **Argon2id（64 MiB、3 iterations）+ AES-256-GCM + OS CSPRNG 16B Salt / 12B Nonce** 认证加密封装。

## 3. Windows 服务托管安全模型

- **最小化内置服务宿主**：由 `main.rs` 提前拦截 `--frp-service --service-id=<id>` 进入 `windows_service` SCM 分发循环，避免依赖不可控的第三方服务包装器或任意命令行拼接。
- **按需 UAC 提权与最小服务账户**：常规 GUI 不以管理员运行；安装/启停/卸载通过 `ShellExecuteExW("runas")` 调用受限参数 `--frp-service-ctl`（取消 UAC 清晰返回 `CANCELLED`）。服务默认运行在低权限 `NT AUTHORITY\LocalService` 账户，程序与配置复制至 `%ProgramData%\DesktopTools\frp-services\<service_id>\`，并对二进制及配置应用 NTFS ACL 禁止低权限用户篡改；明确提示交互用户的 Windows 凭据管理器不与 `LocalService` 共享。

## 4. 公共编辑器、日志组件与跨模块整合

- **公共编辑器、日志组件与主从工作台布局**：
  - **Monaco Editor (`src/components/editors/`)**：采用 Vite `?worker` 本地打包（CSP 放行 `worker-src 'self' blob:`，不依赖 CDN），接入 `registerThemeAdapter`、`registerDensityAdapter`（不强覆用户独立编辑器字号）与 `registerLocaleAdapter`，提供 TOML/YAML/JSON/INI 本地高亮（不伪造未验证的远程 Schema 补全）；源码保存经 `frp_apply_profile_source` 双向反解析同步至 `proxies` / `visitors` / 服务端字段并保留注释与 `<SECRET_REF:...>` 凭据引用。
  - **主从聚焦工作台（`FrpPage`）**：采用左侧实例与基础设施导航栏（`FrpSidebar`，`SplitPane` 可拖拽）+ 右侧上下文工作区（`InstanceWorkspaceView` 聚合隧道规则/源码与历史/实例设置 + 脏状态热重载横幅；`AllTunnelsOverviewView` 跨实例总览；`ServersAndMonitorView` 合并服务端配置与 FRPS Dashboard 实时监控；`VersionsView` 一键安装与镜像测速）+ 底部可折叠实时控制台抽屉（`FrpConsoleDrawer`，`Ctrl+J` 开关，涵盖实时日志、连接诊断、外部进程与审计）；密钥输入采用 `SecretField` 密码优先模式（自动加密入库并支持复用）；向导精简为 3 步快速创建并支持拖拽/粘贴已有配置文件导入；旧版 URL 查询参数 `?tab=...` 全部向后兼容。
  - **Virtualized LogStream (`src/components/logs/`)**：基于 `@tanstack/react-virtual` 虚拟滚动与有界缓存（最多 2000 条内存行），支持等级筛选、自动滚动锁、安全受限正则搜索、脱敏导出与独立日志窗口 (`/frp-logs`)。
  - **全局体系与跨模块联动**：已完整注册至 `AppRouter`（`/frp`、`/frp-logs`）、`Settings Center`（`registerFrpSettings`）、`Command Registry`（`registerFrpCommands`）、`Task Center`、`Notification Center`、`System Tray`（动态运行摘要与快捷启停子菜单）及 `Component Lab`（`monaco-config-editor`、`virtual-log-stream`），并支持跳转至 `/process` 定位进程/端口、`/api` 调试 HTTP/HTTPS 隧道及 `/monitor` 网络诊断。

## 5. FRPS 服务端监控

- 在「服务端与凭据」启用 Dashboard 后可用草稿测试连接。测试仅请求 `/api/serverinfo`，不会改动已保存的服务端。Dashboard 密码通过专用的 `dashboardPassword` 引用读取，不会使用 FRPC 的 Token。HTTPS 独立于 FRPC 传输层 TLS，HTTP 明文连接会提示风险。
- `/frp?tab=dashboard` 进入监控页后立即读取选中服务器的数据。默认每次查询结束后等待 5 秒，也可选择 10、30、60 秒或手动刷新。窗口隐藏或切换页签时停止轮询。认证失败或配置无效时停止自动重试。
- 服务端总量来自 FRPS 计数器。每台服务器最多保留本次会话的 120 个采样点。速率使用字节增量和实际时间差计算，计数归零或间隔超过 90 秒时不计算跨段速率。编辑或删除服务端会清除对应的缓存。
- Rust 并发读取八类 `/api/proxy/{type}` 列表，保留空值，部分失败会标明缺失类型。点击代理名后才读取 `/api/traffic/{name}`，按服务端返回的天数从早到晚展示。接口不重定向，不透传原始错误正文或代理配置。

## 6. Windows 实际验证范围与未验证边界记录

- **已验证（自动化单测 + 静态校验 + Release 打包检查）**：
  - Rust 单测覆盖版本能力差异矩阵、TOML `toml_edit` 注释与未知字段保留、旧版 INI 迁移预览、日志与文本多模式脱敏、`.dtfrp` Argon2id + AES-256-GCM 加解密、Zip Slip 与 HTTPS/GitHub 主机白名单校验、SQLite 配置历史轮转、错误规则匹配及 Windows 凭据/服务标识校验。
  - 前端与构建验证覆盖 TypeScript、ESLint 单向依赖、三语翻译完整性校验（`frp` 命名空间）、Vitest 单元测试与 Monaco 本地 Worker 打包。
- **未在当前环境自动连网/提权实测项（需真机目标环境操作确认）**：
  - 真实 FRPS 公网穿透握手（需用户提供真实 FRPS 地址、Token 与可选 Dashboard 凭据）。
  - Windows SCM 真实安装/开机自启流程（会弹出系统 UAC 提权框，需用户交互确认或本机测试服务）。
  - XTCP P2P NAT 打洞成功率（取决于双端实际网络 NAT 类型，对称型 NAT 需依赖 STCP 回退）。
