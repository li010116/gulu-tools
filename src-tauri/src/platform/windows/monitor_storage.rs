#![allow(unsafe_code)]

use std::collections::HashMap;
use std::ffi::OsString;
use std::os::windows::ffi::{OsStrExt, OsStringExt};
use std::ptr::{null, null_mut};

use serde::{Deserialize, Serialize};
use windows_sys::Win32::Foundation::{CloseHandle, HANDLE, INVALID_HANDLE_VALUE};
use windows_sys::Win32::Storage::FileSystem::{
    CreateFileW, GetDiskFreeSpaceExW, GetDriveTypeW, GetLogicalDriveStringsW,
    GetVolumeInformationW, FILE_SHARE_READ, FILE_SHARE_WRITE, OPEN_EXISTING,
};
use windows_sys::Win32::System::Ioctl::{
    PropertyStandardQuery, StorageDeviceProperty, StorageDeviceSeekPenaltyProperty,
    DEVICE_SEEK_PENALTY_DESCRIPTOR, GET_LENGTH_INFORMATION, IOCTL_DISK_GET_LENGTH_INFO,
    IOCTL_STORAGE_QUERY_PROPERTY, STORAGE_DEVICE_DESCRIPTOR, STORAGE_PROPERTY_QUERY,
};
use windows_sys::Win32::System::Performance::{
    PdhAddEnglishCounterW, PdhCloseQuery, PdhCollectQueryData, PdhGetFormattedCounterArrayW,
    PdhOpenQueryW, PDH_FMT_COUNTERVALUE_ITEM_W, PDH_FMT_DOUBLE,
};
use windows_sys::Win32::System::IO::DeviceIoControl;

use super::monitor_cpu::MetricAvailability;

