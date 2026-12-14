# Desktop Tools Design System 总览（Precision Desktop Craft）

## 1. 视觉方向与产品气质

Desktop Tools 面向 Windows 开发者、运维工程师与效率用户，定位为**高信息密度、长期盯屏舒适、交互精密的原生桌面工具箱**，而非常规 Web 后台或高饱和 AI 模板界面。

核心视觉决策（**Precision Desktop Craft**）：

1. **Cobalt Steel + Signal Teal 冷静工程配色**：以 OKLCH 色相 ~248° 的钴蓝钢作为核心主色与焦点标识，以 ~196° 的信号青作为技术辅助强调，摒弃通用紫蓝渐变与刺眼纯黑纯白。
2. **微冷 Slate-Zinc 四层阶梯表面**：清晰划分 `canvas → subtle → base → elevated` 四层表面，依靠精准明度差与 1px 结构描边构建层次。
3. **Windows 11 Fluent 2 描边优先层级**：桌面高密度界面以细腻 1px 结构描边和顶部微高光为主、克制阴影为辅，减少模糊大阴影带来的视觉噪点。
4. **克制几何与数据对齐**：圆角限定在 `4px–12px`；默认优先使用 Windows 原生 `Segoe UI Variable` 与 `Cascadia Code`，所有端口、PID、延迟、计数与规格数值强制开启 `tabular-nums`。
5. **克制的玻璃材质边界**：数据表格、日志与代码区强制保持 `Solid` 不透明，仅瞬态浮层与特定浮动条使用 `Acrylic` / 预留 `Liquid Glass`，并提供一键纯色降级。

## 2. 目录与代码实现映射

```text
src/design-system/
├── tokens/          # Color、Typography、Spacing/Radius/Z-index、Elevation、Icon、Component Tokens
├── themes/          # Light / Dark / System 与 Normal / High Contrast 类型契约
├── density/         # Compact / Standard / Comfortable 三档密度规格
├── motion/          # 时长、桌面物理曲线与 Motion 过渡预设
├── materials/       # Solid / Mica / Acrylic / Liquid Glass 分层与 GLSL Uniform 预留
├── accessibility/   # Focus Ring、对比度与 10 项交互状态契约
└── styles/          # tokens.css、density.css、materials.css（经 globals.css 桥接 Tailwind CSS 4 与 coss ui）
```

## 3. 详细规范文档

- Design Token 完整规格：[tokens.md](./tokens.md)
- 材质体系与 GLSL Shader 参数预留：[materials.md](./materials.md)
- 全局主题系统规范（架构、持久化、跨窗口与原生同步）：[theme-system.md](./theme-system.md)
- 主题切换组件选型与适配方案：[theme-switcher-selection.md](./theme-switcher-selection.md)
- 全局界面密度系统规范（密度阶梯、WCAG 热区与适配器）：[density-system.md](./density-system.md)
- 全局 Motion 动效系统规范（Token、无障碍优先、微交互与性能预算）：[motion-system.md](./motion-system.md)

## 4. 实时视觉验证入口

启动客户端或前端开发服务器后访问路由 `/design-system`（Design System Preview），可验证全局主题切换、独立窗口双向同步（`/theme-window`）、全部 Token、公共组件状态、高对比度、三档密度与玻璃材质降级效果。
