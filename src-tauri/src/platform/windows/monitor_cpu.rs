#![allow(unsafe_code)]

use std::collections::HashMap;
use std::ffi::OsString;
use std::os::windows::ffi::{OsStrExt, OsStringExt};
use std::ptr::{null, null_mut};

use serde::{Deserialize, Serialize};
use windows_sys::Win32::Foundation::FILETIME;
use windows_sys::Win32::System::Performance::{
    PdhAddEnglishCounterW, PdhCloseQuery, PdhCollectQueryData, PdhGetFormattedCounterArrayW,
    PdhGetFormattedCounterValue, PdhOpenQueryW, PDH_FMT_COUNTERVALUE, PDH_FMT_COUNTERVALUE_ITEM_W,
    PDH_FMT_DOUBLE,
};
use windows_sys::Win32::System::Registry::{
    RegCloseKey, RegOpenKeyExW, RegQueryValueExW, HKEY_LOCAL_MACHINE, KEY_READ, REG_DWORD, REG_SZ,
};
use windows_sys::Win32::System::SystemInformation::{
    GetLogicalProcessorInformationEx, GetSystemInfo, GetTickCount64, RelationCache,
    RelationProcessorCore, RelationProcessorPackage, SYSTEM_INFO,
    SYSTEM_LOGICAL_PROCESSOR_INFORMATION_EX,
};
use windows_sys::Win32::System::Threading::GetSystemTimes;

