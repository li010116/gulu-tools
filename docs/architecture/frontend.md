# 前端工程架构

## 1. 目标目录结构

按当前阶段与业务模块实际需求逐步创建，不提前生成空壳目录：

```text
src/
├── app/
│   ├── providers/          # 全局 Provider 组合（Error Boundary、i18n、Motion、Router）
│   ├── router/             # 应用级路由注册与视图级 Error Boundary
│   ├── bootstrap/          # 应用启动初始化流程
│   └── config/             # 环境变量解析与运行时配置
├── assets/                 # 静态字体、图标与图片（按需建立）
├── components/
│   ├── ui/                 # coss ui + Base UI 基础组件源码
│   ├── devl/               # Devl 官方高级交互组件（按需引入）
│   ├── desktop/            # 窗口标题栏、控制条、快捷键录入等桌面组件（后续建立）
│   ├── icons/              # 图标封装与动态图标适配（后续建立）
│   ├── effects/            # GLSL Shader 与玻璃材质组件（后续建立）
│   ├── charts/             # 图表封装（按需建立）
│   ├── editors/            # 编辑器封装（按需建立）
│   ├── data-display/       # 表格、虚拟列表封装（按需建立）
│   ├── feedback/           # AppErrorBoundary 及通用异常/空态反馈
│   └── settings/           # 通用设置控件（后续建立）
├── design-system/          # Token、主题、密度、动效、材质与无障碍系统（TASK-003 起建立）
├── i18n/
│   ├── locales/            # zh-CN / zh-TW / en-US 分 namespace 资源
│   ├── formatters/         # Intl 日期时间与数字格式化工具
│   └── adapters/           # 第三方组件本地化适配器（按需建立）
├── layouts/                # 正式主窗口与浮窗布局（后续建立）
├── modules/                # 七大独立业务模块（process/monitor/frp/api/clipboard/launcher/capture）
├── shared/
│   ├── hooks/              # 跨模块稳定复用的通用 Hooks
│   ├── utils/              # 纯函数工具（如 cn.ts）
│   ├── types/              # 跨模块共享基础类型与任务协议
│   ├── constants/          # 跨模块基础常量
│   ├── services/           # 跨模块基础服务
│   ├── ipc/                # 统一类型化 Tauri IPC 客户端与系统命令封装
│   ├── errors/             # 统一 AppError 模型、标准错误码与国际化格式化
│   ├── events/             # 统一事件命名与类型协议
│   └── validation/         # 通用输入校验基础能力（按需建立）
├── stores/                 # 仅保存应用级全局 Zustand Store
├── styles/                 # Tailwind CSS 4 入口与全局基础样式
├── devtools/               # 仅开发期使用的调试工具与 Component Lab（后续建立）
├── main.tsx
└── App.tsx
```

## 2. 业务模块内部组织规范

每个业务模块独立维护自身页面、组件、状态、服务与测试（以 `modules/process/` 为例，按需建目录，不强求填满所有空目录）：

```text
src/modules/process/
├── pages/        # 页面组装与业务流程编排
├── components/   # 当前模块专属 UI 组件
├── hooks/        # 模块内复用交互逻辑
├── services/     # 调用 Rust IPC 与业务数据转换
├── stores/       # 模块级客户端状态（筛选、选中项、标签页）
├── types/        # 模块领域类型与接口
├── constants/    # 模块常量
├── utils/        # 无副作用辅助函数
├── schemas/      # 输入与数据校验
├── tests/        # 模块单元测试
├── routes.tsx    # 模块路由定义
└── index.ts      # 模块唯一公开导出入口
```

- 禁止将整个业务模块堆砌在单一页面文件中。
- 禁止在 React 页面组件内直接编写复杂业务规则或原始 `invoke` 系统调用。

## 3. 状态管理分层边界

使用 **Zustand** 管理跨组件共享的客户端状态，并严格遵守以下分层：

| 状态类别     | 存放位置                        | 适用范围                                                              |
| ------------ | ------------------------------- | --------------------------------------------------------------------- |
| 应用全局状态 | `src/stores/`                   | 用户设置、主题模式、界面语言、界面密度、动效/材质开关、应用级启动状态 |
| 模块状态     | `src/modules/<name>/stores/`    | 筛选条件、当前选中项、模块工作区标签页、视图交互状态                  |
| 局部组件状态 | React `useState` / `useReducer` | 弹窗开关、表单临时输入、展开收起等局部 UI 状态                        |

禁止事项：

- 禁止将全应用所有业务数据塞进单一巨型 Store。
- 禁止将高频监控流、海量日志、截图/视频原始二进制无限存入全局 Store。
- 原生系统状态以 Rust 后端为唯一可信来源，前端严禁伪造系统运行状态。
