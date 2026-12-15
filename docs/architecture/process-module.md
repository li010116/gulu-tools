# TASK-015：端口及进程管理模块架构设计（Ports & Processes）

> 本文档说明 Desktop Tools 端口及进程管理模块（`TASK-015`）的前后端分层实现、Windows 原生 API 边界、安全护栏与验证方法。

## 1. 架构与目录分层

遵循模块化单体与强制单向依赖原则（`AppShell -> modules/process -> components/data-display + shared/ipc -> Rust commands -> platform::windows`）：

### Rust 后端

- **Windows 原生适配层** (`src-tauri/src/platform/windows/`):
  - `process.rs`: 进程快照枚举、按需详情查询、优雅关闭信号、PID+创建时间双重校验终止、Explorer 定位文件。
  - `network.rs`: TCP/UDP IPv4/IPv6 套接字所有权采集、监听绑定域分类、瞬时本地环回绑定探测、动态端口区间参考。
  - `services.rs`: Windows SCM 系统服务枚举、单服务详情（启动类型、账户、BinaryPath、描述）及启停控制。
  - `icons.rs`: 进程可执行文件原生小图标提取（PNG Base64 Data URL），带 RAII `DestroyIcon`/`DeleteDC` 资源清理与有界 LRU/Map 缓存（上限 256 项）。
- **业务编排层** (`src-tauri/src/modules/process/`):
  - `models.rs` / `dto.rs`: 完整结构化 DTO（含 `FieldAvailability`、`ProcessAccessLevel`、`BindScope`、`TargetSafetyAssessmentDto` 等）。
  - `sampler.rs`: 基于 `(pid, creation_time_100ns)` 的 CPU 增量采样器、开发服务证据识别、防循环与 PID 复用识别的进程树构建器。
  - `safety.rs`: 关键系统进程保护拦截、`svchost` 宿主服务影响披露、经创建时间校验的后代 PID 树收集。
  - `diagnostics.rs`: 非阻塞端口/进程联合查询（单端口、列表、范围 `a-b`、`pid:1234`、进程名）与 `EADDRINUSE` 诊断报告生成。
  - `operations.rs`: 本地模块操作记录（写入 `AppData/process-operations.json`，按保留天数裁剪，支持用户清空）与 CSV 公式注入中和导出（CSV/JSON，支持排除命令行等敏感字段）。
  - `service.rs` / `commands.rs`: 全部 17 个 Tauri IPC 命令入口与参数范围校验。

### 前端工程

- **公共复用数据展示组件** (`src/components/data-display/`):
  - `data-grid/DataGrid.tsx`（`@tanstack/react-table` v8 + `@tanstack/react-virtual` 虚拟滚动、表头吸顶、排序、列宽调整、行选择、键盘导航、三态密度与完整加载/错误/空状态）
  - `data-grid/TableToolbar.tsx`、`ColumnManager.tsx`（列显隐、上下移序、左右固定、恢复默认）、`SavedViewSelector.tsx`
  - `filter-bar/FilterBar.tsx`（接入 `SearchInput` CJK IME 防抖守卫）
  - `property-grid/PropertyGrid.tsx`（支持 `FieldAvailability` 五态表达与一键复制）
- **模块核心** (`src/modules/process/`):
  - `views/`: `OverviewView`、`ProcessesView`、`ProcessTreeView`、`PortsAndConnectionsView`（`ports` 与 `connections` 双视图）、`ServicesView`、`PortDiagnosticsView`、`WatchlistAndHistoryView`。
  - `components/`: `ProcessDetailsInspector`、`DangerActionDialog`、`ProcessBadges`。
  - `stores/useProcessStore.ts`: 单调 `snapshotSeq` 丢弃乱序响应、限并发原生图标请求队列（最大并发 4）、Watchlist 持久化与状态跃迁检测。
  - `settings/registerProcessSettings.ts` & `commands/registerProcessCommands.ts`: 接入全局设置中心（`moduleSettings.process`）与命令中心。

