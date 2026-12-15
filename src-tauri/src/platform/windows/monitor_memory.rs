#![allow(unsafe_code)]

use std::ptr::null_mut;

use serde::{Deserialize, Serialize};
use windows_sys::Win32::System::ProcessStatus::{GetPerformanceInfo, PERFORMANCE_INFORMATION};
use windows_sys::Win32::System::SystemInformation::{
    GetPhysicallyInstalledSystemMemory, GetSystemFirmwareTable, GlobalMemoryStatusEx,
    MEMORYSTATUSEX,
};

use super::monitor_cpu::MetricAvailability;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MemoryDimmInfo {
    pub locator: String,
    pub manufacturer: Option<String>,
    pub capacity_bytes: u64,
    pub speed_mts: Option<u32>,
    pub memory_type: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MemorySnapshotData {
    pub total_physical_bytes: u64,
    pub available_physical_bytes: u64,
    pub used_physical_bytes: u64,
    pub usage_percent: f64,
    pub hardware_reserved_bytes: Option<u64>,
    pub committed_bytes: u64,
    pub commit_limit_bytes: u64,
    pub commit_peak_bytes: u64,
    pub page_file_total_bytes: u64,
    pub page_file_available_bytes: u64,
    pub page_file_used_bytes: u64,
    pub system_cache_bytes: u64,
    pub kernel_total_bytes: u64,
    pub kernel_paged_bytes: u64,
    pub kernel_nonpaged_bytes: u64,
    pub page_size_bytes: u64,
    pub availability: MetricAvailability,
}

pub fn collect_memory_snapshot() -> MemorySnapshotData {
    let mut mem_stat: MEMORYSTATUSEX = unsafe { std::mem::zeroed() };
    mem_stat.dwLength = std::mem::size_of::<MEMORYSTATUSEX>() as u32;
    let mem_ok = unsafe { GlobalMemoryStatusEx(&mut mem_stat) } != 0;

    let mut perf: PERFORMANCE_INFORMATION = unsafe { std::mem::zeroed() };
    perf.cb = std::mem::size_of::<PERFORMANCE_INFORMATION>() as u32;
    let perf_ok = unsafe { GetPerformanceInfo(&mut perf, perf.cb) } != 0;

    if !mem_ok {
        return MemorySnapshotData {
            total_physical_bytes: 0,
            available_physical_bytes: 0,
            used_physical_bytes: 0,
            usage_percent: 0.0,
            hardware_reserved_bytes: None,
            committed_bytes: 0,
            commit_limit_bytes: 0,
            commit_peak_bytes: 0,
            page_file_total_bytes: 0,
            page_file_available_bytes: 0,
            page_file_used_bytes: 0,
            system_cache_bytes: 0,
            kernel_total_bytes: 0,
            kernel_paged_bytes: 0,
            kernel_nonpaged_bytes: 0,
            page_size_bytes: 4096,
            availability: MetricAvailability::CollectionFailed,
        };
    }

    let total_physical = mem_stat.ullTotalPhys;
    let avail_physical = mem_stat.ullAvailPhys;
    let used_physical = total_physical.saturating_sub(avail_physical);
    let usage_percent = if total_physical > 0 {
        ((used_physical as f64 / total_physical as f64) * 100.0).clamp(0.0, 100.0)
    } else {
        0.0
    };

    let page_file_total = mem_stat.ullTotalPageFile;
    let page_file_avail = mem_stat.ullAvailPageFile;
    let page_file_used = page_file_total.saturating_sub(page_file_avail);

    let mut installed_kb = 0u64;
    let hardware_reserved_bytes =
        if unsafe { GetPhysicallyInstalledSystemMemory(&mut installed_kb) } != 0 {
            let installed_bytes = installed_kb.saturating_mul(1024);
            Some(installed_bytes.saturating_sub(total_physical))
        } else {
            None
        };

    let (
        committed_bytes,
        commit_limit_bytes,
        commit_peak_bytes,
        system_cache_bytes,
        kernel_total_bytes,
        kernel_paged_bytes,
        kernel_nonpaged_bytes,
        page_size_bytes,
    ) = if perf_ok {
        let ps = perf.PageSize as u64;
        (
            (perf.CommitTotal as u64).saturating_mul(ps),
            (perf.CommitLimit as u64).saturating_mul(ps),
            (perf.CommitPeak as u64).saturating_mul(ps),
            (perf.SystemCache as u64).saturating_mul(ps),
            (perf.KernelTotal as u64).saturating_mul(ps),
            (perf.KernelPaged as u64).saturating_mul(ps),
            (perf.KernelNonpaged as u64).saturating_mul(ps),
            ps,
        )
    } else {
        (0, 0, 0, 0, 0, 0, 0, 4096)
    };

    MemorySnapshotData {
        total_physical_bytes: total_physical,
        available_physical_bytes: avail_physical,
        used_physical_bytes: used_physical,
        usage_percent,
        hardware_reserved_bytes,
        committed_bytes,
        commit_limit_bytes,
        commit_peak_bytes,
        page_file_total_bytes: page_file_total,
        page_file_available_bytes: page_file_avail,
        page_file_used_bytes: page_file_used,
        system_cache_bytes,
        kernel_total_bytes,
        kernel_paged_bytes,
        kernel_nonpaged_bytes,
        page_size_bytes,
        availability: MetricAvailability::Available,
    }
}

fn smbios_string(table_bytes: &[u8], struct_len: usize, index: u8) -> Option<String> {
    if index == 0 {
        return None;
    }
    let mut cur = struct_len;
    let mut cur_idx = 1u8;
    while cur < table_bytes.len() {
        let rest = &table_bytes[cur..];
        if rest.first() == Some(&0) {
            break;
        }
        let end = rest.iter().position(|&b| b == 0).unwrap_or(rest.len());
        if cur_idx == index {
            let s = String::from_utf8_lossy(&rest[..end]).trim().to_string();
            return if s.is_empty() || s == "None" || s == "Unknown" || s == "NO DIMM" {
                None
            } else {
                Some(s)
            };
        }
        cur += end + 1;
        cur_idx = cur_idx.saturating_add(1);
    }
    None
}

fn smbios_memory_type_label(code: u8) -> &'static str {
    match code {
        0x14 => "DDR",
        0x15 => "DDR2",
        0x18 => "DDR3",
        0x1A => "DDR4",
        0x1B => "LPDDR",
        0x1C => "LPDDR2",
        0x1D => "LPDDR3",
        0x1E => "LPDDR4",
        0x22 => "DDR5",
        0x23 => "LPDDR5",
        _ => "DRAM",
    }
}

