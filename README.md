# Desktop Tools

本地优先（Local-first）的 Windows 10/11 x64 原生桌面工具箱，面向开发者、运维工程师与桌面效率用户。

基于 **Tauri 2 + Rust + React + TypeScript + Vite + Tailwind CSS 4** 构建，采用模块化单体架构。不集成 AI、不强制登录、不依赖云端服务。

## 功能模块

| 模块           | 路由         | 说明                                                   | 状态   |
| -------------- | ------------ | ------------------------------------------------------ | ------ |
| 端口及进程     | `/process`   | 进程、TCP/UDP 端点与 Windows 服务查看与安全管理        | 已交付 |
| 系统及网络监控 | `/monitor`   | CPU/GPU/内存/磁盘/网络监控、历史流量、告警与悬浮监控窗 | 已交付 |
| FRP 管理       | `/frp`       | 基于真实 `frpc.exe` 的多实例管理、配置编辑、日志与诊断 | 已交付 |
| 剪贴板管理     | `/clipboard` | 历史、搜索、敏感内容保护、Snippets 与快速粘贴浮窗      | 已交付 |
| API 调试       | -            | 规划中                                                 | 未开始 |
| 全局搜索       | -            | 规划中                                                 | 未开始 |
| 截图录屏       | -            | 规划中                                                 | 未开始 |

平台能力：全局主题、三语国际化（简体中文 / 繁體中文 / English）、三档界面密度、Motion 动效、GLSL 玻璃材质、多窗口主框架、设置中心、托盘 / 全局快捷键 / 通知 / 任务中心，以及开发期 Component Lab。

## 技术栈

- **桌面端**：Tauri 2、Rust、Windows API、WebView2
- **前端**：React、TypeScript（Strict）、Vite、Tailwind CSS 4、React Router、Zustand
- **UI**：coss ui、Devl、Base UI、Lucide React、Motion
- **国际化**：i18next、react-i18next、`Intl`
- **存储**：Tauri 设置存储、SQLite（WAL）、Windows 凭据管理器

## 环境要求

- Windows 10 / 11 x64（已安装 Microsoft Edge WebView2 Runtime）
- Node.js >= 22（推荐 24 LTS）
- pnpm（通过 Corepack 管理）
- Rust >= 1.77.2（`x86_64-pc-windows-msvc`）及 Visual Studio C++ 构建工具

## 快速开始

```powershell
corepack enable pnpm
pnpm install

# 可选：复制环境变量示例
Copy-Item .env.example .env

# 启动 Tauri 桌面端（开发模式）
pnpm tauri:dev

# 仅启动前端（浏览器预览，不含原生 IPC）
pnpm dev
```

## 常用脚本

| 命令                  | 说明                                             |
| --------------------- | ------------------------------------------------ |
| `pnpm dev`            | 启动 Vite 开发服务器（`http://localhost:1420`）  |
| `pnpm tauri:dev`      | 启动 Tauri 桌面端开发模式                        |
| `pnpm build`          | 类型检查并构建前端生产产物                       |
| `pnpm tauri:build`    | 构建 Windows 安装包                              |
| `pnpm typecheck`      | TypeScript 严格类型检查                          |
| `pnpm lint`           | ESLint（含模块依赖边界与 IPC 封装约束）          |
| `pnpm format:check`   | 校验 Prettier 格式                               |
| `pnpm i18n:check`     | 翻译完整性与硬编码文案扫描                       |
| `pnpm test`           | 运行 Vitest 测试                                 |
| `pnpm rust:fmt:check` | 校验 Rust 格式                                   |
| `pnpm rust:clippy`    | 运行 Clippy（`-D warnings`）                     |
| `pnpm check`          | 一键运行类型、Lint、格式、i18n、测试与 Rust 检查 |

完整交付前还需运行 `cargo test --manifest-path src-tauri/Cargo.toml` 与 `pnpm build`。

## GitHub 自动打包

推送到 `main` 或推送以 `v` 开头的标签会触发 [Windows x64 工作流](https://github.com/li010116/gulu-tools/actions/workflows/windows-build.yml)。也可以在该页面点击 **Run workflow**，选择分支后手动打包。

工作流先运行 `pnpm check` 和 Rust 测试，通过后执行 `pnpm tauri:build`。Tauri 会自动调用 `pnpm build` 构建前端。

在成功的运行记录底部找到 **Artifacts**，下载 `Desktop-Tools-<版本>-windows-x64-<提交短哈希>`。压缩包保留 30 天，包含以下文件。

- `*_x64-setup.exe` 和 `*_x64_*.msi` 两种安装包，任选一种安装。
- `desktop-tools.exe` 主程序，直接运行需要系统已安装 WebView2。
- `SHA256SUMS.txt` 校验清单，解压后可用 PowerShell 执行 `Get-FileHash *.exe, *.msi` 核对。

当前构建未配置代码签名，也不会自动发布到 GitHub Releases。

## 项目结构

```text
src/                前端
  app/ layouts/     应用壳、路由、窗口布局
  modules/          业务模块（process、monitor、frp、clipboard、settings 等）
  components/       公共组件
  design-system/    Design Token 与样式
  i18n/ stores/ shared/
src-tauri/src/      后端
  core/             窗口、托盘、快捷键、主题、任务等
  platform/windows/ Windows 原生 API 封装
  storage/          设置与数据库
  modules/          业务模块后端
docs/               架构、规范、设计系统与路线图
tests/              Vitest 测试
```

## UI 组件按需引入

通过 `components.json` 配置官方 registry，禁止手写仿造：

```powershell
pnpm dlx shadcn@latest add @coss/button
pnpm dlx shadcn@latest add @devl/<component-slug>
```

## 文档

- 开发规则：[AGENTS.md](./AGENTS.md)
- 产品定位：[docs/product/overview.md](./docs/product/overview.md)
- 工程架构：[overview](./docs/architecture/overview.md)、[frontend](./docs/architecture/frontend.md)、[backend](./docs/architecture/backend.md)、[module-boundaries](./docs/architecture/module-boundaries.md)、[ipc](./docs/architecture/ipc.md)
- 业务模块：[process](./docs/architecture/process-module.md)、[monitor](./docs/architecture/monitor-module.md)、[frp](./docs/architecture/frp-module.md)、[clipboard](./docs/architecture/clipboard-module.md)
- 工程规范：[docs/standards/](./docs/standards/)
- 设计系统：[docs/design-system/overview.md](./docs/design-system/overview.md)
- 路线图：[docs/roadmap/development-plan.md](./docs/roadmap/development-plan.md)

## 贡献

提交遵循 [Conventional Commits](./docs/standards/git.md)。提交前请确保 `pnpm check` 通过。