## 2. Windows 原生 API 清单

| 能力领域          | Win32 / Rust API                                                                                                                                          | 权限要求                                          |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| 进程快照枚举      | `CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS)`, `Process32FirstW`, `Process32NextW`                                                                       | 普通用户                                          |
| 基础与句柄查询    | `OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION)`, `QueryFullProcessImageNameW`                                                                            | 普通用户（PPL/系统核心进程受限）                  |
| CPU/内存/句柄/I/O | `GetProcessTimes`, `K32GetProcessMemoryInfo`, `GetProcessHandleCount`, `GetProcessIoCounters`                                                             | 受保护进程返回 `permissionDenied`                 |
| 会话/架构/账户    | `kernel32::ProcessIdToSessionId`, `IsWow64Process2`, `OpenProcessToken`, `GetTokenInformation(TokenUser)`, `LookupAccountSidW`                            | 按令牌可用性分级                                  |
| 按需命令行        | `ntdll::NtQueryInformationProcess(ProcessCommandLineInformation = 60)`（仅单进程详情按需调用，不使用 `PROCESS_VM_READ`）                                  | 跨账户高权限进程返回 `permissionDenied`           |
| 版本与数字签名    | `GetFileVersionInfoW`, `VerQueryValueW`, `WinVerifyTrust` (`WINTRUST_ACTION_GENERIC_VERIFY_V2`)                                                           | 普通用户（读取本地文件）                          |
| 原生应用图标      | `SHGetFileInfoW(SHGFI_ICON \| SHGFI_SMALLICON)` -> `GetIconInfo` -> `GetDIBits` -> PNG Base64                                                             | 普通用户                                          |
| 端口与套接字表    | `GetExtendedTcpTable` (`TCP_TABLE_OWNER_PID_ALL`, AF_INET/AF_INET6), `GetExtendedUdpTable` (`UDP_TABLE_OWNER_PID`, AF_INET/AF_INET6)                      | 普通用户                                          |
| SCM 系统服务      | `OpenSCManagerW(SC_MANAGER_ENUMERATE_SERVICE)`, `EnumServicesStatusExW`, `QueryServiceConfigW`, `QueryServiceConfig2W`, `StartServiceW`, `ControlService` | 枚举普通用户可用；启停受保护/系统服务需管理员权限 |
| 进程关闭与终止    | `EnumWindows` + `GetWindowThreadProcessId` + `PostMessageW(WM_CLOSE)`；`OpenProcess(PROCESS_TERMINATE)` + `TerminateProcess`                              | 受 `uiAccess`/权限边界约束                        |

## 3. CPU 占用率与缺失字段语义

1. **双模式计算**：记录每个进程实例键 `(pid, creation_time_100ns)` 的累计内核+用户 CPU 时间与采样墙钟时间戳。
   - **整机占比 (`total`)**：`delta_cpu / (delta_wall * logical_processors) * 100`，范围 `[0, 100]`。
   - **单核折算 (`singleCore`)**：`delta_cpu / delta_wall * 100`，允许超过 `100%`（多线程满载场景）。
   - 自动过滤首次采样、休眠唤醒长间隔异常（`delta_wall <= 0` 或负时间回拨）及同 PID 复用实例。
2. **诚实缺失状态 (`FieldAvailability`)**：所有不可读或尚未稳定字段明确标注 `available` / `unavailable` / `permissionDenied` / `sampling` / `exited`，禁止用 `0` 或空字符串伪造可用数据。

## 4. 端口语义与释放闭环流程

