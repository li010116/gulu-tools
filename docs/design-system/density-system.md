# 全局界面密度系统规范（Density System）

> 本文档记录 Desktop Tools 全局界面密度系统的设计原则、Token 规格、状态管理、跨窗口同步、组件适配优先级、专业组件契约及无障碍与高 DPI 规范。

## 1. 三种密度的设计原则

本应用通过 **CSS Variables + 根属性 `[data-density]`** 实现三档界面密度，**严禁**使用 CSS `transform: scale()`、修改 WebView Zoom 或粗暴缩放 `html` 根字号。三档尺寸采用非线性桌面人机工程学调校，而非机械等比缩放：

| 模式                        | 定位与适用场景                                                                 | 核心设计目标                                                                                                     |
| --------------------------- | ------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------- |
| **Compact（紧凑）**         | 端口及进程管理、系统及网络监控、FRP 代理列表、API 调试、实时日志流、小尺寸窗口 | 提高单位视口信息承载量、压缩冗余留白，同时严格保留文字清晰度、焦点环辨识度与 WCAG 2.2 AA 最小交互热区（`≥24px`） |
| **Standard（标准 · 默认）** | 日常桌面工具综合场景、开发与调试默认态                                         | 平衡信息密度与长期阅读舒适度，呈现成熟、克制的 Windows 原生专业工具质感                                          |
| **Comfortable（宽松）**     | 大尺寸高分屏、偏好宽松阅读空间的用户、内容与图像预览                           | 增大控件点击空间与呼吸感，保持层级清晰，避免大段无意义空白                                                       |

---

## 2. Density Token 完整矩阵（7 大维度）

全部 CSS 变量集中维护于 `src/design-system/styles/density.css`，对应 TypeScript 规格与像素数值表维护于 `src/design-system/density/densityTokens.ts`：

### 2.1 Typography（字体与行高）

| CSS 变量                   | Compact                 | Standard（默认）        | Comfortable             |
| -------------------------- | ----------------------- | ----------------------- | ----------------------- |
| `--dt-font-size-body`      | `12.5px` (`0.78125rem`) | `13.5px` (`0.84375rem`) | `14.5px` (`0.90625rem`) |
| `--dt-font-size-secondary` | `12px` (`0.75rem`)      | `13px` (`0.8125rem`)    | `14px` (`0.875rem`)     |
| `--dt-font-size-table`     | `12px` (`0.75rem`)      | `13px` (`0.8125rem`)    | `14px` (`0.875rem`)     |
| `--dt-font-size-caption`   | `11.5px` (`0.71875rem`) | `12px` (`0.75rem`)      | `13px` (`0.8125rem`)    |
| `--dt-font-size-label`     | `11px` (`0.6875rem`)    | `12px` (`0.75rem`)      | `12.5px` (`0.78125rem`) |
| `--dt-font-size-mono`      | `11.5px` (`0.71875rem`) | `12.5px` (`0.78125rem`) | `13.5px` (`0.84375rem`) |
| `--dt-line-height-body`    | `1.4`                   | `1.5`                   | `1.58`                  |
| `--dt-line-height-tight`   | `1.25`                  | `1.32`                  | `1.38`                  |

### 2.2 Controls（交互控件尺寸与内边距）

| CSS 变量                                 | Compact                         | Standard              | Comfortable            |
| ---------------------------------------- | ------------------------------- | --------------------- | ---------------------- |
| `--dt-control-h-xs`                      | `24px`（WCAG 底线）             | `26px`                | `30px`                 |
| `--dt-control-h-sm`                      | `26px`                          | `28px`                | `34px`                 |
| `--dt-control-h-md`                      | `28px`                          | `32px`                | `38px`                 |
| `--dt-control-h-lg`                      | `34px`                          | `38px`                | `44px`                 |
| `--dt-control-h-xl`                      | `38px`                          | `42px`                | `48px`                 |
| `--dt-control-px-xs / sm / md / lg`      | `6 / 8 / 10 / 12 px`            | `8 / 10 / 12 / 14 px` | `10 / 12 / 16 / 18 px` |
| `--dt-control-py-sm / md`                | `3 / 4 px`                      | `4 / 6 px`            | `6 / 8 px`             |
| `--dt-checkbox-size` / `--dt-radio-size` | `14px`（含 ≥24px 透明点击热区） | `16px`                | `18px`                 |
| `--dt-switch-w` × `--dt-switch-h`        | `28 × 16 px`                    | `32 × 18 px`          | `38 × 22 px`           |

### 2.3 Layout、Navigation、Data Display、Floating UI 与 Professional Components

