# 国际化与多语言系统规范（Internationalization & Localization）

## 1. 架构总览与状态边界

国际化作为应用级公共基础设施，采用「**Rust 单一权威持久化与原生同步 + 前端全局 `useLocaleStore` / `I18nProvider` + 按需懒加载与 `Intl` 格式化层**」架构：

- **四层状态严格区分**：
  - `LanguageMode`（用户持久化模式）：`'system' | 'zh-CN' | 'zh-TW' | 'en-US'`。用户选择 `system` 时绝不覆写为固定语言码。
  - `SystemLocale`（操作系统首选语言）：由 Rust Windows 原生 `GetUserDefaultLocaleName` 与 WebView `navigator.languages` 联合识别的原始 BCP-47 标签。
  - `ResolvedLocale`（生效界面语言）：`'zh-CN' | 'zh-TW' | 'en-US'`，作为 i18next 翻译资源与 `<html lang>` 的最终语言。
  - `FormattingLocale`（区域格式语言）：用于 `Intl` 日期、时间、数字与货币格式化，逻辑上与 `ResolvedLocale` 解耦，为后续独立区域格式偏好预留能力（后端 `AppSettings.formattingLocale` 已预留）。

## 2. 支持语言与回退策略

- **首批正式支持**：`system`（跟随系统）、`zh-CN`（简体中文）、`zh-TW`（繁體中文）、`en-US`（English）。
- **未来扩展预留**：已在 `src/i18n/config.ts` 中登记 `ja-JP`、`ko-KR`、`de-DE`、`fr-FR`、`es-ES`、`ru-RU` 及 RTL 方向解析（`resolveTextDirection`），当前阶段不提前生成未完成语言包。
- **语言识别与回退规则**：
  - `zh-CN` / `zh-Hans*` / `zh-SG` → `zh-CN`
  - `zh-TW` / `zh-Hant*` / `zh-HK` / `zh-MO` → `zh-TW`
  - `en-US` / `en-GB` / `en-*` → `en-US`
  - 不支持语言、非法标签、系统读取失败或资源加载失败 → **统一回退 `en-US`**。
- **重检时机**：因 Windows/Tauri 不提供内置 `LocaleChanged` 窗口事件，在应用启动、窗口重获焦点 (`focus`)、可见性恢复 (`visibilitychange`) 及 WebView `languagechange` 事件触发时重新检测并同步，绝不虚构不存在的系统监听 API。

## 3. 语言设置持久化与防闪烁

- **权威存储**：复用 Rust `src-tauri/src/storage/settings` 的原子 `<app_config_dir>/settings.json`（与主题配置共享同一文件，通过 `update_settings` 合并写入且具备单字段损坏容错回退，避免覆盖兄弟字段）。
- **首屏防闪烁**：`index.html` `<head>` 同步脚本读取只读首屏缓存 `desktop-tools.locale.mode` 预设定 `<html lang dir>`；核心回退包（`en-US`/`zh-CN` 的 `common`、`navigation`、`errors`）随入口就绪，杜绝白屏或明显闪烁。
- **失败容错**：动态按需加载失败时记录结构化 `AppError` 并保留当前可用/回退语言，绝不导致应用白屏。

## 4. Namespace 管理与翻译键规范

目录位于 `src/i18n/locales/{zh-CN,zh-TW,en-US}/`，按模块拆分并按需懒加载：

- 已启用基础 namespace：`common`、`navigation`、`settings`、`errors`、`theme`、`designSystem`。
- 后续业务模块独立 namespace（按对应任务逐步创建，不提前建空文件）：`process`、`monitor`、`frp`、`api`、`clipboard`、`launcher`、`capture`。
- 翻译键强制规则：
  1. 语义分层命名（如 `common.actions.save`、`settings.language.title`），**禁止使用完整中文句子作为键名**。
  2. **禁止在业务或 UI 组件中硬编码面向用户的文案**，禁止字符串拼接完整句子。
  3. 动态参数使用 i18next 安全插值（`{{count}}`、`{{resolved}}`），严禁将未转义 HTML 注入翻译文案。
  4. 遵循 CLDR 复数规则：英语提供 `_one` / `_other`，简繁中文提供 `_other`，不机械要求无复数区别的语言写冗余后缀。
  5. 专业术语严格遵循 [glossary.md](./glossary.md)。