- **TCP vs UDP**：TCP 展示完整 12 种 RFC 状态，其中 `LISTEN` 单独归入监听视图；UDP 无连接且不存在 `LISTEN` 状态，明确标记为“UDP 已绑定（无 LISTEN 状态）”。
- **绑定域边界**：`0.0.0.0` / `::` 仅表示本机所有网卡通配监听，不代表 Windows 防火墙允许局域网/公网入站；本地环回明确标注 `loopbackV4` / `loopbackV6`。
- **首次观测时间**：连接表展示“首次观测时间（First Observed）”，不将其冒充为操作系统内核创建套接字的时间。
- **端口释放闭环 (`port_release`)**：
  1. 展示端口当前关联进程与托管服务影响（`TargetSafetyAssessmentDto`）。
  2. 经 `DangerActionDialog`（默认焦点在取消、禁止点击外部关闭）二次确认。
  3. 重新校验目标 `(pid, creationTime100ns)` 防止 PID 复用误杀后执行 `graceful` / `terminate` / `service_stop`。
  4. 等待短暂清理期（约 240ms）后重新采集端口表，明确区分已释放、服务自启占回、`portStillOccupiedByOther`、`portNotYetReleased` 等结果。

## 5. 安全边界与隐私控制

- **普通用户权限运行**：不默认申请或持久化提权；权限不足时诚实返回 `PERMISSION_DENIED` 与管理员权限提示，不尝试 UAC 绕过。
- **关键进程拦截**：`PID 0`、`PID 4`、会话 0 / System32 受保护核心系统进程（`csrss.exe`、`lsass.exe`、`smss.exe`、`wininit.exe`、`services.exe`、`winlogon.exe` 等）以及软件自身进程，后端直接拦截 `request_close` / `terminate` / `terminate_tree`。
- **命令行敏感参数保护**：对包含 `--token`、`--password`、`--secret`、`--api-key` 或含认证凭据 URL 的命令行，详情面板默认遮罩折叠；快照导出默认开启排除命令行（可在设置中心调整）。
- **操作记录定位**：本地 `process-operations.json` 为桌面便捷回溯记录，可由用户手动清空或按设置天数清理。

## 6. 实机测试方法与能力边界

- 通过 Cargo 单元测试覆盖：查询解析、端口范围校验、CSV 公式中和、进程树防环/PID 复用检测、开发服务识别证据约束。
- 通过 Vitest 单元测试覆盖：Watchlist 创建时间防复用逻辑、敏感命令行检测、双模式 CPU 与进制单位格式化、64 位 FILETIME 无损格式化、设置项边界校验、命令注册与 Store 状态更新。
- 已在 Windows 实机桌面端（普通用户权限会话，编译运行 `desktop-tools.exe`）使用受控 Node.js 父子测试进程及本地 IPv4/IPv6 TCP（`29876`）与 UDP（`29877`）监听端完成验证：
  - 概览指标、CPU/内存排行、本地开发服务真实路径+端口识别（`Node.js`、`MySQL`）与逻辑核心数展示正常；
  - 虚拟化进程表（395+ 真实进程）原生可执行文件图标提取缓存、进程详情检查器（PID、父/子进程、100ns 创建时间、命令行、网络端点、访问权限标记）均正常工作；
  - 端口联合查询（`29876,29877`）与 `EADDRINUSE` 诊断（准确报告 `TCP 127.0.0.1:29876` / `::1:29876` 为 `AddrInUse`、`UDP 127.0.0.1:29876` 可绑定、动态端口区间 `49152–65535`）均符合实测状态；
  - 经 `DangerActionDialog` 二次确认执行受控测试进程 `port_release`（`terminate` 模式）后，成功终止目标并由二次复核确认 `:29876` 释放（`Terminated (free=true)`），同步写入模块操作记录与通知/任务中心；
  - 修复了实测发现的 64 位 `creationTime100ns` 超过 JS `MAX_SAFE_INTEGER` 导致的 JSON 精度舍入问题（改为无损十进制字符串序列化）。
- 当前在普通用户桌面会话下，受保护系统服务启停与高权限进程明细按设计返回 `permissionDenied` 并展示提权提示；若需实测管理员权限下系统服务启停与跨账户进程句柄采集，需在管理员会话中显式启动验证。