| 维度                     | 关键 CSS 变量                                                                                                                                    | Compact                              | Standard                              | Comfortable                           |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------ | ------------------------------------- | ------------------------------------- |
| **Layout**               | `--dt-space-page` / `panel` / `section`                                                                                                          | `14 / 12 / 12 px`                    | `20 / 16 / 18 px`                     | `28 / 22 / 26 px`                     |
| **Layout**               | `--dt-space-form-gap` / `card-gap` / `toolbar-gap` / `group-gap` / `inline`                                                                      | `8 / 10 / 6 / 14 / 6 px`             | `12 / 14 / 8 / 20 / 10 px`            | `16 / 20 / 12 / 28 / 12 px`           |
| **Navigation**           | `--dt-nav-item-h` / `tabs-h` / `menu-item-h` / `toolbar-h`                                                                                       | `28 / 26 / 26 / 36 px`               | `34 / 30 / 30 / 44 px`                | `40 / 36 / 36 / 52 px`                |
| **Navigation**           | `--dt-nav-item-gap` / `nav-icon-size` / `breadcrumb-gap`                                                                                         | `2 / 14 / 4 px`                      | `4 / 16 / 6 px`                       | `6 / 18 / 8 px`                       |
| **Data Display**         | `--dt-table-header-h` / `table-row-h` / `cell-px` / `cell-py`                                                                                    | `28 / 30 / 10 / 4 px`                | `34 / 38 / 12 / 6 px`                 | `40 / 46 / 16 / 10 px`                |
| **Data Display**         | `--dt-list-item-h` / `tree-node-h` / `inspector-row-h` / `badge-h`                                                                               | `28 / 24 / 26 / 18 px`               | `36 / 30 / 32 / 20 px`                | `44 / 36 / 38 / 24 px`                |
| **Floating UI**          | `--dt-tooltip-px` / `py` · `popover-padding` · `dialog-padding` · `floating-toolbar-h`                                                           | `6/3 · 10 · 14 · 32 px`              | `8/4 · 14 · 20 · 38 px`               | `10/6 · 18 · 26 · 44 px`              |
| **Professional（预留）** | `--dt-editor-font-size` / `editor-line-height` / `log-line-height` / `chart-padding` / `chart-legend-gap` / `kpi-card-padding` / `virtual-row-h` | `12 / 18 / 18 / 10 / 8 / 10 / 30 px` | `13 / 20 / 21 / 14 / 12 / 14 / 38 px` | `14 / 22 / 25 / 20 / 16 / 20 / 46 px` |

---

## 3. 全局状态管理与持久化机制

密度系统完全复用现有应用设置架构，不另起炉灶：

1. **权威持久化来源（Rust）**：`src-tauri/src/storage/settings/mod.rs` 中的 `AppSettings.density_mode`（默认 `Standard`），通过 `update_settings` 原子写临时文件再重命名，避免半写文件或覆盖同级 `themeMode`/`languageMode` 字段。若磁盘配置文件损坏或 `densityMode` 值非法，自动按字段容错回退至 `Standard`。
2. **Rust 权威管理器与 IPC**：`src-tauri/src/core/density/mod.rs` 维护全局 `DensityManagerState` 与单调递增 `revision`，暴露类型化命令 `density_get_state`、`density_set_mode`、`density_reset_default`，通过 `src/shared/ipc/density.ts` 统一封装调用。
3. **前端单一状态入口**：`src/stores/useDensityStore.ts` + `src/app/providers/DensityProvider.tsx`（挂载于 `AppProviders`）。
4. **启动防尺寸跳动**：`index.html` 内联首屏脚本在 React 挂载前同步读取 `localStorage['desktop-tools.density.mode']`（仅作预绘镜像，非权威来源）并写入 `<html data-density="...">`，启动后由 `DensityProvider` 向 Rust 权威状态对账。
5. **零重挂载性能原则**：普通页面与 UI 组件**不得**逐个订阅 `useDensityStore`；密度变化只修改根节点 `data-density`，所有 CSS 变量即时生效且不卸载 React 子树，完整保留表单输入、滚动位置与编辑器内容。仅在用户主动切换且未开启 Reduced Motion 时短暂启用 160ms 的 `data-density-transition="active"` 轻量过渡。

---

## 4. 组件适配方式与 `size` 属性优先级

### 4.1 公共组件分层与适配

- 已安装的 coss ui 基础组件（`Button`、`Input`、`Select`、`Menu`、`Tabs`、`SegmentedControl`、`Badge`、`Checkbox`、`RadioGroup`、`Switch`、`Tooltip`、`Dialog`、`Card`、`Table`、`Alert`）全部直接消费 Density CSS Variables，**禁止**为三档密度复制三套组件源码。
- Portal 浮层（`Dialog`、`Select`、`Menu`、`Tooltip`）默认挂载在 `document.body`，自动继承 `<html data-density>`；当渲染在局部覆盖密度作用域内时，传入 `portalProps={{ container: scopeEl }}` 即可精确继承局部密度。
- 公共受控设置组件位于 `src/components/settings/`：`DensitySelector`、`DensityToggle`、`DensityPreview`、`DensitySettingsSection`。

### 4.2 `size` 属性与全局密度的优先级规则

