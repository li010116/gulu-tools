# Tauri IPC 通信与统一错误模型规范

## 1. 命令封装与命名规范

- **统一封装出口**：所有前端 Tauri `invoke` 调用必须经由 `src/shared/ipc/client.ts` 的 `invokeIpc` 发出；业务模块在 `modules/<name>/services/` 中编写类型化包装函数，严禁在 React 页面组件内直接散布原始 `invoke`。
- **明确业务语义命令名**：采用 `<domain>_<action>` 蛇形命名，例如（未来业务模块示例）：
  - `process_list` / `process_get_details` / `process_terminate`
  - `monitor_get_snapshot`
  - `frp_start_profile` / `frp_stop_profile`
  - `clipboard_list_history`

## 2. 通信契约要求

- 请求参数与返回值必须在 Rust `dto.rs` 与 TypeScript `types.ts` 中保持字段与类型严格一致（统一 `camelCase` JSON 序列化）。
- 每次调用支持超时控制（默认读取 `VITE_IPC_TIMEOUT_MS`，缺省 `5000ms`）与 `AbortSignal` 取消，并正确清理定时器和事件监听器。
- 高频实时流采用事件批量推送，避免高频小包 IPC 轰炸；禁止通过 IPC 重复传输超大二进制负载（如大截图/视频应传递受控本地文件路径或流式句柄）。
- Rust 后端必须对每个命令参数与执行权限做独立验证，绝不信任前端输入；严禁开放任意 Shell 命令执行接口。
- 后续模块 DTO 增多时，可评估采用成熟轻量的类型生成方案（如 `ts-rs` 或 `tauri-specta`）降低漂移风险，但严禁提前引入未经验证的重型依赖。

## 3. 统一应用错误模型

前后端共享完全一致的结构化错误负载：

```typescript
interface AppErrorShape {
  code: AppErrorCode;
  messageKey: string;
  params?: Record<string, unknown>;
  retryable?: boolean;
  requestId?: string;
}
```

### 标准公共错误码

| 错误码              | 语义说明                                               |
| ------------------- | ------------------------------------------------------ |
| `UNKNOWN_ERROR`     | 未归类兜底错误                                         |
| `INVALID_ARGUMENT`  | 请求参数非法或越界                                     |
| `PERMISSION_DENIED` | 操作系统或资源权限不足（前端须附带解决提示）           |
| `NOT_SUPPORTED`     | 当前平台或非桌面运行时不支持                           |
| `NOT_FOUND`         | 目标资源不存在                                         |
| `TIMEOUT`           | IPC 或原生任务超时（通常可重试）                       |
| `NETWORK_ERROR`     | 网络通信异常                                           |
| `RESOURCE_BUSY`     | 文件、端口或系统句柄被占用                             |
| `CANCELLED`         | 用户主动取消或组件卸载中止（不可作为系统异常报错弹窗） |
| `STORAGE_ERROR`     | 数据库或本地存储读写失败                               |
| `INTERNAL_ERROR`    | 后端内部错误（绝不向前端暴露堆栈细节）                 |

## 4. 错误处理与容错边界

- Rust `AppError` 序列化时仅输出 `code`、`messageKey`、`params`、`retryable`、`requestId`，内部 `source` 仅用于开发期诊断日志，永不透传至前端 UI。
- 前端通过 `src/shared/errors/formatError.ts` 结合 `errors` i18n namespace 向用户展示本地化文案；`CANCELLED` 按正常中断处理，`PERMISSION_DENIED` 补充明确解决提示。
- 应用根部与路由出口均部署 `AppErrorBoundary`（`src/components/feedback/AppErrorBoundary.tsx`），防止单页渲染异常造成整个客户端白屏。
