# 模块依赖与架构边界规范

## 1. 强制单向依赖方向

```text
App Shell / Layouts (src/app, src/layouts)
               ↓
Feature Modules (src/modules/*)
               ↓
Shared Components / Stores / Design System / i18n
               ↓
Shared Infrastructure (src/shared/ipc, errors, events, utils, types)
```

## 2. 九条依赖铁律

1. **公共组件零业务依赖**：`src/components/**` 不得导入任何 `src/modules/**`、`src/app/**`、`src/layouts/**` 或 `src/stores/**`。
2. **Design System 独立纯净**：`src/design-system/**` 不得依赖业务逻辑、业务模块或全局业务状态。
3. **Shared 层禁止反向依赖**：`src/shared/**` 与 `src/i18n/**` 不得反向导入业务模块、布局、应用壳层或全局 Store。
4. **严禁模块间循环依赖**：`modules/A` 与 `modules/B` 禁止互相直接引用内部实现。
5. **跨模块协作通过显式边界**：跨模块通信只允许通过对方模块 `index.ts` 公开接口、类型化事件（`src/shared/events`）或路由跳转实现。
6. **禁止跨模块偷窥内部 Store**：严禁直接导入并读写其他模块的 `modules/*/stores/*`。
7. **主题与设计变量统一收敛**：业务模块不得擅自覆写全局主题、CSS 变量或自行监听操作系统主题。
8. **拒绝过早抽象**：不得为了复用寥寥数行代码就引入复杂泛型基类或抽象工厂。
9. **稳定后再上提**：业务组件与逻辑仅在多个模块真实复用且接口稳定后，才提升至 `src/components/` 或 `src/shared/`。

## 3. 自动化静态守护

已在根目录 [eslint.config.js](../../eslint.config.js) 中通过 `no-restricted-imports` 强制执行：

- 禁止 `src/shared/ipc/**` 以外任何前端文件直接导入 `@tauri-apps/api/core` 的 `invoke`。
- 禁止 `src/shared/**`、`src/components/**`、`src/design-system/**`、`src/i18n/**` 导入 `@/modules/*`、`@/app/*`、`@/layouts/*`、`@/stores*`。
- 禁止 `src/stores/**` 导入 `@/modules/*`、`@/app/*`、`@/layouts/*`。
