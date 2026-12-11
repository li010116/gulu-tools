# Rust 后端工程架构

## 1. 目标目录结构

`src-tauri/` 遵循模块化单体分层，按实际业务需要渐进创建目录，禁止提前堆叠空壳抽象：

```text
src-tauri/
├── capabilities/           # Tauri 2 最小权限能力声明
├── permissions/            # 按需自定义细粒度权限规则
├── icons/                  # 桌面端应用图标资源
├── src/
│   ├── core/
│   │   ├── app/            # 核心应用级只读命令（ping / get_runtime_info）与 DTO
│   │   ├── config/         # 核心配置与输入边界常量
│   │   ├── error/          # 统一 ErrorCode、AppError 与跨 IPC 序列化协议
│   │   ├── events/         # 统一事件名称常量与类型化事件信封
│   │   ├── logging/        # 统一 5 级日志协议与敏感字段脱敏
│   │   ├── tasks/          # 长时间后台任务状态与进度公共协议
│   │   └── lifecycle/      # 应用组装、命令注册与启动入口
│   ├── platform/           # Windows API 与操作系统专属能力封装（按需建立）
│   │   └── windows/
│   ├── storage/            # SQLite、轻量设置与 Windows 凭据存储（按需建立）
│   │   ├── database/
│   │   ├── settings/
│   │   └── credentials/
│   ├── modules/            # 七大业务模块后端实现（按需建立）
│   │   ├── process/
│   │   ├── monitor/
│   │   ├── frp/
│   │   ├── api/
│   │   ├── clipboard/
│   │   ├── launcher/
│   │   └── capture/
│   ├── lib.rs
│   └── main.rs
├── Cargo.toml
├── Cargo.lock
├── rustfmt.toml
├── build.rs
└── tauri.conf.json
```

## 2. 后端业务模块拆分规范

后续业务模块根据实际复杂度按需拆分：

- `mod.rs`：模块边界声明与公开导出。
- `commands.rs`：Tauri `#[tauri::command]` 入口与独立参数/权限校验。
- `service.rs`：核心业务逻辑与流程编排。
- `models.rs`：内部领域数据结构。
- `dto.rs`：跨 IPC 边界序列化结构（与前端 TypeScript DTO 严格对齐）。
- `repository.rs`：仅当存在本地持久化需求时建立。
- `error.rs`：模块领域错误并统一映射至 `core::error::AppError`。
- `tests.rs`：模块单元与边界测试。

约束：

- 操作系统相关 Win32 / Windows API 调用必须集中封装在 `platform/windows/`，禁止散布在业务模块中。
- 禁止为了形式完整而创建毫无逻辑的空 `Repository`、`Trait` 或透传 `Service`。
- 遵循 Clippy 严格约束（`-D warnings`、`unwrap_used`、`expect_used` 告警）。

## 3. 日志、事件与后台任务基础协议

- **日志级别**：统一使用 `TRACE`、`DEBUG`、`INFO`、`WARN`、`ERROR`（`core::logging::LogLevel`），包含时间戳、模块标识与上下文，严禁输出密码、Token、密钥、Authorization 头（须通过脱敏函数过滤）；后续任务扩展本地日志轮转与容量上限。
- **事件协议**：使用 `<domain>:<event-name>` 命名（如 `app:settings-changed`、`app:theme-changed`、`app:language-changed`、`monitor:snapshot`、`frp:status-changed`、`clipboard:changed`），全部携带类型化载荷。
- **后台任务协议**：长时间任务（索引、监控、HTTP 调试、FRP 管理、录屏）统一使用 `core::tasks` 定义的任务标识、状态机、进度、取消、超时与资源回收语义。
