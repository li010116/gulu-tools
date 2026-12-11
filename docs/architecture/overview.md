# 工程架构总览

## 1. 架构核心原则

Desktop Tools 采用 **Modular Monolith（模块化单体）** 与 **Feature-based Architecture（按业务模块组织）**，并贯彻以下工程原则：

- **Separation of Concerns**：UI 渲染、交互状态、业务流程编排、原生系统调用与数据存储各司其职。
- **SOLID**：依赖倒置、单一职责与清晰的模块公开接口。
- **DRY**：稳定且跨模块复用的能力再提炼到公共层，不为了少量重复引入晦涩抽象。
- **KISS & YAGNI**：保持实现简洁，按任务实际需求渐进创建目录与能力，禁止空壳框架。
- **Local-first**：全部核心功能可离线本地运行，系统状态以 Rust 后端为唯一可信来源。

## 2. 技术栈固定选型

| 层次                   | 技术栈                                                                                                               | 官方参考                                                                                                                                                      |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 桌面容器与后端         | Tauri 2、Rust、Windows API、WebView2                                                                                 | https://v2.tauri.app/                                                                                                                                         |
| 前端核心               | React、TypeScript (Strict)、Vite、pnpm、Tailwind CSS 4、React Router、Zustand                                        | https://react.dev/ · https://vite.dev/ · https://tailwindcss.com/                                                                                             |
| UI 与动效              | Devl、coss ui、Base UI (`@base-ui/react`)、Lucide React、Jiggicons、Motion (`motion/react`)、GLSL Shader             | https://devl.dev/ · https://coss.com/ui · https://base-ui.com/ · https://lucide.dev/ · https://jiggicons.com/ · https://motion.dev/                           |
| 国际化                 | i18next、react-i18next、Intl API                                                                                     | https://www.i18next.com/ · https://react.i18next.com/                                                                                                         |
| 专业组件（按需引入）   | TanStack Table、TanStack Virtual、ECharts、Monaco Editor、React Resizable Panels、Konva、dnd kit、xterm.js、Three.js | https://tanstack.com/table/ · https://tanstack.com/virtual/ · https://echarts.apache.org/ · https://microsoft.github.io/monaco-editor/ · https://konvajs.org/ |
| 本地持久化（按需引入） | SQLite、Tauri Store、Windows 系统凭据存储、本地文件系统                                                              | —                                                                                                                                                             |

## 3. 分层总览

```text
App Shell / Layouts
        ↓
Feature Modules (src/modules/*  <--IPC-->  src-tauri/src/modules/*)
        ↓
Shared Components / Services / Stores / i18n / Design System
        ↓
Typed IPC & Error Model  <---->  Rust Core / Platform (Windows) / Storage
```

详细文档索引：

- 前端工程架构：[frontend.md](./frontend.md)
- Rust 后端架构：[backend.md](./backend.md)
- 模块依赖与边界：[module-boundaries.md](./module-boundaries.md)
- IPC 通信与错误协议：[ipc.md](./ipc.md)
