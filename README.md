# Desktop Tools

本地优先的 Windows 桌面端开发者与运维效率工具箱，基于 **Tauri 2 + Rust + React + TypeScript + Vite + Tailwind CSS 4** 构建，采用模块化单体架构（Modular Monolith + Feature-based Architecture）。

> 当前已完成 **TASK-001** ~ **TASK-010**，已建立模块化单体架构、Precision Desktop Craft Design System、全局主题系统、完整国际化及多语言系统、全局界面密度系统、基础公共 UI 组件体系、静/动态图标管理系统、全局 Motion 动效系统及 GLSL Shader 与玻璃材质系统（单共享 WebGL Context 液态玻璃折射、8 项材质预设、`GLSL → CSS Glass → Solid` 自动降级、`GlassSurface`/`GlassToolbar`/`GlassPanel`/`GlassPopover`、Rust 统一材质配置持久化与 `Material Studio`）。

## 环境要求

- **操作系统**：Windows 10 / 11 x64（已安装 Microsoft Edge WebView2 Runtime）
- **Node.js**：>= 22（推荐 24 LTS）
- **包管理器**：`pnpm`（通过 Corepack 管理，已在 `package.json` 指定版本）
- **Rust 工具链**：Rust >= 1.77.2（`x86_64-pc-windows-msvc`）及 Visual Studio C++ 构建工具（MSVC）

## 快速开始

```powershell
# 1. 启用 pnpm 并安装依赖
corepack enable pnpm
pnpm install

# 2. 复制环境变量示例（可选）
Copy-Item .env.example .env

# 3. 启动 Tauri 2 桌面客户端（开发模式）
pnpm tauri:dev

# 仅启动前端开发服务器（浏览器预览，不含原生 IPC）
pnpm dev
```

## 常用脚本

| 命令                  | 说明                                                           |
| --------------------- | -------------------------------------------------------------- |
| `pnpm dev`            | 启动 Vite 前端开发服务器 (`http://localhost:1420`)             |
| `pnpm tauri:dev`      | 启动 Tauri 2 桌面端开发模式（含前端热更新与 Rust 后端）        |
| `pnpm build`          | 执行 TypeScript 严格类型检查并构建前端生产产物                 |
| `pnpm tauri:build`    | 构建 Windows 桌面安装包                                        |
| `pnpm typecheck`      | 执行 TypeScript Strict Mode 类型检查                           |
| `pnpm lint`           | 运行 ESLint 静态检查（含模块依赖边界与 IPC 封装约束）          |
| `pnpm lint:fix`       | 运行 ESLint 自动修复                                           |
| `pnpm format`         | 使用 Prettier 格式化前端代码                                   |
| `pnpm format:check`   | 校验前端代码格式                                               |
| `pnpm i18n:check`     | 运行翻译完整性、CLDR 复数、插值一致性与硬编码静态扫描          |
| `pnpm test`           | 运行 Vitest 单元测试（含错误/IPC、设计系统、主题与国际化校验） |
| `pnpm rust:fmt`       | 使用 `rustfmt` 格式化 Rust 代码                                |
| `pnpm rust:fmt:check` | 校验 Rust 代码格式                                             |
| `pnpm rust:check`     | 运行 `cargo check` 编译检查                                    |
| `pnpm rust:clippy`    | 运行 `cargo clippy --all-targets -- -D warnings`               |
| `pnpm check`          | 一键运行前后端全部类型、静态检查、格式与单元测试               |

## UI 组件按需引入

项目已通过 `components.json` 配置官方 `@coss` 与 `@devl` registry，禁止手写仿造组件库：

```powershell
# 按需引入 coss ui 基础组件
pnpm dlx shadcn@latest add @coss/button

# 按需引入 Devl 高级组件
pnpm dlx shadcn@latest add @devl/<component-slug>
```

## 文档与开发规则导航

- AGY 持久项目级开发规则：[`AGENTS.md`](./AGENTS.md)
- 产品定位：[`docs/product/overview.md`](./docs/product/overview.md)
- 工程架构：[`docs/architecture/overview.md`](./docs/architecture/overview.md)（含 [frontend](./docs/architecture/frontend.md)、[backend](./docs/architecture/backend.md)、[module-boundaries](./docs/architecture/module-boundaries.md)、[ipc](./docs/architecture/ipc.md)）
- 工程规范：[`docs/standards/`](./docs/standards/)（[coding](./docs/standards/coding.md)、[components](./docs/standards/components.md)、[internationalization](./docs/standards/internationalization.md)、[security](./docs/standards/security.md)、[testing](./docs/standards/testing.md)、[git](./docs/standards/git.md)）
- 设计系统边界与路线图：[`docs/design-system/overview.md`](./docs/design-system/overview.md)、[`docs/roadmap/development-plan.md`](./docs/roadmap/development-plan.md)
