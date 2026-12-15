#![allow(unsafe_code)]

use std::collections::HashMap;
use std::ffi::{c_char, c_int, c_uint, c_void, CStr, OsString};
use std::os::windows::ffi::OsStrExt;
use std::ptr::{null, null_mut};

use serde::{Deserialize, Serialize};
use windows::core::Interface;
use windows::Win32::Graphics::Dxgi::{
    CreateDXGIFactory1, IDXGIAdapter3, IDXGIFactory1, DXGI_ADAPTER_FLAG_SOFTWARE,
    DXGI_MEMORY_SEGMENT_GROUP_LOCAL, DXGI_MEMORY_SEGMENT_GROUP_NON_LOCAL,
    DXGI_QUERY_VIDEO_MEMORY_INFO,
};
use windows_sys::Win32::System::Performance::{
    PdhAddEnglishCounterW, PdhCloseQuery, PdhCollectQueryData, PdhGetFormattedCounterArrayW,
    PdhOpenQueryW, PDH_FMT_COUNTERVALUE_ITEM_W, PDH_FMT_DOUBLE,
};
use windows_sys::Win32::System::Registry::{
    RegCloseKey, RegEnumKeyExW, RegOpenKeyExW, RegQueryValueExW, HKEY_LOCAL_MACHINE, KEY_READ,
    REG_SZ,
};

use super::monitor_cpu::MetricAvailability;