## 5. 区域格式化体系（`src/i18n/formatters/`）

基于浏览器原生 `Intl` API 封装，**仅负责显示格式化，绝不改动原始数值与精度**：

- **数字与货币**（`number.ts`）：`formatNumber`、`formatPercent`、`formatCompactNumber`、`formatCurrency`
- **日期与时间**（`dateTime.ts`）：`formatDateTime`、`formatFullDate`、`formatShortDate`、`formatTime`（支持 12h/24h）、`formatTimestamp`、`getCurrentTimeZone`、`formatRelativeTime`、`formatDuration`
- **文件大小与网络速率**（`units.ts`）：
  - `formatFileSize` 严格区分 **二进制 IEC（1024：`KiB / MiB / GiB / TiB`）** 与 **十进制 SI（1000：`KB / MB / GB / TB`）**。
  - `formatNetworkRate` 严格区分 **字节速率（`B/s · KB/s · MB/s · GB/s`）** 与 **比特速率（`bps · Kbps · Mbps · Gbps`）**，严禁混淆 bit 与 byte。
- **专业监控指标**（`metrics.ts`）：`formatCpuUsage`、`formatMemoryUsage`、`formatLatencyMs`、`formatPacketLoss`、`formatRequestDuration`、`formatUptime`。

## 6. 跨窗口同步、原生壳层与第三方适配

- **跨窗口同步**：Rust `core::locale` 维护单调 `revision` 并广播 `app:language-changed`；前端 `I18nProvider` 拒绝 `revision <= current` 乱序事件与自广播回环，并通过加载序号 `activeLocaleSequence` 确保快速连切时以最新选择为准；窗口卸载时完整释放所有监听。浏览器预览自动降级为 `BroadcastChannel` + `storage` 同步。
- **Rust 后端边界与原生本地化**：普通 IPC 错误仅返回稳定错误码与参数交由前端翻译；Rust 侧仅在 `core/locale/native_chrome.rs` 维护原生窗口标题与预留托盘/通知基础文案，并在切换语言时自动更新全部已打开窗口标题。Windows 系统自带按钮与系统文件对话框仍遵循操作系统语言，不强行篡改 OS 全局设置。
- **第三方组件适配**（`src/i18n/adapters/`）：当前基础组件（`Dialog` 关闭标签、`Spinner` 加载标签）已接入实时国际化；后续专业组件（Monaco、ECharts、TanStack Table、Jiggicons、xterm.js、DatePicker）通过 `registerLocaleAdapter` 与 `resolveReservedLocaleAdapters` 接入（不支持热切者如 Monaco 采用局部重初始化并保留编辑内容）。

## 7. 翻译完整性检查与新增语言步骤

### 自动化检查脚本

```powershell
pnpm i18n:check
```

该脚本（[scripts/check-i18n.mjs](../../scripts/check-i18n.mjs)）已接入 `pnpm check`，自动校验：JSON 有效性、namespace 一致性、非法键名、空译文、已废弃键、CLDR 复数合法性与跨语言逻辑键对齐、插值参数一致性、以及 `.tsx` 中用户可见硬编码中文静态扫描。

### 新增一门语言的标准步骤

1. 在 `src/i18n/config.ts` 中向 `SUPPORTED_LOCALES` 与 `LOCALE_REGISTRY` 注册新语言（含 `dir` 与 `defaultFormattingLocale`）。
2. 在 `src/i18n/locales/<locale>/` 下补齐全部 namespace JSON，并向 `src/i18n/loader.ts` 注册动态 `import()` 加载器。
3. 在 `src/i18n/resolver.ts` 与 Rust `src-tauri/src/storage/settings/mod.rs` / `src-tauri/src/core/locale/` 补充语言标签解析与原生标题映射。
4. 更新 `scripts/check-i18n.mjs` 的 `SUPPORTED_LOCALES` 并运行 `pnpm check` 与 `cargo test` 通过全量验证。
