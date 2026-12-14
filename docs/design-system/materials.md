# Desktop Tools Material System 与 GLSL Shader 规范

> 对应 **TASK-010**：建立统一、可复用、具备完整 GPU 预算控制与 CSS/Solid 自动降级链路的桌面材质系统。

## 1. 四类玻璃效果的技术边界（严禁混淆）

1. **SVG 玻璃图标（`GlassIcon` / `JiggiconAdapter`）**：多层矢量渐变与静态高光，仅用于模块入口及展示卡片，不具备实时背景折射。
2. **CSS 磨砂/亚克力玻璃（`.dt-material-frosted` / `.dt-material-acrylic` / `.dt-material-subtle-glass`）**：基于浏览器 `backdrop-filter: blur() saturate()` 模糊底层 DOM 内容（搭配静态 SVG 噪点），适合轻量浮层、Popover、Floating Toolbar，**禁止宣称为真实 GLSL 折射**。
3. **WebGL 背景纹理折射（`ShaderSurface` + `LiquidGlass` GLSL）**：仅当拥有明确可控纹理源（测试画布、Canvas 渲染输出、本地图片或同一 WebGL 场景纹理）时启用；严禁持续截屏整个 DOM 或系统桌面伪造全界面玻璃折射。
4. **Windows 原生 DWM 窗口背景材质（Mica / Mica Alt / 原生 Acrylic / 透明窗口）**：由 **TASK-011+** 通过 Tauri 窗口能力与 Windows DWM API 单独接入；透明视觉区不等同于鼠标穿透区。

## 2. 材质分层与预设（Presets）

定义于 [`materialPresets.ts`](../../src/design-system/materials/presets/materialPresets.ts)（8 项官方预设）：

| 预设 ID                | 表面类型                   | 适用场景                                            | 禁止场景             |
| ---------------------- | -------------------------- | --------------------------------------------------- | -------------------- |
| `solid`                | 不透明 `Solid`             | 数据表格、实时日志、Monaco Editor、表单、高对比模式 | —                    |
| `frosted`              | CSS `Frosted Glass`        | 浮动工具栏、Popover、搜索浮窗、轻量提示             | 密集数据表           |
| `acrylic`              | CSS `Acrylic` + 静态微噪点 | 悬浮面板、导航区、设置浮层                          | 主数据表格背景       |
| `liquid-glass`         | GLSL 实时折射              | 可控纹理舞台、特色悬浮条、独立工具外壳              | 全窗口铺满或高频列表 |
| `subtle-glass`         | 轻量玻璃                   | 胶囊标签、辅助按钮                                  | 主操作密集表         |
| `floating-glass`       | 高辨识度悬浮栏             | 截图工具栏、录屏控制栏、`GlassToolbar`              | 表单输入区           |
| `high-contrast`        | 强制高对比实底             | High Contrast / `forced-colors` 自动映射            | —                    |
| `performance-fallback` | 性能降级实底               | 低端硬件或手动关闭特效回退                          | —                    |

> 注：保留 `.dt-material-mica` 供容器底层使用。

## 3. 原创 GLSL Shader 与 Uniform 契约

Shader 源码位于 [`liquidGlassShader.ts`](../../src/design-system/materials/shaders/liquidGlassShader.ts)（100% 原创 WebGL ES 1.00 GLSL，零外部闭源 Shader 或重型 3D 库依赖，商用安全且兼容 Windows WebView2 ANGLE/D3D11）：