const PDH_MORE_DATA: i32 = 0x8000_07D2u32 as i32;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GpuAdapterStatic {
    pub id: String,
    pub name: String,
    pub vendor: String,
    pub vendor_id: u32,
    pub device_id: u32,
    pub luid_key: String,
    pub is_integrated: bool,
    pub dedicated_vram_total_bytes: u64,
    pub shared_memory_total_bytes: u64,
    pub driver_version: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GpuEngineUsage {
    pub engine_type: String,
    pub utilization_percent: f64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GpuAdapterSample {
    pub id: String,
    pub name: String,
    pub vendor: String,
    pub luid_key: String,
    pub is_integrated: bool,
    pub driver_version: Option<String>,
    pub total_utilization_percent: Option<f64>,
    pub aggregation_method: &'static str,
    pub dedicated_vram_total_bytes: u64,
    pub dedicated_vram_used_bytes: Option<u64>,
    pub shared_memory_total_bytes: u64,
    pub shared_memory_used_bytes: Option<u64>,
    pub self_process_vram_used_bytes: Option<u64>,
    pub self_process_vram_budget_bytes: Option<u64>,
    pub engines: Vec<GpuEngineUsage>,
    pub temperature_c: Option<f64>,
    pub hotspot_temp_c: Option<f64>,
    pub core_clock_mhz: Option<u32>,
    pub memory_clock_mhz: Option<u32>,
    pub power_watts: Option<f64>,
    pub power_limit_watts: Option<f64>,
    pub fan_speed_percent: Option<u32>,
    pub memory_controller_load_percent: Option<f64>,
    pub availability: MetricAvailability,
    pub vendor_metrics_source: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProcessGpuUsage {
    pub pid: u32,
    pub utilization_percent: f64,
}

#[derive(Debug, Clone)]
struct NvmlTelemetry {
    name: String,
    temp_c: Option<f64>,
    core_clock_mhz: Option<u32>,
    mem_clock_mhz: Option<u32>,
    power_watts: Option<f64>,
    power_limit_watts: Option<f64>,
    fan_percent: Option<u32>,
    mem_controller_pct: Option<f64>,
}

#[repr(C)]
struct NvmlUtilization {
    gpu: c_uint,
    memory: c_uint,
}

type NvmlReturn = c_int;
type NvmlDevice = *mut c_void;

struct NvmlHandle {
    _lib: libloading::Library,
    initialized: bool,
}

impl NvmlHandle {
    fn try_open() -> Option<Self> {
        let lib = unsafe { libloading::Library::new("nvml.dll") }.ok()?;
        let init: libloading::Symbol<'_, unsafe extern "C" fn() -> NvmlReturn> =
            unsafe { lib.get(b"nvmlInit_v2\0") }
                .or_else(|_| unsafe { lib.get(b"nvmlInit\0") })
                .ok()?;
        let rc = unsafe { init() };
        if rc != 0 {
            return None;
        }
        Some(Self {
            _lib: lib,
            initialized: true,
        })
    }

    fn query_devices(&self) -> Vec<NvmlTelemetry> {
        if !self.initialized {
            return Vec::new();
        }
        let get_count: Result<
            libloading::Symbol<'_, unsafe extern "C" fn(*mut c_uint) -> NvmlReturn>,
            _,
        > = unsafe { self._lib.get(b"nvmlDeviceGetCount_v2\0") };
        let get_handle: Result<
            libloading::Symbol<'_, unsafe extern "C" fn(c_uint, *mut NvmlDevice) -> NvmlReturn>,
            _,
        > = unsafe { self._lib.get(b"nvmlDeviceGetHandleByIndex_v2\0") };
        let (Ok(get_count), Ok(get_handle)) = (get_count, get_handle) else {
            return Vec::new();
        };

        let mut count = 0u32;
        if unsafe { get_count(&mut count) } != 0 || count == 0 {
            return Vec::new();
        }

        let get_name: Option<
            libloading::Symbol<
                '_,
                unsafe extern "C" fn(NvmlDevice, *mut c_char, c_uint) -> NvmlReturn,
            >,
        > = unsafe { self._lib.get(b"nvmlDeviceGetName\0") }.ok();
        let get_temp: Option<
            libloading::Symbol<
                '_,
                unsafe extern "C" fn(NvmlDevice, c_uint, *mut c_uint) -> NvmlReturn,
            >,
        > = unsafe { self._lib.get(b"nvmlDeviceGetTemperature\0") }.ok();
        let get_clock: Option<
            libloading::Symbol<
                '_,
                unsafe extern "C" fn(NvmlDevice, c_uint, *mut c_uint) -> NvmlReturn,
            >,
        > = unsafe { self._lib.get(b"nvmlDeviceGetClockInfo\0") }.ok();
        let get_power: Option<
            libloading::Symbol<'_, unsafe extern "C" fn(NvmlDevice, *mut c_uint) -> NvmlReturn>,
        > = unsafe { self._lib.get(b"nvmlDeviceGetPowerUsage\0") }.ok();
        let get_limit: Option<
            libloading::Symbol<'_, unsafe extern "C" fn(NvmlDevice, *mut c_uint) -> NvmlReturn>,
        > = unsafe { self._lib.get(b"nvmlDeviceGetPowerManagementLimit\0") }.ok();
        let get_fan: Option<
            libloading::Symbol<'_, unsafe extern "C" fn(NvmlDevice, *mut c_uint) -> NvmlReturn>,
        > = unsafe { self._lib.get(b"nvmlDeviceGetFanSpeed\0") }.ok();
        let get_util: Option<
            libloading::Symbol<
                '_,
                unsafe extern "C" fn(NvmlDevice, *mut NvmlUtilization) -> NvmlReturn,
            >,
        > = unsafe { self._lib.get(b"nvmlDeviceGetUtilizationRates\0") }.ok();

        let mut out = Vec::new();
        for i in 0..count.min(8) {
            let mut dev: NvmlDevice = null_mut();
            if unsafe { get_handle(i, &mut dev) } != 0 || dev.is_null() {
                continue;
            }
            let name = if let Some(ref f) = get_name {
                let mut buf = [0u8; 128];
                if unsafe { f(dev, buf.as_mut_ptr().cast::<c_char>(), 128) } == 0 {
                    unsafe { CStr::from_ptr(buf.as_ptr().cast::<c_char>()) }
                        .to_string_lossy()
                        .trim()
                        .to_string()
                } else {
                    format!("NVIDIA GPU {i}")
                }
            } else {
                format!("NVIDIA GPU {i}")
            };

            let temp_c = get_temp.as_ref().and_then(|f| {
                let mut t = 0u32;
                if unsafe { f(dev, 0, &mut t) } == 0 {
                    Some(t as f64)
                } else {
                    None
                }
            });
            let core_clock_mhz = get_clock.as_ref().and_then(|f| {
                let mut c = 0u32;
                if unsafe { f(dev, 0, &mut c) } == 0 && c > 0 {
                    Some(c)
                } else {
                    None
                }
            });
            let mem_clock_mhz = get_clock.as_ref().and_then(|f| {
                let mut c = 0u32;
                if unsafe { f(dev, 2, &mut c) } == 0 && c > 0 {
                    Some(c)
                } else {
                    None
                }
            });
            let power_watts = get_power.as_ref().and_then(|f| {
                let mut mw = 0u32;
                if unsafe { f(dev, &mut mw) } == 0 {
                    Some(mw as f64 / 1000.0)
                } else {
                    None
                }
            });
            let power_limit_watts = get_limit.as_ref().and_then(|f| {
                let mut mw = 0u32;
                if unsafe { f(dev, &mut mw) } == 0 && mw > 0 {
                    Some(mw as f64 / 1000.0)
                } else {
                    None
                }
            });
            let fan_percent = get_fan.as_ref().and_then(|f| {
                let mut pct = 0u32;
                if unsafe { f(dev, &mut pct) } == 0 {
                    Some(pct)
                } else {
                    None
                }
            });
            let mem_controller_pct = get_util.as_ref().and_then(|f| {
                let mut util = NvmlUtilization { gpu: 0, memory: 0 };
                if unsafe { f(dev, &mut util) } == 0 {
                    Some(util.memory as f64)
                } else {
                    None
                }
            });

            out.push(NvmlTelemetry {
                name,
                temp_c,
                core_clock_mhz,
                mem_clock_mhz,
                power_watts,
                power_limit_watts,
                fan_percent,
                mem_controller_pct,
            });
        }
        out
    }
}

impl Drop for NvmlHandle {
    fn drop(&mut self) {
        if self.initialized {
            if let Ok(shutdown) = unsafe {
                self._lib
                    .get::<unsafe extern "C" fn() -> NvmlReturn>(b"nvmlShutdown\0")
            } {
                unsafe {
                    shutdown();
                }
            }
            self.initialized = false;
        }
    }
}

fn to_wide(s: &str) -> Vec<u16> {
    OsString::from(s)
        .encode_wide()
        .chain(std::iter::once(0))
        .collect()
}

unsafe fn from_wide_ptr(ptr: *const u16) -> String {
    if ptr.is_null() {
        return String::new();
    }
    let mut len = 0usize;
    while *ptr.add(len) != 0 && len < 512 {
        len += 1;
    }
    String::from_utf16_lossy(std::slice::from_raw_parts(ptr, len))
}

fn vendor_name(vendor_id: u32) -> &'static str {
    match vendor_id {
        0x10DE => "NVIDIA",
        0x1002 => "AMD",
        0x8086 => "Intel",
        0x1414 => "Microsoft",
        0x5143 => "Qualcomm",
        _ => "Unknown GPU",
    }
}

fn format_luid_key(high: i32, low: u32) -> String {
    format!("0x{:08x}_0x{:08x}", high as u32, low)
}

fn read_gpu_driver_versions() -> HashMap<String, String> {
    let mut map = HashMap::new();
    let base = to_wide(
        "SYSTEM\\CurrentControlSet\\Control\\Class\\{4d36e968-e325-11ce-bfc1-08002be10318}",
    );
    let mut hbase = null_mut();
    if unsafe { RegOpenKeyExW(HKEY_LOCAL_MACHINE, base.as_ptr(), 0, KEY_READ, &mut hbase) } != 0
        || hbase.is_null()
    {
        return map;
    }

    let read_reg_sz = |hkey: *mut c_void, name: &str| -> Option<String> {
        let wname = to_wide(name);
        let mut typ = 0u32;
        let mut buf = vec![0u16; 256];
        let mut size = (buf.len() * 2) as u32;
        let rc = unsafe {
            RegQueryValueExW(
                hkey,
                wname.as_ptr(),
                null_mut(),
                &mut typ,
                buf.as_mut_ptr().cast::<u8>(),
                &mut size,
            )
        };
        if rc == 0 && typ == REG_SZ {
            let count = (size as usize) / 2;
            let end = buf[..count.min(buf.len())]
                .iter()
                .position(|&c| c == 0)
                .unwrap_or(count.min(buf.len()));
            let s = String::from_utf16_lossy(&buf[..end]).trim().to_string();
            if !s.is_empty() {
                return Some(s);
            }
        }
        None
    };

    for idx in 0..32u32 {
        let mut sub_buf = [0u16; 64];
        let mut sub_len = sub_buf.len() as u32;
        let rc = unsafe {
            RegEnumKeyExW(
                hbase,
                idx,
                sub_buf.as_mut_ptr(),
                &mut sub_len,
                null_mut(),
                null_mut(),
                null_mut(),
                null_mut(),
            )
        };
        if rc != 0 {
            break;
        }
        let sub_name = String::from_utf16_lossy(&sub_buf[..sub_len as usize]);
        if !sub_name.chars().all(|c| c.is_ascii_digit()) {
            continue;
        }
        let wsub = to_wide(&sub_name);
        let mut hsub = null_mut();
        if unsafe { RegOpenKeyExW(hbase, wsub.as_ptr(), 0, KEY_READ, &mut hsub) } == 0
            && !hsub.is_null()
        {
            if let (Some(desc), Some(ver)) = (
                read_reg_sz(hsub, "DriverDesc"),
                read_reg_sz(hsub, "DriverVersion"),
            ) {
                map.insert(desc.to_ascii_lowercase(), ver);
            }
            unsafe {
                RegCloseKey(hsub);
            }
        }
    }

    unsafe {
        RegCloseKey(hbase);
    }
    map
}

pub fn enumerate_dxgi_adapters_static() -> Vec<GpuAdapterStatic> {
    let driver_map = read_gpu_driver_versions();
    let factory: Result<IDXGIFactory1, _> = unsafe { CreateDXGIFactory1() };
    let Ok(factory) = factory else {
        return Vec::new();
    };

    let mut adapters = Vec::new();
    let mut software_fallback = Vec::new();
    let mut index = 0u32;
    while let Ok(adapter) = unsafe { factory.EnumAdapters1(index) } {
        index += 1;
        let Ok(desc) = (unsafe { adapter.GetDesc1() }) else {
            continue;
        };
        let end = desc
            .Description
            .iter()
            .position(|&c| c == 0)
            .unwrap_or(desc.Description.len());
        let name = String::from_utf16_lossy(&desc.Description[..end])
            .trim()
            .to_string();
        let luid_key = format_luid_key(desc.AdapterLuid.HighPart, desc.AdapterLuid.LowPart);
        let dedicated = desc.DedicatedVideoMemory as u64;
        let shared = desc.SharedSystemMemory as u64;
        let is_integrated = dedicated < 512 * 1024 * 1024;
        let driver_version = driver_map.get(&name.to_ascii_lowercase()).cloned();

        let item = GpuAdapterStatic {
            id: format!("gpu-{luid_key}"),
            name,
            vendor: vendor_name(desc.VendorId).to_string(),
            vendor_id: desc.VendorId,
            device_id: desc.DeviceId,
            luid_key,
            is_integrated,
            dedicated_vram_total_bytes: dedicated,
            shared_memory_total_bytes: shared,
            driver_version,
        };

        if (desc.Flags & DXGI_ADAPTER_FLAG_SOFTWARE.0 as u32) != 0 {
            software_fallback.push(item);
        } else {
            adapters.push(item);
        }
    }

    if adapters.is_empty() {
        software_fallback
    } else {
        adapters
    }
}

fn query_self_process_dxgi_vram(target_luid_key: &str) -> (Option<u64>, Option<u64>) {
    let Ok(factory) = (unsafe { CreateDXGIFactory1::<IDXGIFactory1>() }) else {
        return (None, None);
    };
    let mut idx = 0u32;
    while let Ok(adapter1) = unsafe { factory.EnumAdapters1(idx) } {
        idx += 1;
        let Ok(desc) = (unsafe { adapter1.GetDesc1() }) else {
            continue;
        };
        let key = format_luid_key(desc.AdapterLuid.HighPart, desc.AdapterLuid.LowPart);
        if key != target_luid_key {
            continue;
        }
        let Ok(adapter3) = adapter1.cast::<IDXGIAdapter3>() else {
            return (None, None);
        };
        let mut local_info = DXGI_QUERY_VIDEO_MEMORY_INFO::default();
        if unsafe {
            adapter3.QueryVideoMemoryInfo(0, DXGI_MEMORY_SEGMENT_GROUP_LOCAL, &mut local_info)
        }
        .is_ok()
        {
            if local_info.Budget > 0 {
                return (Some(local_info.CurrentUsage), Some(local_info.Budget));
            }
            let mut non_local = DXGI_QUERY_VIDEO_MEMORY_INFO::default();
            if unsafe {
                adapter3.QueryVideoMemoryInfo(
                    0,
                    DXGI_MEMORY_SEGMENT_GROUP_NON_LOCAL,
                    &mut non_local,
                )
            }
            .is_ok()
            {
                return (Some(non_local.CurrentUsage), Some(non_local.Budget));
            }
        }
    }
    (None, None)
}

pub struct GpuSampler {
    pdh_query: isize,
    engine_util_counter: isize,
    dedicated_mem_counter: isize,
    shared_mem_counter: isize,
    pdh_primed: bool,
    nvml: Option<NvmlHandle>,
}

impl std::fmt::Debug for GpuSampler {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("GpuSampler")
            .field("pdh_primed", &self.pdh_primed)
            .field("nvml_loaded", &self.nvml.is_some())
            .finish()
    }
}

impl Default for GpuSampler {
    fn default() -> Self {
        let mut pdh_query = null_mut();
        let opened = unsafe { PdhOpenQueryW(null(), 0, &mut pdh_query) };
        let mut s = Self {
            pdh_query: if opened == 0 { pdh_query as isize } else { 0 },
            engine_util_counter: 0,
            dedicated_mem_counter: 0,
            shared_mem_counter: 0,
            pdh_primed: false,
            nvml: NvmlHandle::try_open(),
        };
        if s.pdh_query != 0 {
            s.engine_util_counter =
                add_counter(s.pdh_query, "\\GPU Engine(*)\\Utilization Percentage");
            s.dedicated_mem_counter =
                add_counter(s.pdh_query, "\\GPU Adapter Memory(*)\\Dedicated Usage");
            s.shared_mem_counter =
                add_counter(s.pdh_query, "\\GPU Adapter Memory(*)\\Shared Usage");
            unsafe {
                PdhCollectQueryData(s.pdh_query as _);
            }
            s.pdh_primed = true;
        }
        s
    }
}

impl Drop for GpuSampler {
    fn drop(&mut self) {
        if self.pdh_query != 0 {
            unsafe {
                PdhCloseQuery(self.pdh_query as _);
            }
            self.pdh_query = 0;
        }
    }
}

fn add_counter(query: isize, path: &str) -> isize {
    let wpath = to_wide(path);
    let mut counter = null_mut();
    let rc = unsafe { PdhAddEnglishCounterW(query as _, wpath.as_ptr(), 0, &mut counter) };
    if rc == 0 {
        counter as isize
    } else {
        0
    }
}

fn read_pdh_array_pairs(counter: isize) -> Vec<(String, f64)> {
    let mut out = Vec::new();
    if counter == 0 {
        return out;
    }
    let mut buf_size = 0u32;
    let mut count = 0u32;
    let rc = unsafe {
        PdhGetFormattedCounterArrayW(
            counter as _,
            PDH_FMT_DOUBLE,
            &mut buf_size,
            &mut count,
            null_mut(),
        )
    };
    if rc != PDH_MORE_DATA as u32 || buf_size == 0 {
        return out;
    }
    let mut raw = vec![0u8; buf_size as usize];
    let rc2 = unsafe {
        PdhGetFormattedCounterArrayW(
            counter as _,
            PDH_FMT_DOUBLE,
            &mut buf_size,
            &mut count,
            raw.as_mut_ptr().cast::<PDH_FMT_COUNTERVALUE_ITEM_W>(),
        )
    };
    if rc2 != 0 || count == 0 {
        return out;
    }
    let items = unsafe {
        std::slice::from_raw_parts(
            raw.as_ptr().cast::<PDH_FMT_COUNTERVALUE_ITEM_W>(),
            count as usize,
        )
    };
    for item in items {
        if item.FmtValue.CStatus <= 1 {
            let val = unsafe { item.FmtValue.Anonymous.doubleValue };
            if val.is_finite() {
                let name = unsafe { from_wide_ptr(item.szName) };
                out.push((name, val.max(0.0)));
            }
        }
    }
    out
}

fn extract_luid_from_pdh_instance(instance: &str) -> Option<String> {
    let lower = instance.to_ascii_lowercase();
    let pos = lower.find("luid_")?;
    let rest = &lower[pos + 5..];
    let mut parts = rest.split('_');
    let high = parts.next()?;
    let low = parts.next()?;
    if high.starts_with("0x") && low.starts_with("0x") {
        Some(format!("{high}_{low}"))
    } else {
        None
    }
}

fn extract_tag_value<'a>(instance: &'a str, prefix: &str) -> Option<&'a str> {
    for part in instance.split('_') {
        if let Some(rest) = part.strip_prefix(prefix) {
            return Some(rest);
        }
    }
    None
}

