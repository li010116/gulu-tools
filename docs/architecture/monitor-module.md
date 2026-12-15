# TASK-016 系统及网络监控模块架构文档

> 更新时间：2026-12-15 · 适用阶段：TASK-016 已交付

## 1. 设计目标与真实性边界

- **本地优先、真实系统采集**：全部 CPU、内存、GPU、存储、网络适配器、电源与网络诊断结果均来自 Windows 原生 API 与 Rust 后端；禁止任何伪造 CPU/温度/速度或静默将权限受限/硬件不支持显示为 `0`。
- **复用 TASK-015 能力**：系统进程排行、TCP/UDP 端口计数、WebView2 内存足迹及自身进程指标直接复用 `ProcessModuleState` 快照，并在采集协调器内以 `>= 1600ms` 节流共享，避免运行第二套重复进程枚举器。
- **诚实传感器语义**：通过 `MetricAvailability`（`available`、`zero`、`firstSample`、`unavailable`、`unsupportedHardware`、`permissionDenied`、`collectionFailed`）显式标注 SMBIOS DIMM、Wi-Fi SSID 位置权限、桌面无电池设备与未挂载内核驱动的 CPU 封装温度传感器状态。

## 2. Rust 后端与存储分层

- `src-tauri/src/platform/windows/`:
  - `monitor_cpu.rs`：`GetSystemTimes`、`GetLogicalProcessorInformationEx`、PDH 多核利用率/DPC/中断/Processor Utility/频率及注册表处理器规格。
  - `monitor_memory.rs`：`GlobalMemoryStatusEx`、`GetPerformanceInfo`、SMBIOS `GetSystemFirmwareTable(RSMB)` Type 17 内存条插槽解析。
  - `monitor_storage.rs`：逻辑卷容量、`DeviceIoControl` 物理磁盘总线与 SSD/HDD 识别、PDH 磁盘读写吞吐/IOPS/活动率/延迟/队列深度。
  - `monitor_gpu.rs`：`windows` crate DXGI `CreateDXGIFactory1` / `IDXGIAdapter3` LUID 与显存、PDH `\GPU Engine` 与 `\GPU Adapter Memory`，及运行时按需可选加载 `nvml.dll`（`libloading`）。
  - `monitor_network.rs`：`GetAdaptersAddresses`、`GetIfTable2` 单调计数器增量、虚拟/VPN/回环适配器分类、`WlanOpenHandle`/`WlanQueryInterface` 只读 Wi-Fi、`GetIpForwardTable2` / `GetBestRoute2` 只读路由表与 `hosts` 读取。
  - `monitor_hardware_power.rs`：主板/BIOS/OS 信息、`GetSystemPowerStatus` 与 `CallNtPowerInformation(SystemBatteryState)` 电源/电池快照。
  - `monitor_diagnostics.rs`：原生 `IcmpSendEcho2`/`Icmp6SendEcho2` Ping 与 Traceroute（支持取消）、`TcpStream::connect_timeout` 端口探测、纯 Rust RFC 1035 UDP/TCP DNS 客户端。
- `src-tauri/src/storage/database/mod.rs`：内置 `rusqlite`（bundled SQLite WAL 模式，`AppData/monitor-history.sqlite3`），保存原始样本、1 分钟/1 小时聚合、`network_traffic_daily`（含应用离线空档标记 `gap_observed`）、告警规则、告警事件与网络质量探测目标，并在后台按批写入、自动聚合与按保留天数/容量上限裁剪。
- `src-tauri/src/modules/monitor/`：
  - `alerts.rs`：多态告警状态机（`normal | pending | firing | recovering | recovered | unknown | disabled`），支持持续时间、迟滞回差、冷却周期及缺失指标转 `unknown`。
  - `service.rs`：`MonitorModuleState` 订阅驱动协调器（随可见订阅调整 500ms–10s 采样周期、窗口隐藏自动降频、系统托盘实时摘要、隐私脱敏与 CSV 公式注入防护导出）。
  - `commands.rs`：统一 IPC 命令入口与阻塞诊断异步分发。

## 3. 前端共享图表、监控工作区与悬浮窗

- `src/components/charts/`：基于 `echarts/core` + `CanvasRenderer` 按需树摇封装 `RealtimeChart`、`DualSeriesChart`、`TimeSeriesChart`、`Sparkline`、`ResourceGauge`、`CoreUsageGrid`、`MemoryComposition`、`ChartToolbar`，通过 `registerThemeAdapter`、`registerDensityAdapter` 与 `MutationObserver` 自动响应亮暗主题、强调色与三档密度，严格遵守 Reduced Motion 与隐藏窗口节流。
- `src/modules/monitor/`：提供 Overview、CPU & GPU、Memory & Disk、Network & Traffic、Hardware & Power、Diagnostics、History & Alerts 七个标签工作区，并与 TASK-015（`/process?pid=`、`/process?view=ports`、`/process?view=connections`）联动；同时提供 `/floating-monitor` 单实例透明悬浮窗（`WindowKind::FloatingMonitor`、`skip_taskbar`、透明度、置顶与系统托盘/命令可恢复的鼠标穿透模式）。
- Component Lab 集成：已在 `componentRegistry.tsx` 注册图表套件，并在 `PerformanceLabStudio.tsx` 接入主机/自身进程/WebView2/采集器/SQLite 真实遥测。
