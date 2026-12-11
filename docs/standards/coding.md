# 编码与命名规范

## 1. TypeScript / React 规范

- **严格类型**：始终启用 TypeScript Strict Mode（含 `noUnusedLocals`、`noUnusedParameters`、`noUncheckedIndexedAccess`、`noImplicitOverride`），禁止用 `any` 或无理由 `@ts-ignore` 绕过类型检查。
- **命名约定**：
  - React 组件：`PascalCase`，文件名 `PascalCase.tsx`（例如 `AppErrorBoundary.tsx`）
  - 自定义 Hook：`use` 开头 `camelCase`，文件名 `useFeature.ts`（例如 `useAppBootstrapStore.ts`）
  - 普通函数与变量：`camelCase`
  - 类型与接口：`PascalCase`
  - 常量：`UPPER_SNAKE_CASE`
  - 普通目录：`kebab-case`（例如 `data-display/`、`design-system/`）
- **组件与逻辑分离**：页面组件负责布局组装与事件衔接，复杂业务流沉淀至 `hooks/` 或 `services/`，避免巨型单文件。

## 2. Rust 规范

- **命名约定**：
  - 模块、文件与函数：`snake_case`
  - `struct`、`enum`、`trait`：`PascalCase`
  - 常量：`UPPER_SNAKE_CASE`
  - 错误枚举与变体：体现明确业务语义，并映射至 `core::error::AppError`
  - 异步方法：遵守 Rust 与 Tokio 社区惯例
- **代码质量**：
  - 严格通过 `rustfmt` 与 `cargo clippy --all-targets -- -D warnings`。
  - 禁止在生产路径中滥用 `.unwrap()` / `.expect()`，统一使用 `?` 传播结构化错误。

## 3. 反模式约束

- 禁止创建无明确业务语义的万能目录或巨型工具类（如大杂烩 `Manager`、`Helper`、`Common`、`Utils`）。
- 遵循 **KISS / YAGNI / DRY**：不为假设中的未来场景提前设计复杂抽象层，不为形式完整创建空壳 `Repository` / `Trait` / `Service`。