- **SDF 形状支持**：Rectangle (`0`)、Rounded Rectangle (`1`)、Capsule (`2`)、Circle (`3`)，带抗锯齿 `uEdgeSoftnessPx` 与可调描边宽度 `uBorderWidthPx`。
- **折射与变形**：基于 2D SDF 解析法线构造边缘曲面斜率，结合 `uRefractionStrength`、`uIOR`、`uDistortionStrength` 与 `uGlassDepth` 对纹理采样偏移；容器中心区域保持平坦以保障前景文字清晰可读。
- **模糊与色散**：按质量等级动态切换 1 / 5 / 9 采样旋转核（`uBlurRadius`、`uSampleCount`）及边缘微色散（`uChromaticAberration`，在 `low`/高对比下自动置 `0`）。
- **Fresnel、指针光照与静态噪点**：Schlick Fresnel (`uFresnelStrength`)、指针方向高光 (`uPointer`、`uPointerInfluence`、`uHoverProgress`、`uPressProgress`、`uFocusProgress`、`uSpecularStrength`、`uRoughness`、`uEdgeHighlightPx`) 与空间静态抗色带噪点 (`uNoiseGrain`)。

## 4. 单上下文 WebGL 引擎与 GPU 性能管理

共享调度引擎位于 [`webglEngine.ts`](../../src/shared/rendering/webglEngine.ts)（`sharedWebGLGlassEngine`）：

- **单一共享 WebGL Context**：全窗口最多创建 `1` 个离屏 WebGL Context，各 `ShaderSurface` 通过 `ctx2d.drawImage` 复用合成输出；按纹理键引用计数共享 `WebGLTexture`，严禁每个玻璃按钮各建 WebGL Context。
- **按需渲染与自动暂停**：静态画面零 RAF 循环（FPS = 0）；仅在尺寸、指针、预设、主题或纹理变更时触发单帧重绘；窗口隐藏（`windowVisible === false`）、组件滚动离屏（`IntersectionObserver`）或 `maxFps` 限频期间自动暂停。
- **Context Lost / 完整资源销毁**：监听 `webglcontextlost` / `webglcontextrestored`，失败或上下文丢失即刻切换至 CSS 降级；组件卸载调用 `removeSurface` 释放引用纹理，全局 `dispose()` 清理 Shader/Program/Buffer/Texture。
- **性能观测边界**：`WebGLTelemetrySnapshot` 汇报 JS 帧耗时、按需合成 FPS、活跃 Context 数、缓存纹理数与分辨率，不将其冒充为硬件 GPU 占用率。

## 5. 质量等级、降级链路与公共组件

- **5 档质量模式**：`auto`（依据 WebGL 可用性、`prefers-reduced-transparency`、`lowPerformanceMode` 与 `hardwareConcurrency <= 2` 动态解析，绝不凭显卡型号字符串猜测）、`high`（1.0x / 9 采样）、`balanced`（0.75x / 5 采样）、`low`（仅 CSS `backdrop-filter`）、`off`（全实底 `Solid`）。
- **严格降级链路**：`GLSL Liquid Glass → CSS Frosted / Acrylic → Solid Material`。高对比度、`forced-colors`、`prefers-reduced-transparency`、WebGL 不可用/丢失或关闭玻璃效果时自动安全降级，保持内容、圆角、边框与交互不受阻塞。
- **公共组件（[`src/components/effects/`](../../src/components/effects/index.ts)）**：`ShaderSurface`（视觉画布 `pointer-events-none`，指针事件仅用 ref 更新不引起 React 重渲染）、`GlassSurface`、`GlassPanel`、`GlassToolbar`、`GlassButton`、`GlassIconButton`、`GlassPopover`、`GlassOverlay`。
- **全局设置与持久化**：复用 Rust `storage/settings` (`EffectsPreferences`) 与 `core::effects`（`app:effects-changed` 跨窗口同步），通过 [`MaterialSettingsSection.tsx`](../../src/components/settings/MaterialSettingsSection.tsx) 接入。

## 6. Material Studio 实验台

位于 [`MaterialStudio.tsx`](../../src/devtools/material-studio/MaterialStudio.tsx)（已挂载至 `/design-system` 默认页签 `Material Studio`，后续并入 TASK-014 Component Lab），提供预设切换、7 类可控背景纹理（含本地图片加载）、实时光学滑块、公共组件预览、模拟 WebGL 失败降级测试、实时诊断指标，以及与用户配置隔离的开发快照导出/复制。
