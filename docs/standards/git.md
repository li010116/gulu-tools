# Git 与版本管理规范

## 1. 提交信息规范（Conventional Commits）

采用 `<type>(<scope>): <subject>` 格式，说明简洁明确：

| Type       | 说明                                 |
| ---------- | ------------------------------------ |
| `feat`     | 新增功能或模块能力                   |
| `fix`      | 修复缺陷                             |
| `refactor` | 不改变外部行为的代码重构             |
| `style`    | 仅影响代码格式、空白或样式细节的改动 |
| `perf`     | 性能优化                             |
| `test`     | 新增或完善测试                       |
| `docs`     | 文档与项目规范更新                   |
| `build`    | 构建系统、打包或依赖调整             |
| `chore`    | 工程配置、脚本及日常维护             |

示例：

- `chore(arch): establish modular monolith boundaries and unified error model`
- `feat(process): add read-only process and port inspection ipc`
- `docs(standards): document ipc error codes and module dependency rules`

## 2. 变更与安全操作规范

- 每个任务或单模块保持清晰的提交边界，不把无关重构与业务特性混杂在同一提交中。
- 严禁未经用户明确授权执行 `git push`、`git reset --hard`、强制覆写历史或删除分支等破坏性 Git 操作。
- 锁文件（`pnpm-lock.yaml`、`src-tauri/Cargo.lock`）随依赖变更同步提交，确保构建可复现。