const DRIVE_REMOVABLE: u32 = 2;
const DRIVE_FIXED: u32 = 3;
const PDH_MORE_DATA: i32 = 0x8000_07D2u32 as i32;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LogicalVolumeInfo {
    pub id: String,
    pub mount_point: String,
    pub label: String,
    pub file_system: String,
    pub drive_type: String,
    pub total_bytes: u64,
    pub available_bytes: u64,
    pub used_bytes: u64,
    pub usage_percent: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PhysicalDiskStatic {
    pub index: u32,
    pub id: String,
    pub model: String,
    pub bus_type: String,
    pub media_type: String,
    pub capacity_bytes: Option<u64>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PhysicalDiskSample {
    pub index: u32,
    pub id: String,
    pub model: String,
    pub bus_type: String,
    pub media_type: String,
    pub capacity_bytes: Option<u64>,
    pub read_bytes_per_sec: Option<f64>,
    pub write_bytes_per_sec: Option<f64>,
    pub read_iops: Option<f64>,
    pub write_iops: Option<f64>,
    pub active_time_percent: Option<f64>,
    pub avg_response_ms: Option<f64>,
    pub queue_length: Option<f64>,
    pub availability: MetricAvailability,
    pub temperature_c: Option<f64>,
}

struct OwnedHandle(HANDLE);
impl Drop for OwnedHandle {
    fn drop(&mut self) {
        if !self.0.is_null() && self.0 != INVALID_HANDLE_VALUE {
            unsafe {
                CloseHandle(self.0);
            }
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

fn bus_type_name(code: u32) -> &'static str {
    match code {
        1 => "SCSI",
        2 => "ATAPI",
        3 => "ATA",
        7 => "USB",
        8 => "RAID",
        11 => "SATA",
        12 => "SAS",
        17 => "NVMe",
        _ => "Storage",
    }
}

pub fn collect_logical_volumes() -> Vec<LogicalVolumeInfo> {
    let mut buf = vec![0u16; 512];
    let len = unsafe { GetLogicalDriveStringsW(buf.len() as u32, buf.as_mut_ptr()) };
    if len == 0 {
        return Vec::new();
    }

    let mut volumes = Vec::new();
    let mut start = 0usize;
    let slice = &buf[..(len as usize).min(buf.len())];
    for (idx, &ch) in slice.iter().enumerate() {
        if ch == 0 {
            if idx > start {
                let mount = OsString::from_wide(&slice[start..idx])
                    .to_string_lossy()
                    .to_string();
                let wide_mount = to_wide(&mount);
                let dtype = unsafe { GetDriveTypeW(wide_mount.as_ptr()) };
                if dtype == DRIVE_FIXED || dtype == DRIVE_REMOVABLE {
                    let mut vol_name = vec![0u16; 128];
                    let mut fs_name = vec![0u16; 64];
                    let mut serial = 0u32;
                    let mut max_comp = 0u32;
                    let mut flags = 0u32;

                    let info_ok = unsafe {
                        GetVolumeInformationW(
                            wide_mount.as_ptr(),
                            vol_name.as_mut_ptr(),
                            vol_name.len() as u32,
                            &mut serial,
                            &mut max_comp,
                            &mut flags,
                            fs_name.as_mut_ptr(),
                            fs_name.len() as u32,
                        )
                    } != 0;

                    let label = if info_ok {
                        let end = vol_name.iter().position(|&c| c == 0).unwrap_or(0);
                        OsString::from_wide(&vol_name[..end])
                            .to_string_lossy()
                            .to_string()
                    } else {
                        String::new()
                    };

                    let file_system = if info_ok {
                        let end = fs_name.iter().position(|&c| c == 0).unwrap_or(0);
                        OsString::from_wide(&fs_name[..end])
                            .to_string_lossy()
                            .to_string()
                    } else {
                        "Unknown".to_string()
                    };

                    let mut avail_caller = 0u64;
                    let mut total_bytes = 0u64;
                    let mut total_free = 0u64;
                    let space_ok = unsafe {
                        GetDiskFreeSpaceExW(
                            wide_mount.as_ptr(),
                            &mut avail_caller,
                            &mut total_bytes,
                            &mut total_free,
                        )
                    } != 0;

                    if space_ok && total_bytes > 0 {
                        let used = total_bytes.saturating_sub(total_free);
                        let usage_percent =
                            ((used as f64 / total_bytes as f64) * 100.0).clamp(0.0, 100.0);
                        volumes.push(LogicalVolumeInfo {
                            id: mount.trim_end_matches('\\').to_string(),
                            mount_point: mount,
                            label,
                            file_system,
                            drive_type: if dtype == DRIVE_REMOVABLE {
                                "Removable".to_string()
                            } else {
                                "Fixed".to_string()
                            },
                            total_bytes,
                            available_bytes: avail_caller,
                            used_bytes: used,
                            usage_percent,
                        });
                    }
                }
            }
            start = idx + 1;
        }
    }
    volumes
}

pub fn enumerate_physical_disks_static() -> Vec<PhysicalDiskStatic> {
    let mut out = Vec::new();
    for idx in 0..16u32 {
        let path = format!("\\\\.\\PhysicalDrive{idx}");
        let wpath = to_wide(&path);
        let handle = unsafe {
            CreateFileW(
                wpath.as_ptr(),
                0, // FILE_READ_ATTRIBUTES / metadata query without requiring Administrator
                FILE_SHARE_READ | FILE_SHARE_WRITE,
                null(),
                OPEN_EXISTING,
                0,
                null_mut(),
            )
        };
        if handle == INVALID_HANDLE_VALUE || handle.is_null() {
            continue;
        }
        let _guard = OwnedHandle(handle);

        let mut query = STORAGE_PROPERTY_QUERY {
            PropertyId: StorageDeviceProperty,
            QueryType: PropertyStandardQuery,
            AdditionalParameters: [0],
        };
        let mut desc_buf = vec![0u8; 1024];
        let mut returned = 0u32;
        let ok = unsafe {
            DeviceIoControl(
                handle,
                IOCTL_STORAGE_QUERY_PROPERTY,
                (&mut query as *mut STORAGE_PROPERTY_QUERY).cast(),
                std::mem::size_of::<STORAGE_PROPERTY_QUERY>() as u32,
                desc_buf.as_mut_ptr().cast(),
                desc_buf.len() as u32,
                &mut returned,
                null_mut(),
            )
        } != 0;

        let (model, bus_type) =
            if ok && (returned as usize) >= std::mem::size_of::<STORAGE_DEVICE_DESCRIPTOR>() {
                let desc = unsafe { &*(desc_buf.as_ptr().cast::<STORAGE_DEVICE_DESCRIPTOR>()) };
                let read_cstr = |offset: u32| -> String {
                    let off = offset as usize;
                    if off == 0 || off >= desc_buf.len() {
                        return String::new();
                    }
                    let slice = &desc_buf[off..];
                    let end = slice.iter().position(|&b| b == 0).unwrap_or(slice.len());
                    String::from_utf8_lossy(&slice[..end]).trim().to_string()
                };
                let vendor = read_cstr(desc.VendorIdOffset);
                let product = read_cstr(desc.ProductIdOffset);
                let model = match (vendor.is_empty(), product.is_empty()) {
                    (false, false) => format!("{vendor} {product}"),
                    (true, false) => product,
                    (false, true) => vendor,
                    (true, true) => format!("PhysicalDrive{idx}"),
                };
                (model, bus_type_name(desc.BusType as u32).to_string())
            } else {
                (format!("PhysicalDrive{idx}"), "Storage".to_string())
            };

        let mut seek_query = STORAGE_PROPERTY_QUERY {
            PropertyId: StorageDeviceSeekPenaltyProperty,
            QueryType: PropertyStandardQuery,
            AdditionalParameters: [0],
        };
        let mut seek_desc: DEVICE_SEEK_PENALTY_DESCRIPTOR = unsafe { std::mem::zeroed() };
        let mut seek_ret = 0u32;
        let seek_ok = unsafe {
            DeviceIoControl(
                handle,
                IOCTL_STORAGE_QUERY_PROPERTY,
                (&mut seek_query as *mut STORAGE_PROPERTY_QUERY).cast(),
                std::mem::size_of::<STORAGE_PROPERTY_QUERY>() as u32,
                (&mut seek_desc as *mut DEVICE_SEEK_PENALTY_DESCRIPTOR).cast(),
                std::mem::size_of::<DEVICE_SEEK_PENALTY_DESCRIPTOR>() as u32,
                &mut seek_ret,
                null_mut(),
            )
        } != 0;
        let media_type = if bus_type == "NVMe" {
            "NVMe SSD".to_string()
        } else if seek_ok {
            if !seek_desc.IncursSeekPenalty {
                "SSD".to_string()
            } else {
                "HDD".to_string()
            }
        } else {
            "Disk".to_string()
        };

        let mut len_info: GET_LENGTH_INFORMATION = unsafe { std::mem::zeroed() };
        let mut len_ret = 0u32;
        let len_ok = unsafe {
            DeviceIoControl(
                handle,
                IOCTL_DISK_GET_LENGTH_INFO,
                null(),
                0,
                (&mut len_info as *mut GET_LENGTH_INFORMATION).cast(),
                std::mem::size_of::<GET_LENGTH_INFORMATION>() as u32,
                &mut len_ret,
                null_mut(),
            )
        } != 0;
        let capacity_bytes = if len_ok && len_info.Length > 0 {
            Some(len_info.Length as u64)
        } else {
            None
        };

        out.push(PhysicalDiskStatic {
            index: idx,
            id: format!("disk-{idx}"),
            model,
            bus_type,
            media_type,
            capacity_bytes,
        });
    }
    out
}

#[derive(Debug)]
pub struct DiskSampler {
    pdh_query: isize,
    read_bytes_counter: isize,
    write_bytes_counter: isize,
    reads_counter: isize,
    writes_counter: isize,
    active_time_counter: isize,
    avg_sec_counter: isize,
    queue_counter: isize,
    pdh_primed: bool,
}

impl Default for DiskSampler {
    fn default() -> Self {
        let mut pdh_query = null_mut();
        let opened = unsafe { PdhOpenQueryW(null(), 0, &mut pdh_query) };
        let mut s = Self {
            pdh_query: if opened == 0 { pdh_query as isize } else { 0 },
            read_bytes_counter: 0,
            write_bytes_counter: 0,
            reads_counter: 0,
            writes_counter: 0,
            active_time_counter: 0,
            avg_sec_counter: 0,
            queue_counter: 0,
            pdh_primed: false,
        };
        if s.pdh_query != 0 {
            s.read_bytes_counter =
                add_counter(s.pdh_query, "\\PhysicalDisk(*)\\Disk Read Bytes/sec");
            s.write_bytes_counter =
                add_counter(s.pdh_query, "\\PhysicalDisk(*)\\Disk Write Bytes/sec");
            s.reads_counter = add_counter(s.pdh_query, "\\PhysicalDisk(*)\\Disk Reads/sec");
            s.writes_counter = add_counter(s.pdh_query, "\\PhysicalDisk(*)\\Disk Writes/sec");
            s.active_time_counter = add_counter(s.pdh_query, "\\PhysicalDisk(*)\\% Disk Time");
            s.avg_sec_counter =
                add_counter(s.pdh_query, "\\PhysicalDisk(*)\\Avg. Disk sec/Transfer");
            s.queue_counter =
                add_counter(s.pdh_query, "\\PhysicalDisk(*)\\Current Disk Queue Length");
            unsafe {
                PdhCollectQueryData(s.pdh_query as _);
            }
            s.pdh_primed = true;
        }
        s
    }
}

impl Drop for DiskSampler {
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

fn read_disk_array(counter: isize) -> HashMap<u32, f64> {
    let mut out = HashMap::new();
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
        let name = unsafe { from_wide_ptr(item.szName) };
        if name.trim() == "_Total" {
            continue;
        }
        // PDH PhysicalDisk instance names look like "0 C: D:" -> leading integer is disk index
        if let Some(first_tok) = name.split_whitespace().next() {
            if let Ok(disk_idx) = first_tok.parse::<u32>() {
                if item.FmtValue.CStatus <= 1 {
                    let val = unsafe { item.FmtValue.Anonymous.doubleValue };
                    if val.is_finite() {
                        out.insert(disk_idx, val.max(0.0));
                    }
                }
            }
        }
    }
    out
}

impl DiskSampler {
    pub fn sample(&mut self, static_disks: &[PhysicalDiskStatic]) -> Vec<PhysicalDiskSample> {
        let mut collected = false;
        if self.pdh_query != 0 && self.pdh_primed {
            collected = unsafe { PdhCollectQueryData(self.pdh_query as _) } == 0;
        }

        let read_bps = if collected {
            read_disk_array(self.read_bytes_counter)
        } else {
            HashMap::new()
        };
        let write_bps = if collected {
            read_disk_array(self.write_bytes_counter)
        } else {
            HashMap::new()
        };
        let read_iops = if collected {
            read_disk_array(self.reads_counter)
        } else {
            HashMap::new()
        };
        let write_iops = if collected {
            read_disk_array(self.writes_counter)
        } else {
            HashMap::new()
        };
        let active_pct = if collected {
            read_disk_array(self.active_time_counter)
        } else {
            HashMap::new()
        };
        let avg_sec = if collected {
            read_disk_array(self.avg_sec_counter)
        } else {
            HashMap::new()
        };
        let queue_len = if collected {
            read_disk_array(self.queue_counter)
        } else {
            HashMap::new()
        };

        static_disks
            .iter()
            .map(|disk| {
                let avail = if !collected {
                    MetricAvailability::FirstSample
                } else if read_bps.contains_key(&disk.index) {
                    MetricAvailability::Available
                } else {
                    MetricAvailability::Unavailable
                };
                PhysicalDiskSample {
                    index: disk.index,
                    id: disk.id.clone(),
                    model: disk.model.clone(),
                    bus_type: disk.bus_type.clone(),
                    media_type: disk.media_type.clone(),
                    capacity_bytes: disk.capacity_bytes,
                    read_bytes_per_sec: read_bps.get(&disk.index).copied(),
                    write_bytes_per_sec: write_bps.get(&disk.index).copied(),
                    read_iops: read_iops.get(&disk.index).copied(),
                    write_iops: write_iops.get(&disk.index).copied(),
                    active_time_percent: active_pct
                        .get(&disk.index)
                        .copied()
                        .map(|v| v.clamp(0.0, 100.0)),
                    avg_response_ms: avg_sec.get(&disk.index).copied().map(|s| s * 1000.0),
                    queue_length: queue_len.get(&disk.index).copied(),
                    availability: avail,
                    temperature_c: None,
                }
            })
            .collect()
    }
}
