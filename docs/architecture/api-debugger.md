# API 调试模块

`/api` 接入现有 AppShell、全局设置、命令、主题、密度与三语资源。端口及进程管理和 FRP 可创建预填地址的请求，网络错误可跳转到系统及网络监控。创建和导入请求之后，由用户主动发送。

## 请求和工作区

- `src/modules/api-debugger/` 管理请求标签、环境、集合、历史、断言和响应展示。`src/shared/ipc/apiDebugger.ts` 封装请求、取消、原生文件选择和分段读取。
- Rust HTTP 客户端支持 HTTP、HTTPS、SSE、文件流上传、代理与证书。连接超时、请求超时和同源重定向由 Rust 校验。响应页显示实际的响应头到达时间和正文下载时间。底层未提供的阶段显示为不可用。
- `ws://` 和 `wss://` 使用原生 WebSocket 客户端，每个连接最多缓存 250 条消息，可配置最多五次断线重连。Cookie 在本次会话中按来源主机隔离。
- GraphQL 支持按需加载架构、格式化和编辑器补全。gRPC 执行一元 RPC，使用包含依赖项的 Protobuf `FileDescriptorSet` 与 JSON 消息。
- 集合运行器按所选顺序串行执行 HTTP 请求，支持在请求之间暂停。取消会终止当前原生请求。断言与 JSON Pointer 提取在 Rust 执行，提取值只保留在运行期。

## 持久化和隐私

- 工作区和历史保存于应用数据目录中的 `api-debugger/workspace.sqlite3`。响应文件在本次运行中按段读取。历史响应正文默认关闭，可在全局设置中启用并配置大小限制。
- 变量优先级由低到高为全局、工作区、集合、环境、请求、临时。凭据变量在 SQLite 中保存引用，值存放在 Windows 凭据管理器。OAuth 2.0 使用系统浏览器、回环回调和 PKCE，可在提供方返回刷新令牌时刷新。
- 导入支持 cURL、原生 JSON、Postman Collection、Postman Environment 和 OpenAPI 3.x JSON/YAML。原生导出过滤已识别的凭据与敏感变量。导入内容中的脚本不会执行。
- 文件上传、客户端证书及 gRPC 描述符使用当前会话中经文件选择器或受信任拖放获得的句柄。重启后重新选取文件。

## 验证

Rust 测试使用 Windows 回环 HTTP 服务验证真实请求、重复参数、响应读取、Cookie 和 SQLite 隐私行为。前端测试覆盖 cURL 解析、请求导入、URL 同步与保精度 JSON 格式化。
