# 分层测试与质量验收规范

## 1. 分层测试策略

### 前端测试层

- **Vitest（当前已启用）**：覆盖工具函数、国际化键完整性、统一错误模型、IPC 封装守卫、Zustand Store 与纯业务逻辑单元测试。
- **React Testing Library（后续按需引入）**：验证复杂交互组件行为与无障碍状态。
- **Playwright（后续按需引入）**：验证浏览器可覆盖的多步页面交互流。
- **Component Lab（后续实现）**：用于多主题、多密度、多语言与全组件状态视觉核验。

### Rust 与原生桌面层

- **Cargo Test（当前已启用）**：覆盖核心错误序列化、输入校验、日志脱敏、业务 Service 与领域模型测试。
- **Rustfmt & Clippy（当前已启用）**：强制格式化一致与 `-D warnings` 零告警。
- **原生系统能力集成测试 & Windows 实机测试**：所有依赖 Win32 API、进程/端口、系统托盘、全局快捷键与高 DPI 的能力必须在真实 Windows 10/11 环境下验证，**浏览器测试不能替代 Windows 原生实机测试**。

## 2. 测试真实性红线

- 严禁通过伪造测试结果、放宽或修改断言、跳过/删除失败测试来掩盖实现缺陷。
- 严禁使用模拟假数据冒充真实系统监控或原生操作能力。

## 3. 交付必检基线

每次单模块完成前须全部通过：

```powershell
pnpm check
cargo test --manifest-path src-tauri/Cargo.toml
pnpm build
```