impl GpuSampler {
    pub fn sample(
        &mut self,
        adapters: &[GpuAdapterStatic],
    ) -> (Vec<GpuAdapterSample>, Vec<ProcessGpuUsage>) {
        let mut collected = false;
        if self.pdh_query != 0 && self.pdh_primed {
            collected = unsafe { PdhCollectQueryData(self.pdh_query as _) } == 0;
        }

        // Aggregate PDH GPU Engine: (luid_key, engine_type) -> utilization sum (clamped 0..100)
        // AND per-PID usage summed across engines clamped cleanly to 100.
        let mut by_adapter_engine: HashMap<String, HashMap<String, f64>> = HashMap::new();
        let mut by_pid: HashMap<u32, HashMap<String, f64>> = HashMap::new();

        if collected {
            for (inst, val) in read_pdh_array_pairs(self.engine_util_counter) {
                if val <= 0.001 {
                    continue;
                }
                if let Some(luid) = extract_luid_from_pdh_instance(&inst) {
                    let eng_type = extract_tag_value(&inst, "engtype_")
                        .unwrap_or("Other")
                        .to_string();
                    let entry = by_adapter_engine.entry(luid).or_default();
                    let acc = entry.entry(eng_type.clone()).or_insert(0.0);
                    *acc = (*acc + val).clamp(0.0, 100.0);

                    if let Some(pid_str) = extract_tag_value(&inst, "pid_") {
                        if let Ok(pid) = pid_str.parse::<u32>() {
                            let p_entry = by_pid.entry(pid).or_default();
                            let p_acc = p_entry.entry(eng_type).or_insert(0.0);
                            *p_acc = (*p_acc + val).clamp(0.0, 100.0);
                        }
                    }
                }
            }
        }

        let mut dedicated_used_map: HashMap<String, u64> = HashMap::new();
        let mut shared_used_map: HashMap<String, u64> = HashMap::new();
        if collected {
            for (inst, val) in read_pdh_array_pairs(self.dedicated_mem_counter) {
                if let Some(luid) = extract_luid_from_pdh_instance(&inst) {
                    dedicated_used_map.insert(luid, val.round() as u64);
                }
            }
            for (inst, val) in read_pdh_array_pairs(self.shared_mem_counter) {
                if let Some(luid) = extract_luid_from_pdh_instance(&inst) {
                    shared_used_map.insert(luid, val.round() as u64);
                }
            }
        }

        let nvml_devices = self
            .nvml
            .as_ref()
            .map(NvmlHandle::query_devices)
            .unwrap_or_default();

        let adapter_samples = adapters
            .iter()
            .map(|adapter| {
                let mut engines: Vec<GpuEngineUsage> = by_adapter_engine
                    .get(&adapter.luid_key)
                    .map(|m| {
                        m.iter()
                            .map(|(k, v)| GpuEngineUsage {
                                engine_type: k.clone(),
                                utilization_percent: *v,
                            })
                            .collect()
                    })
                    .unwrap_or_default();
                engines.sort_by(|a, b| a.engine_type.cmp(&b.engine_type));

                // Task Manager style: overall GPU % is the maximum utilization across engine types,
                // never summing unrelated engines > 100%.
                let total_utilization_percent = if !collected {
                    None
                } else if engines.is_empty() {
                    Some(0.0)
                } else {
                    Some(
                        engines
                            .iter()
                            .map(|e| e.utilization_percent)
                            .fold(0.0f64, f64::max),
                    )
                };

                let nvml_match = if adapter.vendor_id == 0x10DE {
                    nvml_devices.iter().find(|n| {
                        let a_lower = adapter.name.to_ascii_lowercase();
                        let n_lower = n.name.to_ascii_lowercase();
                        a_lower.contains(&n_lower) || n_lower.contains(&a_lower)
                    })
                } else {
                    None
                };

                let (self_vram, self_budget) = query_self_process_dxgi_vram(&adapter.luid_key);

                let availability = if !collected {
                    MetricAvailability::FirstSample
                } else {
                    MetricAvailability::Available
                };

                GpuAdapterSample {
                    id: adapter.id.clone(),
                    name: adapter.name.clone(),
                    vendor: adapter.vendor.clone(),
                    luid_key: adapter.luid_key.clone(),
                    is_integrated: adapter.is_integrated,
                    driver_version: adapter.driver_version.clone(),
                    total_utilization_percent,
                    aggregation_method: "maxActiveEngine",
                    dedicated_vram_total_bytes: adapter.dedicated_vram_total_bytes,
                    dedicated_vram_used_bytes: dedicated_used_map.get(&adapter.luid_key).copied(),
                    shared_memory_total_bytes: adapter.shared_memory_total_bytes,
                    shared_memory_used_bytes: shared_used_map.get(&adapter.luid_key).copied(),
                    self_process_vram_used_bytes: self_vram,
                    self_process_vram_budget_bytes: self_budget,
                    engines,
                    temperature_c: nvml_match.and_then(|n| n.temp_c),
                    hotspot_temp_c: None,
                    core_clock_mhz: nvml_match.and_then(|n| n.core_clock_mhz),
                    memory_clock_mhz: nvml_match.and_then(|n| n.mem_clock_mhz),
                    power_watts: nvml_match.and_then(|n| n.power_watts),
                    power_limit_watts: nvml_match.and_then(|n| n.power_limit_watts),
                    fan_speed_percent: nvml_match.and_then(|n| n.fan_percent),
                    memory_controller_load_percent: nvml_match.and_then(|n| n.mem_controller_pct),
                    availability,
                    vendor_metrics_source: nvml_match.map(|_| "NVIDIA NVML".to_string()),
                }
            })
            .collect();

        let mut proc_gpu: Vec<ProcessGpuUsage> = by_pid
            .into_iter()
            .map(|(pid, engine_map)| ProcessGpuUsage {
                pid,
                utilization_percent: engine_map.values().copied().fold(0.0f64, f64::max),
            })
            .collect();
        proc_gpu.sort_by(|a, b| {
            b.utilization_percent
                .partial_cmp(&a.utilization_percent)
                .unwrap_or(std::cmp::Ordering::Equal)
        });

        (adapter_samples, proc_gpu)
    }
}