const PDH_MORE_DATA: i32 = 0x8000_07D2u32 as i32;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum MetricAvailability {
    Available,
    Zero,
    FirstSample,
    Unavailable,
    UnsupportedHardware,
    PermissionDenied,
    CollectionFailed,
    DeviceDisconnected,
    Stale,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CpuStaticInfo {
    pub model_name: String,
    pub vendor: String,
    pub architecture: String,
    pub base_frequency_mhz: Option<u32>,
    pub physical_cores: u32,
    pub logical_processors: u32,
    pub packages: u32,
    pub l1_cache_kb: u32,
    pub l2_cache_kb: u32,
    pub l3_cache_kb: u32,
    pub virtualization_firmware: Option<bool>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CpuSampleData {
    pub total_percent: Option<f64>,
    pub user_percent: Option<f64>,
    pub kernel_percent: Option<f64>,
    pub idle_percent: Option<f64>,
    pub dpc_percent: Option<f64>,
    pub interrupt_percent: Option<f64>,
    pub utility_percent: Option<f64>,
    pub current_frequency_mhz: Option<u32>,
    pub per_core_percent: Vec<f64>,
    pub uptime_ms: u64,
    pub availability: MetricAvailability,
    pub per_core_availability: MetricAvailability,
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

fn filetime_to_u64(ft: FILETIME) -> u64 {
    ((ft.dwHighDateTime as u64) << 32) | (ft.dwLowDateTime as u64)
}

fn read_registry_cpu_meta() -> (String, String, Option<u32>) {
    let subkey = to_wide("HARDWARE\\DESCRIPTION\\System\\CentralProcessor\\0");
    let mut hkey = null_mut();
    let open_ok =
        unsafe { RegOpenKeyExW(HKEY_LOCAL_MACHINE, subkey.as_ptr(), 0, KEY_READ, &mut hkey) };
    if open_ok != 0 || hkey.is_null() {
        return ("Unknown CPU".to_string(), "Unknown".to_string(), None);
    }

    let read_sz = |name: &str| -> Option<String> {
        let wname = to_wide(name);
        let mut typ = 0u32;
        let mut size = 512u32;
        let mut buf = vec![0u16; 256];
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
            let s = OsString::from_wide(&buf[..end])
                .to_string_lossy()
                .trim()
                .to_string();
            if !s.is_empty() {
                return Some(s);
            }
        }
        None
    };

    let read_dword = |name: &str| -> Option<u32> {
        let wname = to_wide(name);
        let mut typ = 0u32;
        let mut val = 0u32;
        let mut size = std::mem::size_of::<u32>() as u32;
        let rc = unsafe {
            RegQueryValueExW(
                hkey,
                wname.as_ptr(),
                null_mut(),
                &mut typ,
                (&mut val as *mut u32).cast::<u8>(),
                &mut size,
            )
        };
        if rc == 0 && typ == REG_DWORD {
            Some(val)
        } else {
            None
        }
    };

    let model = read_sz("ProcessorNameString").unwrap_or_else(|| "Unknown CPU".to_string());
    let vendor = read_sz("VendorIdentifier").unwrap_or_else(|| "Unknown".to_string());
    let mhz = read_dword("~MHz");

    unsafe {
        RegCloseKey(hkey);
    }
    (model, vendor, mhz)
}

pub fn collect_cpu_static_info() -> CpuStaticInfo {
    let mut sys_info: SYSTEM_INFO = unsafe { std::mem::zeroed() };
    unsafe { GetSystemInfo(&mut sys_info) };

    let arch = unsafe {
        match sys_info.Anonymous.Anonymous.wProcessorArchitecture {
            9 => "x64 (AMD64)",
            12 => "ARM64",
            5 => "ARM",
            0 => "x86",
            _ => "Unknown",
        }
    }
    .to_string();

    let (model_name, vendor, base_frequency_mhz) = read_registry_cpu_meta();
    let logical_processors = sys_info.dwNumberOfProcessors.max(1);

    let mut physical_cores = 0u32;
    let mut packages = 0u32;
    let mut l1_cache_kb = 0u32;
    let mut l2_cache_kb = 0u32;
    let mut l3_cache_kb = 0u32;

    let query_rel =
        |rel: i32, mut on_entry: Box<dyn FnMut(&SYSTEM_LOGICAL_PROCESSOR_INFORMATION_EX)>| {
            let mut needed = 0u32;
            unsafe {
                GetLogicalProcessorInformationEx(rel, null_mut(), &mut needed);
            }
            if needed == 0 {
                return;
            }
            let mut buf = vec![0u8; needed as usize];
            let ok = unsafe {
                GetLogicalProcessorInformationEx(
                    rel,
                    buf.as_mut_ptr()
                        .cast::<SYSTEM_LOGICAL_PROCESSOR_INFORMATION_EX>(),
                    &mut needed,
                )
            };
            if ok == 0 {
                return;
            }
            let mut offset = 0usize;
            while offset + 8 <= needed as usize {
                let ptr = unsafe {
                    buf.as_ptr()
                        .add(offset)
                        .cast::<SYSTEM_LOGICAL_PROCESSOR_INFORMATION_EX>()
                };
                let entry = unsafe { &*ptr };
                let entry_size = entry.Size as usize;
                if entry_size < 8 || offset + entry_size > needed as usize {
                    break;
                }
                on_entry(entry);
                offset += entry_size;
            }
        };

    query_rel(
        RelationProcessorCore,
        Box::new(|_| {
            physical_cores += 1;
        }),
    );
    query_rel(
        RelationProcessorPackage,
        Box::new(|_| {
            packages += 1;
        }),
    );
    query_rel(
        RelationCache,
        Box::new(|entry| unsafe {
            let cache = entry.Anonymous.Cache;
            let kb = cache.CacheSize / 1024;
            match cache.Level {
                1 => l1_cache_kb = l1_cache_kb.saturating_add(kb),
                2 => l2_cache_kb = l2_cache_kb.saturating_add(kb),
                3 => l3_cache_kb = l3_cache_kb.saturating_add(kb),
                _ => {}
            }
        }),
    );

    CpuStaticInfo {
        model_name,
        vendor,
        architecture: arch,
        base_frequency_mhz,
        physical_cores: if physical_cores == 0 {
            logical_processors
        } else {
            physical_cores
        },
        logical_processors,
        packages: packages.max(1),
        l1_cache_kb,
        l2_cache_kb,
        l3_cache_kb,
        virtualization_firmware: query_virtualization_enabled(),
    }
}

fn query_virtualization_enabled() -> Option<bool> {
    use windows_sys::Win32::System::Threading::{
        IsProcessorFeaturePresent, PF_VIRT_FIRMWARE_ENABLED,
    };
    let present = unsafe { IsProcessorFeaturePresent(PF_VIRT_FIRMWARE_ENABLED) };
    Some(present != 0)
}

#[derive(Debug)]
pub struct CpuSampler {
    prev_idle: Option<u64>,
    prev_kernel: Option<u64>,
    prev_user: Option<u64>,
    base_mhz: Option<u32>,
    pdh_query: isize,
    per_core_counter: isize,
    dpc_counter: isize,
    interrupt_counter: isize,
    utility_counter: isize,
    perf_counter: isize,
    pdh_primed: bool,
}

impl Default for CpuSampler {
    fn default() -> Self {
        let (_, _, base_mhz) = read_registry_cpu_meta();
        let mut pdh_query = null_mut();
        let opened = unsafe { PdhOpenQueryW(null(), 0, &mut pdh_query) };
        let mut sampler = Self {
            prev_idle: None,
            prev_kernel: None,
            prev_user: None,
            base_mhz,
            pdh_query: if opened == 0 { pdh_query as isize } else { 0 },
            per_core_counter: 0,
            dpc_counter: 0,
            interrupt_counter: 0,
            utility_counter: 0,
            perf_counter: 0,
            pdh_primed: false,
        };
        if sampler.pdh_query != 0 {
            sampler.per_core_counter =
                add_pdh_counter(sampler.pdh_query, "\\Processor(*)\\% Processor Time");
            sampler.dpc_counter =
                add_pdh_counter(sampler.pdh_query, "\\Processor(_Total)\\% DPC Time");
            sampler.interrupt_counter =
                add_pdh_counter(sampler.pdh_query, "\\Processor(_Total)\\% Interrupt Time");
            sampler.utility_counter = add_pdh_counter(
                sampler.pdh_query,
                "\\Processor Information(_Total)\\% Processor Utility",
            );
            sampler.perf_counter = add_pdh_counter(
                sampler.pdh_query,
                "\\Processor Information(_Total)\\% Processor Performance",
            );
            unsafe {
                PdhCollectQueryData(sampler.pdh_query as _);
            }
            sampler.pdh_primed = true;
        }
        sampler
    }
}

impl Drop for CpuSampler {
    fn drop(&mut self) {
        if self.pdh_query != 0 {
            unsafe {
                PdhCloseQuery(self.pdh_query as _);
            }
            self.pdh_query = 0;
        }
    }
}

fn add_pdh_counter(query: isize, path: &str) -> isize {
    let wpath = to_wide(path);
    let mut counter = null_mut();
    let rc = unsafe { PdhAddEnglishCounterW(query as _, wpath.as_ptr(), 0, &mut counter) };
    if rc == 0 {
        counter as isize
    } else {
        0
    }
}

fn read_pdh_double(counter: isize) -> Option<f64> {
    if counter == 0 {
        return None;
    }
    let mut value: PDH_FMT_COUNTERVALUE = unsafe { std::mem::zeroed() };
    let rc = unsafe {
        PdhGetFormattedCounterValue(counter as _, PDH_FMT_DOUBLE, null_mut(), &mut value)
    };
    if rc == 0 && value.CStatus <= 1 {
        let v = unsafe { value.Anonymous.doubleValue };
        if v.is_finite() {
            return Some(v);
        }
    }
    None
}

fn read_pdh_per_core(counter: isize) -> Vec<f64> {
    if counter == 0 {
        return Vec::new();
    }
    let mut buf_size = 0u32;
    let mut item_count = 0u32;
    let rc = unsafe {
        PdhGetFormattedCounterArrayW(
            counter as _,
            PDH_FMT_DOUBLE,
            &mut buf_size,
            &mut item_count,
            null_mut(),
        )
    };
    if rc != PDH_MORE_DATA as u32 || buf_size == 0 {
        return Vec::new();
    }
    let mut raw = vec![0u8; buf_size as usize];
    let rc2 = unsafe {
        PdhGetFormattedCounterArrayW(
            counter as _,
            PDH_FMT_DOUBLE,
            &mut buf_size,
            &mut item_count,
            raw.as_mut_ptr().cast::<PDH_FMT_COUNTERVALUE_ITEM_W>(),
        )
    };
    if rc2 != 0 || item_count == 0 {
        return Vec::new();
    }

    let items = unsafe {
        std::slice::from_raw_parts(
            raw.as_ptr().cast::<PDH_FMT_COUNTERVALUE_ITEM_W>(),
            item_count as usize,
        )
    };
    let mut by_core: HashMap<u32, f64> = HashMap::new();
    for item in items {
        let name = unsafe { from_wide_ptr(item.szName) };
        if let Ok(idx) = name.trim().parse::<u32>() {
            if item.FmtValue.CStatus <= 1 {
                let val = unsafe { item.FmtValue.Anonymous.doubleValue };
                if val.is_finite() {
                    by_core.insert(idx, val.clamp(0.0, 100.0));
                }
            }
        }
    }
    let mut keys: Vec<u32> = by_core.keys().copied().collect();
    keys.sort_unstable();
    keys.into_iter()
        .filter_map(|k| by_core.get(&k).copied())
        .collect()
}

impl CpuSampler {
    pub fn sample(&mut self) -> CpuSampleData {
        let uptime_ms = unsafe { GetTickCount64() };
        let mut idle_ft = FILETIME {
            dwLowDateTime: 0,
            dwHighDateTime: 0,
        };
        let mut kernel_ft = idle_ft;
        let mut user_ft = idle_ft;

        let ok = unsafe { GetSystemTimes(&mut idle_ft, &mut kernel_ft, &mut user_ft) };
        let (total_percent, user_percent, kernel_percent, idle_percent, availability) = if ok == 0 {
            (None, None, None, None, MetricAvailability::CollectionFailed)
        } else {
            let idle = filetime_to_u64(idle_ft);
            let kernel = filetime_to_u64(kernel_ft);
            let user = filetime_to_u64(user_ft);

            let res = match (self.prev_idle, self.prev_kernel, self.prev_user) {
                (Some(pi), Some(pk), Some(pu)) => {
                    let d_idle = idle.saturating_sub(pi);
                    let d_kernel_all = kernel.saturating_sub(pk);
                    let d_user = user.saturating_sub(pu);
                    // On Windows GetSystemTimes kernel time INCLUDES idle time.
                    let d_total = d_kernel_all.saturating_add(d_user);
                    let d_kernel_busy = d_kernel_all.saturating_sub(d_idle);
                    if d_total == 0 {
                        (None, None, None, None, MetricAvailability::Stale)
                    } else {
                        let idle_p = ((d_idle as f64 / d_total as f64) * 100.0).clamp(0.0, 100.0);
                        let user_p = ((d_user as f64 / d_total as f64) * 100.0).clamp(0.0, 100.0);
                        let kernel_p =
                            ((d_kernel_busy as f64 / d_total as f64) * 100.0).clamp(0.0, 100.0);
                        let total_p = (100.0 - idle_p).clamp(0.0, 100.0);
                        let avail = if total_p == 0.0 {
                            MetricAvailability::Zero
                        } else {
                            MetricAvailability::Available
                        };
                        (
                            Some(total_p),
                            Some(user_p),
                            Some(kernel_p),
                            Some(idle_p),
                            avail,
                        )
                    }
                }
                _ => (None, None, None, None, MetricAvailability::FirstSample),
            };
            self.prev_idle = Some(idle);
            self.prev_kernel = Some(kernel);
            self.prev_user = Some(user);
            res
        };

        let mut dpc_percent = None;
        let mut interrupt_percent = None;
        let mut utility_percent = None;
        let mut current_frequency_mhz = self.base_mhz;
        let mut per_core_percent = Vec::new();
        let mut per_core_availability = MetricAvailability::Unavailable;

        if self.pdh_query != 0 && self.pdh_primed {
            let rc = unsafe { PdhCollectQueryData(self.pdh_query as _) };
            if rc == 0 {
                dpc_percent = read_pdh_double(self.dpc_counter).map(|v| v.clamp(0.0, 100.0));
                interrupt_percent =
                    read_pdh_double(self.interrupt_counter).map(|v| v.clamp(0.0, 100.0));
                utility_percent =
                    read_pdh_double(self.utility_counter).map(|v| v.clamp(0.0, 200.0));
                if let (Some(base), Some(perf_pct)) =
                    (self.base_mhz, read_pdh_double(self.perf_counter))
                {
                    let est = ((base as f64) * (perf_pct / 100.0)).round();
                    if est.is_finite() && est > 100.0 {
                        current_frequency_mhz = Some(est as u32);
                    }
                }
                per_core_percent = read_pdh_per_core(self.per_core_counter);
                if !per_core_percent.is_empty() {
                    per_core_availability = MetricAvailability::Available;
                }
            }
        }

        CpuSampleData {
            total_percent,
            user_percent,
            kernel_percent,
            idle_percent,
            dpc_percent,
            interrupt_percent,
            utility_percent,
            current_frequency_mhz,
            per_core_percent,
            uptime_ms,
            availability,
            per_core_availability,
        }
    }
}
