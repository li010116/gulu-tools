# 全局主题系统规范（Theme System）

## 1. 主题架构与模块职责

全局主题系统作为整个应用的公共基础设施，采用「**Rust 单一权威持久化与跨窗口广播 + 前端单一全局 Zustand Store + 领域纯函数与适配器层**」的分层设计：

| 层次               | 代码路径                                                              | 职责                                                                                                                                                                                        |
| ------------------ | --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 后端持久化         | `src-tauri/src/storage/settings/mod.rs`                               | 将 `AppSettings { themeMode }` 原子写入 `<app_config_dir>/settings.json`（临时文件写完后 `rename`），缺失或损坏时自动回退 `system`                                                          |
| 后端状态与原生同步 | `src-tauri/src/core/theme/mod.rs`                                     | 持有单调递增 `revision` 的权威 `ThemeManagerState`，调用 Tauri 2 `window.set_theme(...)` 同步主窗口及全部独立浮窗原生标题栏，广播 `app:theme-changed` 事件                                  |
| 后端生命周期       | `src-tauri/src/core/lifecycle/mod.rs`                                 | 启动 `setup` 阶段即应用持久化原生窗口主题，并通过 `WindowEvent::ThemeChanged` 监听 OS 主题变化                                                                                              |
| 首屏防闪烁         | `index.html`                                                          | `<head>` 极简同步内联脚本读取只读首屏缓存 `desktop-tools.theme.mode` 与系统媒体查询，在 CSS/React 加载前 0ms 设置 `data-theme`、`.dark` 与初始背景色                                        |
| 领域与过渡层       | `src/design-system/themes/`                                           | `themeContract.ts`（三态与无障碍优先级纯函数）、`themeDom.ts`（DOM 原子更新）、`themeTransition.ts`（高 DPI 百分比径向 View Transition + 降级）、`themeAdapters.ts`（第三方组件适配注册表） |
| 全局状态与同步     | `src/stores/useThemeStore.ts` + `src/app/providers/ThemeProvider.tsx` | 唯一前端主题状态源；监听 OS 主题/高对比度/`forced-colors`/Reduced Motion/休眠恢复及跨窗口事件，组件卸载自动清理全部监听                                                                     |
| 公共切换组件       | `src/components/settings/`                                            | 纯受控 `ThemeToggle`（工具栏快捷切换）、`ThemeSelector`（设置页三态分段选择器）、`ThemePreview`（基于 Devl 模式的真实 Token 预览卡片）                                                      |

## 2. 主题状态定义（严格区分三层）

- **`ThemeMode`（用户选择模式）**：`'light' | 'dark' | 'system'`。唯一持久化字段；系统主题变化时**绝不覆盖**用户保存的 `mode`。
- **`SystemTheme`（当前系统主题）**：`'light' | 'dark'`。由 Windows OS `WindowEvent::ThemeChanged` 与浏览器 `matchMedia('(prefers-color-scheme: dark)')` 实时同步。
- **`ResolvedTheme`（最终生效主题）**：`'light' | 'dark'`。当 `mode === 'system'` 时等于 `systemTheme`，否则等于 `mode`。

## 3. 主题持久化与防白屏闪烁

1. **单一权威持久化**：桌面端所有主题写入均通过 `theme_set_mode` IPC 交由 Rust 原子持久化至 `<app_config_dir>/settings.json`，杜绝多窗口互相覆盖。
2. **首屏防闪烁镜像**：前端同步写入只读镜像 `localStorage['desktop-tools.theme.mode']`，供 `index.html` 在 WebView 首帧绘制前即时生效；应用挂载后由 Rust 权威配置对账覆盖。
3. **损坏自愈**：配置文件缺失、JSON 损坏或含非法值时，前后端均安全回退为 `system`。

## 4. 跨窗口同步与原生窗口同步

- **单调版本号防乱序**：Rust `ThemeManagerState` 维护单调递增 `revision: u64`；每次真实变更递增并随 `app:theme-changed` 广播。前端收到远程事件时若 `payload.revision <= state.revision` 直接丢弃，杜绝旧事件覆盖新状态。
- **防循环广播**：事件载荷包含 `originWindow`；接收窗口仅更新本地状态与 DOM，绝不二次回写 `theme_set_mode`。
- **新建窗口自动对齐**：通过 `WebviewWindowBuilder::theme(...)` 在窗口创建瞬间设置原生主题，挂载后调用 `theme_get_state` 获取最新权威快照。
- **休眠与唤醒**：`ThemeProvider` 监听 `visibilitychange` 与 `focus`，休眠恢复后重新核对系统亮暗与高对比度状态。
- **浏览器预览降级**：非 Tauri 环境下自动使用 `BroadcastChannel` 与 `storage` 事件支持同源多标签页双向同步。

## 5. 组件接入方式与第三方适配

- **业务与壳层组件**：读取全局状态统一使用 `useThemeStore`，优先复用 `src/components/settings/` 提供的 `ThemeToggle`、`ThemeSelector` 与 `ThemePreview`。
- **第三方组件适配**：
  - 当前基础层（Tailwind CSS 4、coss ui、Base UI、Lucide、Motion、Material Tokens）通过根元素 `data-theme` / `.dark` / `data-contrast` / `data-reduced-motion` 自动实时联动。
  - 后续专业组件（Monaco Editor、ECharts、Jiggicons、TanStack Table、GLSL Shader、Konva、xterm.js）通过 `registerThemeAdapter(adapter)` 订阅全局 `ThemeSnapshot` 并消费 `resolveReservedAdapterThemes(resolvedTheme, contrast)`，严禁独立维护主题配置。

## 6. 主题切换动画与降级策略

- 基于 View Transitions API 的百分比坐标径向扩散（`circle(0% at x% y%)` → `circle(r% at x% y%)`，时长 `260ms`），彻底规避 Windows 125%/150% DPI 缩放下的 `px` 坐标偏移问题。
- **快速连续切换**：启动新过渡前自动调用旧过渡的 `skipTransition()`，并结合前端 `mutationSequence` 忽略过期异步响应。
- **自动即时降级**：当满足以下任一条件时自动跳过动画改为即时切换：不支持 `document.startViewTransition`、开启 Reduced Motion、处于 `forced-colors` 模式、或切换 `system` 时实际解析极性未变。
- **故障保底**：通过 `try/catch/finally` 确保即使过渡异常也会完整应用目标 DOM 状态并移除 `data-theme-transition` 标记，不产生持续 GPU 合成开销。

## 7. 无障碍与高对比度优先级

对比度解析遵循严格优先级：

1. **OS `forced-colors: active`（最高）**：强制启用高对比度并禁用毛玻璃模糊与装饰性阴影。
2. **用户手动对比度偏好**（`normal` / `high`）。
3. **OS `prefers-contrast: more`**。

所有主题切换控件均具备键盘导航、清晰 Focus Ring、国际化 `aria-label` 与图标+文案双通道表达，绝不单靠颜色传达状态。

## 8. 已知 Windows 系统限制

- 通过 Tauri `WebviewWindow::set_theme(Option<Theme>)` 可同步 Windows 10/11 原生标题栏与窗口框架；选择 `system` 时传递 `None` 交还系统控制。
- 部分由操作系统完全接管的原生 UI（如 Windows 文件选择对话框、系统托盘右键菜单、部分系统级弹窗）始终遵循 Windows 系统当前主题设置，无法也不承诺通过 WebView CSS 强制覆写。
