# 材质体系与 GLSL Shader 参数预留

## 1. 材质分层使用边界

参考 Windows 11 Fluent 2 材质分层原则，严格限制半透明效果的使用范围，确保高密度工程数据可读性与 GPU 低负载：

| 材质层         | CSS 工具类             | 适用场景                                                        | 禁止场景                         |
| -------------- | ---------------------- | --------------------------------------------------------------- | -------------------------------- |
| `Solid`        | `.dt-material-solid`   | 数据表格、代码编辑器、日志流、主详情面板                        | —                                |
| `Mica`         | `.dt-material-mica`    | 侧边栏、常驻工具条、应用底层容器                                | 不使用实时高斯模糊               |
| `Acrylic`      | `.dt-material-acrylic` | 下拉菜单、Select 浮层、Tooltip、Popover                         | 大面积主内容区                   |
| `Liquid Glass` | `.dt-material-glass`   | 独立浮窗外壳、命令面板、截图悬浮工具条（后续专项任务接入 GLSL） | 严禁铺满整个主窗口或覆盖高频表格 |

## 2. GLSL Shader Uniform 预留契约

已在 [glassPreset.ts](../../src/design-system/materials/glassPreset.ts) 中确立类型化 uniform 接口 `GlassShaderUniforms` 及亮暗两套校准预设：

| Uniform                | 语义                           | Light 预设              | Dark 预设               |
| ---------------------- | ------------------------------ | ----------------------- | ----------------------- |
| `uBlurRadius`          | 模糊半径（逻辑像素）           | `18`                    | `20`                    |
| `uRefractionStrength`  | 折射偏移强度                   | `0.014`                 | `0.018`                 |
| `uIOR`                 | 折射率                         | `1.24`                  | `1.28`                  |
| `uTintRgb`             | 表面着色 RGB `[0..1]`          | `[0.975, 0.982, 0.992]` | `[0.105, 0.122, 0.155]` |
| `uTintOpacity`         | 着色不透明度（保障文字对比度） | `0.72`                  | `0.68`                  |
| `uSpecularStrength`    | 边缘菲涅尔高光强度             | `0.42`                  | `0.34`                  |
| `uEdgeHighlightPx`     | 边线高光宽度（px）             | `1`                     | `1`                     |
| `uNoiseGrain`          | 抗色带微噪点                   | `0.012`                 | `0.016`                 |
| `uChromaticAberration` | 边缘微色散（低质量关闭）       | `0.0012`                | `0.0015`                |

## 3. 质量档位与降级保护

通过 `[data-material-quality="off" | "low" | "balanced" | "high"]` 控制预算：

- `off`：关闭全部 Shader 与 CSS `backdrop-filter`，自动降级为高对比纯色表面。
- `low`：仅使用轻量 CSS 降级模糊（`10px`），不启用实时 Shader。
- `balanced`（默认）：允许局部玻璃 Shader，渲染倍率 `0.75x`，最高 `60fps`，窗口隐藏时暂停。
- `high`：全分辨率 `1.0x` 局部玻璃材质，仍严禁全窗口常驻重渲染。
- 高对比度模式（`[data-contrast="high"]`）或浏览器不支持 `backdrop-filter` 时，自动强制降级为实底高对比表面。