- **默认（未指定 `size` 或 `size="default"`）**：严格跟随当前全局/局部密度档位（例如 `Button` 高度绑定 `--dt-control-h-md`、`Tabs` 绑定 `--dt-tabs-h`）。
- **显式指定 `size="xs" | "sm" | "lg" | "xl"`**：显式 `size` 优先决定该控件在页面视觉层级中的相对规格，同时其具体像素值仍映射至当前密度的对应步阶 Token（如 `Button size="sm"` 在 Compact / Standard / Comfortable 下分别为 `26px / 28px / 34px`），确保局部层次可控且整体比例协调，并不破坏 WCAG 2.2 AA 最小点击目标。

---

## 5. 局部密度覆盖与固定几何隔离机制

对于截图覆盖层、录屏框选区域等依赖物理像素坐标的特殊窗口，或需要保持固定紧凑高度的工具条，使用 `getScopedDensityAttributes(mode, locked)` 在容器根部显式声明 `data-density`（及 `data-density-locked="true"`）：

```tsx
import { getScopedDensityAttributes } from '@/design-system/density';

<div {...getScopedDensityAttributes('compact', true)}>
  {/* 此区域及指定 container 的 Portal 始终锁定 Compact，不受全局切换影响 */}
</div>;
```

---

## 6. 跨窗口同步机制

- **Tauri 原生窗口**：任一窗口调用 `density_set_mode` 或 `density_reset_default` 后，Rust 更新持久化并广播 `app:density-changed`（含 `mode`、`revision`、`originWindow`）。所有窗口的 `DensityProvider` 监听该事件；新建独立窗口启动时调用 `density_get_state` 自动继承最新密度。
- **防乱序与防循环**：前端严格校验 `payload.revision <= current.revision` 拒绝旧版本乱序覆盖，校验 `originWindow === currentWindowLabel` 避免自我回放循环；窗口卸载时完整清理 `unlisten` 与事件监听。
- **浏览器预览环境**：自动降级使用 `BroadcastChannel('desktop-tools.density.sync')` + `storage` 事件实现同源跨标签页双向同步。

---

## 7. 专业组件密度适配契约（预留）

后续按需引入的重型专业组件通过 `registerDensityAdapter` 与 `resolveReservedDensityAdapters` 响应全局密度，无需强制整棵子树重新渲染：

- **数据表格 & 虚拟列表（TanStack Table / Virtual）**：消费 `dataTable.rowHeightPx`、`headerHeightPx`、`virtualOverscan`；当 `onDensityChange` 触发时（`remeasureRequired: true`），调用 `virtualizer.measure()` 重新测量行高，避免内容重叠或滚动漂移。
- **图表（ECharts）**：消费 `echarts.containerPaddingPx`、`legendItemGapPx`、`titleMarginBottomPx`、`kpiCardPaddingPx` 与 `tooltipPaddingPx`，**仅调整外围标题/图例/面板间距，严禁粗暴压缩坐标绘图区**。
- **代码编辑器（Monaco Editor）**：消费 `monacoEditor.toolbarHeightPx`、`tabBarHeightPx` 与默认 `fontSizePx`/`lineHeightPx`；若用户配置了独立编辑器字号，传入 `monacoUserFontSizePx`，系统**绝不强制覆盖个人编辑器字号偏好**。
- **日志查看器**：消费 `logViewer.lineHeightPx`、`fontSize`（等宽字体）、`virtualItemHeightPx` 与 `badgeHeight`，配合虚拟列表承载高频日志流。

---

## 8. Windows 高 DPI、多语言与无障碍要求

- **DPI 独立性**：界面密度与 Windows 系统缩放比例（100% / 125% / 150% / 200%）完全解耦；切换 Compact 绝不改变操作系统或 WebView 缩放。
- **多语言兼容**：所有按钮、导航项与表格列均允许文本按中文/繁体中文/英文自然伸缩；中文正文字号在 Compact 下保留 `12.5px` 与 `1.4` 行高防止汉字上下裁切。
- **WCAG 2.2 AA 无障碍**：
  - 即使在 Compact 模式下，交互按钮最小高度不低于 `24px`（`--dt-control-h-xs: 24px`）。
  - 视觉尺寸较小的 `Checkbox`（14px）、`Radio`（14px）与 `Switch`（16px）均通过透明伪元素扩展点击热区至 `≥24px`，将视觉精致度与可点击区域解耦。
  - 与高对比度（`[data-contrast="high"]`）、Windows `forced-colors` 及 Reduced Motion 完全兼容。

---

## 9. 新组件与业务模块接入清单

开发任何新组件或业务模块时，请遵循以下最低清单：

1. 使用 `--dt-control-h-*`、`--dt-control-px-*`、`--dt-space-panel`、`--dt-space-form-gap`、`--dt-table-*`、`--dt-font-size-*` 等 Density Token，不写死固定像素高度与固定内边距。
2. 数据类表格、列表与属性面板分别消费 `--dt-table-row-h`、`--dt-list-item-h`、`--dt-inspector-row-h` 并开启 `.dt-tabular`。
3. 如使用虚拟滚动、Canvas 图表或代码编辑器，通过 `registerDensityAdapter` 在 `useEffect` 中订阅并记得返回清理函数。
4. 在 Compact / Standard / Comfortable × Light / Dark × 三语环境下目视核验无截断、无重叠、焦点环完整。
