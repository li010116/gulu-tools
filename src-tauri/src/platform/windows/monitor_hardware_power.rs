#![allow(unsafe_code)]

use std::ffi::OsString;
use std::os::windows::ffi::OsStrExt;
use std::ptr::null_mut;

use serde::{Deserialize, Serialize};
use windows_sys::Win32::System::Power::{
    CallNtPowerInformation, GetSystemPowerStatus, SystemBatteryState, SYSTEM_POWER_STATUS,
};
use windows_sys::Win32::System::Registry::{
    RegCloseKey, RegOpenKeyExW, RegQueryValueExW, HKEY_LOCAL_MACHINE, KEY_READ, REG_DWORD, REG_SZ,
};
use windows_sys::Win32::System::SystemInformation::{ComputerNameDnsHostname, GetComputerNameExW};

use super::monitor_cpu::MetricAvailability;

#[repr(C)]
#[allow(non_snake_case)]
struct WinSystemBatteryState {
    AcOnLine: u8,
    BatteryPresent: u8,
    Charging: u8,
    Discharging: u8,
    Spare1: [u8; 3],
    Tag: u8,
    MaxCapacity: u32,
    RemainingCapacity: u32,
    Rate: i32,
    EstimatedTime: u32,
    DefaultAlert1: u32,
    DefaultAlert2: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SystemAndMotherboardInfo {
    pub host_name: String,
    pub os_name: String,
    pub os_version: String,
    pub os_build: String,
    pub motherboard_manufacturer: Option<String>,
    pub motherboard_product: Option<String>,
    pub system_manufacturer: Option<String>,
    pub system_product: Option<String>,
    pub bios_vendor: Option<String>,
    pub bios_version: Option<String>,
    pub bios_release_date: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PowerBatterySnapshot {
    pub has_battery: bool,
    pub ac_online: Option<bool>,
    pub charging_status: String,
    pub charge_percent: Option<u8>,
    pub estimated_remaining_seconds: Option<u32>,
    pub max_capacity_mwh: Option<u32>,
    pub remaining_capacity_mwh: Option<u32>,
    pub charge_rate_mw: Option<i32>,
    pub availability: MetricAvailability,
    pub note_key: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SensorReading {
    pub id: String,
    pub label: String,
    pub category: String, // "temperature" | "fan" | "power" | "clock"
    pub value: Option<f64>,
    pub unit: String,
    pub source: String,
    pub availability: MetricAvailability,
    pub note_key: Option<String>,
}

fn to_wide(s: &str) -> Vec<u16> {
    OsString::from(s)
        .encode_wide()
        .chain(std::iter::once(0))
        .collect()
}

fn read_reg_string(subkey: &str, value_name: &str) -> Option<String> {
    let wsub = to_wide(subkey);
    let mut hkey = null_mut();
    if unsafe { RegOpenKeyExW(HKEY_LOCAL_MACHINE, wsub.as_ptr(), 0, KEY_READ, &mut hkey) } != 0
        || hkey.is_null()
    {
        return None;
    }
    let wval = to_wide(value_name);
    let mut typ = 0u32;
    let mut buf = vec![0u16; 256];
    let mut size = (buf.len() * 2) as u32;
    let rc = unsafe {
        RegQueryValueExW(
            hkey,
            wval.as_ptr(),
            null_mut(),
            &mut typ,
            buf.as_mut_ptr().cast::<u8>(),
            &mut size,
        )
    };
    unsafe {
        RegCloseKey(hkey);
    }
    if rc == 0 && typ == REG_SZ {
        let count = (size as usize) / 2;
        let end = buf[..count.min(buf.len())]
            .iter()
            .position(|&c| c == 0)
            .unwrap_or(count.min(buf.len()));
        let s = String::from_utf16_lossy(&buf[..end]).trim().to_string();
        if !s.is_empty() && s != "System Product Name" && s != "To be filled by O.E.M." {
            return Some(s);
        }
    }
    None
}

fn read_reg_dword(subkey: &str, value_name: &str) -> Option<u32> {
    let wsub = to_wide(subkey);
    let mut hkey = null_mut();
    if unsafe { RegOpenKeyExW(HKEY_LOCAL_MACHINE, wsub.as_ptr(), 0, KEY_READ, &mut hkey) } != 0
        || hkey.is_null()
    {
        return None;
    }
    let wval = to_wide(value_name);
    let mut typ = 0u32;
    let mut val = 0u32;
    let mut size = std::mem::size_of::<u32>() as u32;
    let rc = unsafe {
        RegQueryValueExW(
            hkey,
            wval.as_ptr(),
            null_mut(),
            &mut typ,
            (&mut val as *mut u32).cast::<u8>(),
            &mut size,
        )
    };
    unsafe {
        RegCloseKey(hkey);
    }
    if rc == 0 && typ == REG_DWORD {
        Some(val)
    } else {
        None
    }
}

pub fn collect_system_and_motherboard_info() -> SystemAndMotherboardInfo {
    let mut name_buf = vec![0u16; 128];
    let mut size = name_buf.len() as u32;
    let host_name =
        if unsafe { GetComputerNameExW(ComputerNameDnsHostname, name_buf.as_mut_ptr(), &mut size) }
            != 0
        {
            String::from_utf16_lossy(&name_buf[..size as usize])
        } else {
            "Windows-PC".to_string()
        };

    const NT_CV: &str = "SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion";
    let product_name =
        read_reg_string(NT_CV, "ProductName").unwrap_or_else(|| "Microsoft Windows".to_string());
    let build_str = read_reg_string(NT_CV, "CurrentBuildNumber")
        .or_else(|| read_reg_string(NT_CV, "CurrentBuild"))
        .unwrap_or_else(|| "0".to_string());
    let build_num: u32 = build_str.parse().unwrap_or(0);
    let display_ver = read_reg_string(NT_CV, "DisplayVersion").unwrap_or_default();
    let ubr = read_reg_dword(NT_CV, "UBR");

    // Windows 11 builds >= 22000 still carry "Windows 10 ..." in Registry ProductName for compat.
    let os_name = if build_num >= 22000 {
        product_name.replace("Windows 10", "Windows 11")
    } else {
        product_name
    };
    let os_build = match ubr {
        Some(rev) => format!("{build_str}.{rev}"),
        None => build_str,
    };

    const BIOS_KEY: &str = "HARDWARE\\DESCRIPTION\\System\\BIOS";
    SystemAndMotherboardInfo {
        host_name,
        os_name,
        os_version: display_ver,
        os_build,
        motherboard_manufacturer: read_reg_string(BIOS_KEY, "BaseBoardManufacturer"),
        motherboard_product: read_reg_string(BIOS_KEY, "BaseBoardProduct"),
        system_manufacturer: read_reg_string(BIOS_KEY, "SystemManufacturer"),
        system_product: read_reg_string(BIOS_KEY, "SystemProductName"),
        bios_vendor: read_reg_string(BIOS_KEY, "BIOSVendor"),
        bios_version: read_reg_string(BIOS_KEY, "BIOSVersion"),
        bios_release_date: read_reg_string(BIOS_KEY, "BIOSReleaseDate"),
    }
}

pub fn collect_power_battery_snapshot() -> PowerBatterySnapshot {
    let mut sps: SYSTEM_POWER_STATUS = unsafe { std::mem::zeroed() };
    if unsafe { GetSystemPowerStatus(&mut sps) } == 0 {
        return PowerBatterySnapshot {
            has_battery: false,
            ac_online: None,
            charging_status: "unknown".to_string(),
            charge_percent: None,
            estimated_remaining_seconds: None,
            max_capacity_mwh: None,
            remaining_capacity_mwh: None,
            charge_rate_mw: None,
            availability: MetricAvailability::CollectionFailed,
            note_key: "monitor:power.queryFailed".to_string(),
        };
    }

    let ac_online = match sps.ACLineStatus {
        0 => Some(false),
        1 => Some(true),
        _ => None,
    };

    // Bit 128 = No system battery (desktop workstation).
    if (sps.BatteryFlag & 128) != 0 {
        return PowerBatterySnapshot {
            has_battery: false,
            ac_online,
            charging_status: "noBattery".to_string(),
            charge_percent: None,
            estimated_remaining_seconds: None,
            max_capacity_mwh: None,
            remaining_capacity_mwh: None,
            charge_rate_mw: None,
            availability: MetricAvailability::UnsupportedHardware,
            note_key: "monitor:power.desktopNoBattery".to_string(),
        };
    }

    let charge_percent = if sps.BatteryLifePercent <= 100 {
        Some(sps.BatteryLifePercent)
    } else {
        None
    };

    let mut nt_bat: WinSystemBatteryState = unsafe { std::mem::zeroed() };
    let nt_rc = unsafe {
        CallNtPowerInformation(
            SystemBatteryState,
            null_mut(),
            0,
            (&mut nt_bat as *mut WinSystemBatteryState).cast(),
            std::mem::size_of::<WinSystemBatteryState>() as u32,
        )
    };

    let (max_cap, rem_cap, rate_mw, est_sec, charging_status) =
        if nt_rc == 0 && nt_bat.BatteryPresent != 0 {
            let status = if nt_bat.Charging != 0 {
                "charging"
            } else if nt_bat.Discharging != 0 {
                "discharging"
            } else if nt_bat.AcOnLine != 0 {
                "acFull"
            } else {
                "idle"
            };
            let est = if nt_bat.EstimatedTime != 0 && nt_bat.EstimatedTime != u32::MAX {
                Some(nt_bat.EstimatedTime)
            } else if sps.BatteryLifeTime != u32::MAX {
                Some(sps.BatteryLifeTime)
            } else {
                None
            };
            (
                if nt_bat.MaxCapacity > 0 {
                    Some(nt_bat.MaxCapacity)
                } else {
                    None
                },
                if nt_bat.RemainingCapacity > 0 || nt_bat.MaxCapacity > 0 {
                    Some(nt_bat.RemainingCapacity)
                } else {
                    None
                },
                Some(nt_bat.Rate),
                est,
                status.to_string(),
            )
        } else {
            let status = if (sps.BatteryFlag & 8) != 0 {
                "charging"
            } else if ac_online == Some(false) {
                "discharging"
            } else if ac_online == Some(true) {
                "acFull"
            } else {
                "unknown"
            };
            (
                None,
                None,
                None,
                if sps.BatteryLifeTime != u32::MAX {
                    Some(sps.BatteryLifeTime)
                } else {
                    None
                },
                status.to_string(),
            )
        };

    PowerBatterySnapshot {
        has_battery: true,
        ac_online,
        charging_status,
        charge_percent,
        estimated_remaining_seconds: est_sec,
        max_capacity_mwh: max_cap,
        remaining_capacity_mwh: rem_cap,
        charge_rate_mw: rate_mw,
        availability: MetricAvailability::Available,
        note_key: "monitor:power.osEstimateNote".to_string(),
    }
}
