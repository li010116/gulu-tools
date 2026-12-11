# Design Token 完整规格

所有变量统一定义于 `src/design-system/styles/`，并通过 `src/styles/globals.css` 中的 Tailwind CSS 4 `@theme inline` 桥接至 Tailwind 工具类、`coss ui` 与 `Devl` 组件。**业务与组件代码中禁止硬编码主题色、随机圆角或无规范 `z-index`。**

## 1. Color System（OKLCH 感知均匀色板）

### 品牌与强调色

| Token                | CSS 变量                   | Light                         | Dark                         | 用途                           |
| -------------------- | -------------------------- | ----------------------------- | ---------------------------- | ------------------------------ |
| `brand.primary`      | `--dt-brand-primary`       | `oklch(0.50 0.165 248)`       | `oklch(0.60 0.16 246)`       | 主操作按钮、主激活态、关键高亮 |
| `brand.primaryHover` | `--dt-brand-primary-hover` | `oklch(0.45 0.175 248)`       | `oklch(0.65 0.16 245)`       | 主操作悬停态                   |
| `brand.primarySoft`  | `--dt-brand-primary-soft`  | `oklch(0.50 0.165 248 / 10%)` | `oklch(0.62 0.16 246 / 16%)` | 表格/列表选中底色              |
| `brand.accent`       | `--dt-brand-accent`        | `oklch(0.54 0.115 196)`       | `oklch(0.69 0.115 196)`      | 次级技术强调与链路辅助色       |

### 四层阶梯表面（Slate-Zinc）

- `--dt-surface-canvas`：应用底层背景画布（Light `oklch(0.968 0.004 252)` / Dark `oklch(0.155 0.010 255)`）
- `--dt-surface-subtle`：侧边栏、表头、分组底栏
- `--dt-surface-base`：默认面板与卡片表面
- `--dt-surface-elevated`：下拉菜单、Tooltip、Dialog 等浮层表面
- `--dt-surface-input`：表单输入表面

### 语义状态色

统一包含基础色、前景色 (`-fg`) 与浅底纹 (`-soft`)，必须与 Lucide 图标及文字联合展示：

- `--dt-status-success`（Emerald Signal）
- `--dt-status-warning`（Amber Ochre）
- `--dt-status-danger`（Crimson Coral）
- `--dt-status-info`（Cobalt Info）

### 高对比度适配

通过 `[data-contrast="high"]` 及系统 `@media (prefers-contrast: more)` 自动增强：

- 焦点环宽度由 `2px` 提升至 `3px`
- 边框与输入框描边可见度显著增强，次级文字明度对比拉升
- 半透明毛玻璃表面自动切换为纯色实底

## 2. Typography System

- **无衬线正文**：`Segoe UI Variable Text`, `Segoe UI`, `Microsoft YaHei UI`, `system-ui`
- **标题字体**：`Segoe UI Variable Display`, `Segoe UI`, `Microsoft YaHei UI`, `system-ui`
- **等宽代码/数据**：`Cascadia Code`, `Cascadia Mono`, `JetBrains Mono`, `Consolas`, `monospace`（默认 `font-variant-numeric: tabular-nums`）

字阶：`display (24px)` · `title (18px)` · `section (15px)` · `body (随密度 12.5–14.5px)` · `caption (随密度 11.5–13px)` · `micro (11px)` · `mono (12.5px)`。

## 3. Spacing、Radius、Border、Elevation 与 Z-index

- **Spacing**：4px 基准 + 桌面微步进（`2, 4, 6, 8, 10, 12, 16, 20, 24, 32, 40, 48 px`）。
- **Radius**：`xs: 4px` · `sm: 6px` · `md: 8px` · `lg: 10px` · `xl: 12px` · `full: 9999px`。
- **Border**：`--dt-border-subtle` / `--dt-border-default` / `--dt-border-strong` / `--dt-border-input` / `--dt-border-specular` / `--dt-focus-ring`。
- **Elevation（5 级）**：`L0 base (none)` · `L1 surface (xs)` · `L2 raised (sm)` · `L3 overlay (md)` · `L4 modal (lg)`。
- **Z-index**：`base: 0` · `sticky: 10` · `header: 20` · `floating: 30` · `popover: 40` · `modal: 50` · `toast: 60` · `tooltip: 70`。

## 4. Density Tokens（三档密度变量体系）

通过 `[data-density="compact" | "standard" | "comfortable"]` 统一控制，完整 7 大维度变量与专业组件适配契约见 [`density-system.md`](./density-system.md)：

| 维度                  | Compact  | Standard（默认） | Comfortable |
| --------------------- | -------- | ---------------- | ----------- |
| `--dt-control-h-xs`   | `24px`   | `26px`           | `30px`      |
| `--dt-control-h-sm`   | `26px`   | `28px`           | `34px`      |
| `--dt-control-h-md`   | `28px`   | `32px`           | `38px`      |
| `--dt-control-h-lg`   | `34px`   | `38px`           | `44px`      |
| `--dt-table-header-h` | `28px`   | `34px`           | `40px`      |
| `--dt-table-row-h`    | `30px`   | `38px`           | `46px`      |
| `--dt-table-cell-px`  | `10px`   | `12px`           | `16px`      |
| `--dt-nav-item-h`     | `28px`   | `34px`           | `40px`      |
| `--dt-tabs-h`         | `26px`   | `30px`           | `36px`      |
| `--dt-menu-item-h`    | `26px`   | `30px`           | `36px`      |
| `--dt-toolbar-h`      | `36px`   | `44px`           | `52px`      |
| `--dt-space-panel`    | `12px`   | `16px`           | `22px`      |
| `--dt-space-section`  | `12px`   | `18px`           | `26px`      |
| `--dt-font-size-body` | `12.5px` | `13.5px`         | `14.5px`    |

## 5. Icon、Motion 与 Component Tokens

- **Icon**：Lucide 静态图标默认线宽 `1.75`，尺寸档位 `xs(12) / sm(14) / md(16) / lg(20) / xl(24)`。
- **Motion**：`instant(80ms)` / `fast(140ms)` / `normal(200ms)` / `slow(280ms)`，缓动曲线 `cubic-bezier(0.2, 0, 0, 1)`，在 `prefers-reduced-motion: reduce` 下自动降至 `0.01ms`。
- **Component Tokens**：公共组件（`Button`、`Input`、`Select`、`Menu`、`Tabs`、`Card`、`Dialog`、`Table`、`Tooltip`、`Alert`）已统一消费 `--dt-control-h-*`、`--dt-table-row-h`、`--dt-space-panel`、`--dt-radius-*` 与 `--dt-z-*`。