/// Parses SMBIOS Type 17 Memory Device entries directly from firmware table (`RSMB`).
pub fn collect_smbios_memory_dimms() -> Vec<MemoryDimmInfo> {
    const RSMB_SIG: u32 = 0x5253_4D42;
    let size = unsafe { GetSystemFirmwareTable(RSMB_SIG, 0, null_mut(), 0) };
    if size <= 8 {
        return Vec::new();
    }
    let mut buf = vec![0u8; size as usize];
    let read = unsafe { GetSystemFirmwareTable(RSMB_SIG, 0, buf.as_mut_ptr().cast(), size) };
    if read <= 8 {
        return Vec::new();
    }
    // RawSMBIOSData header is 8 bytes: Used20CallingMethod, Major, Minor, DmiRevision, Length(u32)
    let data = &buf[8..];
    let mut pos = 0usize;
    let mut out = Vec::new();

    while pos + 4 <= data.len() {
        let typ = data[pos];
        let len = data[pos + 1] as usize;
        if len < 4 || pos + len > data.len() {
            break;
        }
        // Find double-null terminator after formatted section
        let mut next = pos + len;
        while next + 1 < data.len() {
            if data[next] == 0 && data[next + 1] == 0 {
                next += 2;
                break;
            }
            next += 1;
        }
        if next > data.len() {
            break;
        }
        let entry = &data[pos..next];
        if typ == 17 && len >= 0x1B {
            let size_raw = u16::from_le_bytes([entry[0x0C], entry[0x0D]]);
            let capacity_bytes: u64 = if size_raw == 0 || size_raw == 0xFFFF {
                0
            } else if size_raw == 0x7FFF && len >= 0x20 {
                let ext_mb =
                    u32::from_le_bytes([entry[0x1C], entry[0x1D], entry[0x1E], entry[0x1F]])
                        & 0x7FFF_FFFF;
                (ext_mb as u64).saturating_mul(1024 * 1024)
            } else if (size_raw & 0x8000) != 0 {
                ((size_raw & 0x7FFF) as u64).saturating_mul(1024)
            } else {
                (size_raw as u64).saturating_mul(1024 * 1024)
            };

            if capacity_bytes > 0 {
                let locator = smbios_string(entry, len, entry[0x10])
                    .unwrap_or_else(|| format!("DIMM {}", out.len() + 1));
                let mem_type = smbios_memory_type_label(entry[0x12]).to_string();
                let speed_raw = u16::from_le_bytes([entry[0x15], entry[0x16]]);
                let speed_mts = if len >= 0x58 && speed_raw == 0xFFFF {
                    let ext =
                        u32::from_le_bytes([entry[0x54], entry[0x55], entry[0x56], entry[0x57]]);
                    if ext > 0 {
                        Some(ext)
                    } else {
                        None
                    }
                } else if speed_raw > 0 && speed_raw != 0xFFFF {
                    Some(speed_raw as u32)
                } else {
                    None
                };
                let manufacturer = if len > 0x17 {
                    smbios_string(entry, len, entry[0x17])
                } else {
                    None
                };

                out.push(MemoryDimmInfo {
                    locator,
                    manufacturer,
                    capacity_bytes,
                    speed_mts,
                    memory_type: mem_type,
                });
            }
        }
        pos = next;
    }

    out
}
