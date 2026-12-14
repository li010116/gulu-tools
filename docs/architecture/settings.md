# 全局设置中心架构与开发规范（TASK-012）

> 本文档定义 **Desktop Tools** 全局设置中心（Settings Center）的配置架构、注册协议、依赖管理、持久化与迁移、导入导出校验、跨窗口同步以及后续业务模块接入规范。所有后续业务模块（TASK-015+）必须接入本系统，严禁各自新建重复的配置持久化与设置页面。

## 1. 架构概览与单一数据源原则

Settings Center 严格遵循关注点分离（SoC）：**设置中心负责注册、校验、搜索、备份迁移与调度同步；各基础系统负责执行具体行为**。

- **Rust 权威持久化（`src-tauri/src/storage/settings/mod.rs`）**：所有非敏感配置统一原子写入 `<app_config_dir>/settings.json`（临时文件 + `rename`），当前 Schema 版本为 `CURRENT_SETTINGS_SCHEMA_VERSION = 2`。损坏字段或非法值经 lossy 反序列化自动回退安全默认值，绝不破坏同级合法字段。
- **Rust 调度与存储运维（`src-tauri/src/core/settings/mod.rs`）**：通过 `SettingsManagerState` 维护权威快照与单调递增 `revision`，经 `app:settings-changed` 事件跨窗口广播；当触发分类/全量重置或配置导入时，联动调用 `ThemeManagerState`、`LocaleManagerState`、`DensityManagerState`、`EffectsManagerState`、`LayoutManagerState` 与 `WindowManagerState` 的 `sync_from_settings`，保证全应用状态原子一致。
- **前端状态与文档应用（`src/stores/useSettingsStore.ts` + `src/app/providers/SettingsProvider.tsx`）**：提供即时更新、浏览器降级镜像、多窗口 `BroadcastChannel` 同步，并将强调色（`--dt-brand-primary` 等）、字体栈、文字缩放（`--dt-user-font-scale`）与增强焦点（`[data-enhanced-focus='true']`）应用到文档根节点。

## 2. 设置域与配置键命名

| 域 / 分类        | 存储字段 / 状态来源                          | 说明                                                  |
| ---------------- | -------------------------------------------- | ----------------------------------------------------- |
| `general`        | `AppSettings.general`                        | 默认启动路由、恢复上次工作区、历史记录与启动窗口恢复  |
| `appearance`     | `theme_mode` / `density_mode` / `appearance` | 主题模式、强调色（预设或 `#RRGGBB`）、密度与字体排版  |
| `locale`         | `language_mode` / `locale_format`            | 界面语言、日期/时间格式、IEC/SI 文件单位、bps/Bps     |
| `effects`        | `AppSettings.effects`                        | 动效强度、页面/数据动效、图标样式、玻璃与 Shader 质量 |
| `window`         | `window_placement` / `layout`                | 窗口置顶、Windows DWM 原生材质、侧边栏/面板默认布局   |
| `accessibility`  | `AppSettings.accessibility`                  | 对比度偏好、减少动态效果、3px 增强键盘焦点轮廓        |
| `performance`    | `effects.lowPerformanceMode` 等              | 低资源 preset、隐藏窗口暂停与真实运行时态读数         |
| `privacy`        | 本地优先声明 + 历史清理                      | 明确非敏感与凭据边界（Token/Key 交由系统凭据存储）    |
| `storage`        | Rust `app.path()` 解析                       | 仅允许只读统计与清理 `cache`/`logs` 可再生目录        |
| `advanced`       | `developer.diagnosticLogLevel` + 导入导出    | 实时日志过滤、版本化配置导出/预览校验导入、分类重置   |
| `developer`      | `AppSettings.developer`                      | 开发者视图开关（生产环境绝不授予额外 OS/Shell 权限）  |
| `moduleSettings` | `AppSettings.module_settings`                | 业务模块命名空间配置字典，自动剥离敏感字段            |

## 3. 新业务模块设置接入协议

后续业务模块通过 `src/modules/settings/registry/settingsRegistry.ts` 导出的 `registerModuleSettings(contribution)` 注册设置项：

1. 每个设置项通过 `SettingDescriptor` 声明唯一键（如 `process.refreshIntervalMs`）、所属分类、i18n 标题/说明键、搜索关键词、`applyMode`（`instant | confirm | restart`）、`exportable` 与 `sensitive` 标记。
2. 模块配置读写统一经 `useSettingsStore.getState().updateModuleConfig(moduleId, value)` 写入 `moduleSettings[moduleId]`；Rust 端与前端均强制执行 `is_sensitive_key` 递归过滤，禁止在普通设置中保存 Token、密码或 API Key。
3. 尚未实现的功能（如 `TASK-013` 托盘/全局快捷键/通知、`TASK-015+` 业务模块）必须标记 `reservedForTask` 或 `implemented: false`，严禁渲染可交互的虚假开关。

## 4. 安全边界与导入导出校验

- **导出（`build_sanitized_export_bundle`）**：生成包含 `format: "desktop-tools.settings-bundle"`、`schemaVersion`、`appVersion` 与 `excludedFields` 的 JSON 文件，自动剥离 `lastVisitedRoute`、`mainBounds`、`utilityBounds` 及任意敏感键值；在桌面端经 Rust 封装的 Windows 原生保存对话框（`platform/windows/dialog`）写入用户选定文件。
- **导入（`parse_and_validate_import_bundle` + `settings_apply_import_bundle`）**：先校验体积上限（2 MiB）、格式标识与 Schema 版本，对旧版（v1）执行无损迁移并生成 `ImportPreviewResult` 供用户确认 `merge` / `replace`，写入失败时自动回滚至修改前配置。
- **存储清理守卫**：`settings_open_storage_dir` 与 `settings_clear_storage_dir` 仅接受枚举 `StorageDirKind`（禁止前端传入任意路径），且清理操作严格限定于 `cache` 与 `logs` 目录。
