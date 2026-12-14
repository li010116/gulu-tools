# UI 组件分层与引入规范

## 1. 组件分层体系

| 目录                           | 定位            | 来源与约束                                                                                                                            |
| ------------------------------ | --------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `src/components/ui/`           | 基础组件层      | 通过官方 `@coss` registry 引入真实 coss ui（基于 Base UI + Tailwind CSS 4）源码，负责按钮、输入、选择、弹窗、菜单、Tooltip 等基础原语 |
| `src/components/devl/`         | Devl 高级组件层 | 通过官方 `@devl` registry 引入并适配真实 Devl 组件源码，严禁用同名自制组件冒充 Devl                                                   |
| `src/components/desktop/`      | 桌面专属组件层  | 窗口标题栏、窗口控制、快捷键录入、独立浮窗与状态栏等桌面交互                                                                          |
| `src/components/icons/`        | 图标层          | Lucide 为基础静态图标，Jiggicons 为动态与玻璃图标（商用前必须核验授权）                                                               |
| `src/components/effects/`      | 视觉材质层      | GLSL Shader 与玻璃材质（提供关闭选项与 CSS 降级）                                                                                     |
| `src/components/charts/`       | 图表封装层      | 基于 ECharts 按需封装并适配主题与多语言                                                                                               |
| `src/components/editors/`      | 编辑器封装层    | 基于 Monaco Editor 按需封装并懒加载                                                                                                   |
| `src/components/data-display/` | 数据展示层      | 基于 TanStack Table / TanStack Virtual 封装大表格与虚拟列表                                                                           |
| `src/components/feedback/`     | 反馈与容错层    | `AppErrorBoundary`、空态、加载态与结构化错误提示                                                                                      |
| `src/components/settings/`     | 设置控件层      | 通用设置项与偏好表单控件                                                                                                              |
| `src/modules/*/components/`    | 业务组件层      | 业务模块专属组件，未跨模块真实复用前不提前提升至公共层                                                                                |

## 2. coss ui 与 Devl 真实源码安装方式

已在 [components.json](../../components.json) 中注册官方 registry：

```json
{
  "registries": {
    "@coss": "https://coss.com/ui/r/{name}.json",
    "@devl": "https://devl.dev/r/{name}.json"
  }
}
```

- 安装 coss ui 组件：`pnpm dlx shadcn@latest add @coss/<name>`
- 安装 Devl 组件：`pnpm dlx shadcn@latest add @devl/<slug>`
- **严禁**凭空仿造组件库或虚构安装命令。

## 3. 组件状态与无障碍基线

- 按语义完整支持：`Default`、`Hover`、`Pressed`、`Focus`、`Selected`、`Disabled`、`Loading`、`Success`、`Warning`、`Error`、`Empty`、`Readonly`。
- 涉及网络及系统任务的组件额外覆盖：连接中、已连接、断开、超时、权限不足、数据不可用。
- 必须支持键盘导航、清晰 Focus Ring、ARIA 语义、Reduced Motion 与高对比度，禁止仅靠颜色传递状态。

## 4. 详细清单与官方资源索引

- 公共 UI 组件详细使用规范、来源矩阵与状态限制见：[ui-components.md](./ui-components.md)
- 静态、动态、玻璃、状态与品牌图标使用规范见：[icons.md](./icons.md)
- Devl 官方高级组件调研与业务模块引入规划见：[devl-catalog.md](./devl-catalog.md)
