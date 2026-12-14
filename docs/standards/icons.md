# 图标管理系统设计与开发规范（Icon System）

> 本文档定义 `Desktop Tools` 自 TASK-008 起生效的静态图标、动态图标、玻璃图标、状态图标、品牌图标与 Windows 原生图标回退规范。后续全部业务模块必须遵守本规范，严禁随意引入风格不统一的第三方图标或全量导入巨型图标库。

## 1. 图标资源来源与商用授权边界

| 体系                  | 来源                                                                           | 实际版本 / 包                                 | 开源与商用授权                                                                                                              | 使用边界与约束                                                                                                     |
| --------------------- | ------------------------------------------------------------------------------ | --------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| **静态基础图标**      | [Lucide](https://lucide.dev/)                                                  | `lucide-react@^1.89.0`                        | **ISC**（允许免费商用）                                                                                                     | 仅按需命名导入（如 `import { Network } from 'lucide-react'`），严禁 `import *`                                     |
| **动态交互图标**      | [Animate UI](https://animate-ui.com/) 动效模式 + [Motion](https://motion.dev/) | `motion@^15.0.2`                              | **MIT**                                                                                                                     | 复用应用唯一 `motion/react` 运行时，禁止额外引入重型动效运行时                                                     |
| **玻璃与弹簧图标**    | [Jiggicons](https://jiggicons.com/) 免费版 + 自研 SVG 玻璃层                   | `jiggicons@^0.1.3` / `jiggicons-react@^0.1.2` | 免费 80 图标：**个人与商用项目免费**（不可转售/拆分作图标包或用于 Logo）；代码运行库 **MIT**；全量 6,059 图标需商业许可密钥 | 仅按子路径导入免费 80 图标（如 `jiggicons-react/icons/folder`），默认静音 `sound={false}`，禁止未授权抓取付费图标  |
| **第三方品牌图标**    | [Simple Icons](https://simpleicons.org/) + 桌面几何矢量                        | Simple Icons v16.41.0 核验路径                | **CC0-1.0**（品牌商标归原权利人所有）                                                                                       | 保留官方核心几何比例，禁止擅自魔改品牌标识；高对比度模式自动回退 `currentColor`                                    |
| **原生应用/文件图标** | Windows 系统提取能力预留（占位回退）                                           | —                                             | —                                                                                                                           | 真实 EXE/文件/快捷方式/系统应用图标必须由未来业务模块经 Windows API 异步提取，禁止用固定第三方图标冒充原生系统图标 |

- **离线优先铁律**：严禁依赖任何远程图标 CDN 作为客户端正常渲染条件，全部图标资源本地打包。

## 2. 统一图标架构与目录组织

```text
src/components/icons/
├── types.ts                    # 语义尺寸、Tone、6 类触发器、17 种状态与原生描述符类型
├── IconConfigContext.ts        # 统一图标运行时策略上下文（脱敏解耦 stores）
├── IconConfigProvider.tsx      # 由 src/app/providers/EffectsProvider 驱动注入
├── static/
│   ├── Icon.tsx                # 统一静态图标封装（Lucide / 自定义 SVG）
│   ├── tones.ts                # 语义色 Token 映射
│   └── iconCatalog.ts          # 3.1~3.6 分类检索目录（仅预览/测试按需引入）
├── animated/
│   ├── AnimatedIcon.tsx        # 支持 6 类触发方式与可见性/视口/减动效守卫
│   └── presets.ts              # 精选 Motion 交互动效预设
├── glass/
│   └── GlassIcon.tsx           # 模块入口多层 SVG 玻璃图标（useId 隔离、自动简化降级）
├── status/
│   ├── StatusIcon.tsx          # 17 种系统与任务状态统一驱动入口
│   └── statusMap.ts            # 状态 → 图标/色调/文案键/动效策略映射
├── brand/
│   ├── BrandIcon.tsx           # 品牌图标入口
│   └── brandData.ts            # 13 类常用开发/运维品牌几何数据
├── system/
│   ├── NativeIconSlot.tsx      # 未来原生提取槽位与扩展名回退渲染器
│   └── nativeIconPolicy.ts     # 缓存策略与扩展名匹配规则
├── adapters/
│   └── JiggiconAdapter.tsx     # Jiggicons 免费版适配器（统一主题/降级/静音）
└── index.ts                    # 公共组件统一出口（不含全量 iconCatalog 避免破坏 Tree Shaking）
```

## 3. 尺寸、线条粗细与密度/DPI 适配

- **标准尺寸 Token**（定义于 `src/design-system/tokens/icons.ts` 与 `tokens.css`）：
  - `xs` (`12px`)、`sm` (`14px`)、`md` (`16px`，正文与导航默认)、`lg` (`20px`)、`xl` (`24px`)、`2xl` (`32px`)、`3xl` (`40px`)。
  - `size="density"`：绑定 CSS 变量 `--dt-nav-icon-size`（随 Compact `14px` / Standard `16px` / Comfortable `18px` 自动切换），不引起组件重挂载。
- **线条粗细 Token (`ICON_STROKE`)**：`dense` (`1.6`)、`default` (`1.75`)、`emphasized` (`2`)。
- **点击热区分离**：工具栏和紧凑模式下即使图标视觉尺寸降至 `14px`，外层操作按钮仍必须保障 WCAG 2.2 AA ≥24px 可点击热区。

## 4. 静态图标与动态图标规范

- **装饰性 vs 语义性**：默认 `aria-hidden="true"` 避免屏幕阅读器冗余播报；独立图标按钮（如 `IconButton`）或单独表意图标必须提供 `label`（渲染 `role="img"` 与 `aria-label`）。
- **AnimatedIcon 6 种触发模式**：
  1. `hover`：指针悬停触发一次（导航项、工具条按钮）。
  2. `press`：按下瞬间触觉回弹（保存、复制、确认）。
  3. `active`：由 `active` 布尔态从未激活切换至激活时触发。
  4. `state-change`：由 `triggerKey` 变化驱动真实业务状态切换反馈。
  5. `loop`：仅用于持续表达进行中状态（加载中、连接中、录制中、同步中），并受 `IntersectionObserver`（滚出视口即暂停）与 `document.visibilityState === 'hidden'`（窗口隐藏即暂停）双守卫。
  6. `manual`：通过 `ref.current?.play()` 精确触发。
- **禁止状态**：严禁使用假动画模拟尚未完成的后台能力；禁止为长列表数百行同时挂载无意义无限循环动画；禁止使用持续 `requestAnimationFrame` 轮询。

## 5. 17 种统一状态语义映射

通过 `<StatusIcon status="..." showLabel />` 消费，保证颜色 + 独立图形 + 可选文字三者一致：

`idle`、`loading`、`connecting`、`connected`、`reconnecting`、`disconnected`、`running`、`stopped`、`paused`、`recording`、`success`、`warning`、`error`、`timeout`、`disabled`、`permission-denied`、`unavailable`。

## 6. 玻璃图标适用边界与 GLSL 区分

- **适用场景**：应用首页/模块入口、工具启动面板、悬浮工具条、功能简介卡片、空态引导、独立工具窗口、Component Lab。
- **禁止滥用场景**：高密度数据表格单元格、普通密集上下文菜单及常规表单按钮不得堆砌玻璃图标。
- **自动简化与降级**：`<GlassIcon />` 与 `<JiggiconAdapter />` 在尺寸 `< 20px`（`ICON_GLASS_MIN_FULL_SIZE`）、`high-contrast`、`forced-colors`、用户关闭玻璃图标或开启低性能模式时，自动降级为单层线性/双色调图标。
- **技术区分**：当前多层 SVG 渐变、高光与轻量模糊滤镜仅表达静态玻璃质感，**不等同于**基于屏幕背景采样的真实 GLSL 折射着色器（延后至 **TASK-010** 实现）。

## 7. SVG 安全与防 ID 冲突规范

- 任何包含 `<defs>`（`linearGradient`、`radialGradient`、`mask`、`clipPath`、`filter`）的 SVG 图标实例，必须使用 React `useId()` 生成实例级唯一 ID。
- 严禁通过 `dangerouslySetInnerHTML` 渲染不可信的外部或网络 SVG 字符串；所有自定义与品牌 SVG 均通过静态、只读 JSX 元素与路径白名单构建，不包含脚本、外部 `<image>` 引用或内联事件处理器。

## 8. 动态效果设置与新增图标流程

- **统一持久化配置**：`animatedIcons`、`pauseNonEssentialAnimations`、`glassIcons`、`lowPerformanceMode` 统一存放在 Rust `storage/settings`（`AppSettings.effects`）并经 `app:effects-changed`（单调 `revision`）跨窗口同步；`reducedMotion` 复用 `useThemeStore` / `MotionBridge` 的系统级无障碍设置，不另设冲突开关。
- **新增图标步骤**：
  1. 通用静态操作优先查 Lucide 并在目标组件按需命名导入；
  2. 如需加入检索目录展示，同步登记至 `src/components/icons/static/iconCatalog.ts` 并补齐 `zh-CN` / `zh-TW` / `en-US` 翻译键；
  3. 新增玻璃/品牌 SVG 时使用 React `useId()` 隔离 `<defs>` 并在本文档记录来源与授权后通过 `pnpm check`。
