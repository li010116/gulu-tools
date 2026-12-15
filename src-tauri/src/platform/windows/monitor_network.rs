use std::collections::HashMap;
use std::ffi::c_void;
use std::fs;
use std::net::{IpAddr, Ipv4Addr, Ipv6Addr};
use std::path::PathBuf;
use std::ptr::{null, null_mut};
use std::time::Instant;

use serde::{Deserialize, Serialize};
use windows_sys::Win32::Foundation::{
    ERROR_ACCESS_DENIED, ERROR_BUFFER_OVERFLOW, ERROR_SUCCESS, NO_ERROR,
};
use windows_sys::Win32::NetworkManagement::IpHelper::{
    FreeMibTable, GetAdaptersAddresses, GetBestRoute2, GetIfTable2, GetIpForwardTable2,
    GAA_FLAG_INCLUDE_GATEWAYS, GAA_FLAG_INCLUDE_PREFIX, MIB_IF_ROW2, MIB_IF_TABLE2,
    MIB_IPFORWARD_ROW2, MIB_IPFORWARD_TABLE2,
};
use windows_sys::Win32::NetworkManagement::Ndis::IF_OPER_STATUS;
use windows_sys::Win32::NetworkManagement::WiFi::{
    wlan_interface_state_connected, wlan_intf_opcode_current_connection, WlanCloseHandle,
    WlanEnumInterfaces, WlanFreeMemory, WlanOpenHandle, WlanQueryInterface,
    WLAN_CONNECTION_ATTRIBUTES, WLAN_INTERFACE_INFO_LIST,
};
use windows_sys::Win32::Networking::WinSock::{
    AF_INET, AF_INET6, AF_UNSPEC, SOCKADDR_IN, SOCKADDR_IN6, SOCKADDR_INET,
};

use super::monitor_cpu::MetricAvailability;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NetworkAdapterInfo {
    pub luid: u64,
    pub interface_index: u32,
    pub name: String,
    pub friendly_name: String,
    pub description: String,
    pub adapter_type: String,
    pub oper_status: String,
    pub is_up: bool,
    pub is_virtual: bool,
    pub is_loopback: bool,
    pub is_wifi: bool,
    pub mac_address: Option<String>,
    pub ipv4_addresses: Vec<String>,
    pub ipv6_addresses: Vec<String>,
    pub gateways: Vec<String>,
    pub dns_servers: Vec<String>,
    pub dhcp_enabled: bool,
    pub mtu: Option<u32>,
    pub link_speed_bps: Option<u64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NetworkAdapterSample {
    pub luid: u64,
    pub friendly_name: String,
    pub is_up: bool,
    pub is_virtual: bool,
    pub is_loopback: bool,
    pub upload_bytes_per_sec: Option<f64>,
    pub download_bytes_per_sec: Option<f64>,
    pub packets_sent_per_sec: Option<f64>,
    pub packets_recv_per_sec: Option<f64>,
    pub in_bytes_total: u64,
    pub out_bytes_total: u64,
    pub in_errors: u64,
    pub out_errors: u64,
    pub in_discards: u64,
    pub out_discards: u64,
    pub delta_rx_bytes: u64,
    pub delta_tx_bytes: u64,
    pub link_speed_bps: Option<u64>,
    pub availability: MetricAvailability,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WifiInterfaceSnapshot {
    pub interface_description: String,
    pub ssid: Option<String>,
    pub bssid: Option<String>,
    pub phy_type: Option<String>,
    pub signal_quality_percent: Option<u32>,
    pub rx_rate_kbps: Option<u32>,
    pub tx_rate_kbps: Option<u32>,
    pub security_enabled: Option<bool>,
    pub availability: MetricAvailability,
    pub note: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RouteEntryInfo {
    pub family: String,
    pub destination_prefix: String,
    pub next_hop: String,
    pub interface_luid: u64,
    pub interface_index: u32,
    pub metric: u32,
    pub protocol: String,
    pub is_loopback: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HostsEntryInfo {
    pub ip: String,
    pub hostnames: Vec<String>,
    pub line_number: usize,
    pub comment: Option<String>,
}

#[derive(Debug, Clone)]
struct PrevIfCounters {
    in_octets: u64,
    out_octets: u64,
    in_packets: u64,
    out_packets: u64,
    captured_at: Instant,
}

pub struct NetworkSampler {
    previous: HashMap<u64, PrevIfCounters>,
}

impl Default for NetworkSampler {
    fn default() -> Self {
        Self::new()
    }
}

impl NetworkSampler {
    pub fn new() -> Self {
        Self {
            previous: HashMap::new(),
        }
    }

    pub fn sample_adapters(&mut self) -> (Vec<NetworkAdapterInfo>, Vec<NetworkAdapterSample>) {
        let infos = enumerate_adapters();
        let if_rows = read_if_table2();
        let now = Instant::now();
        let mut samples = Vec::with_capacity(infos.len());

        for info in &infos {
            let row = if_rows.get(&info.luid);
            let (
                in_bytes,
                out_bytes,
                in_pkts,
                out_pkts,
                in_err,
                out_err,
                in_disc,
                out_disc,
                link_bps,
            ) = if let Some(r) = row {
                (
                    r.in_octets,
                    r.out_octets,
                    r.in_ucast_pkts.saturating_add(r.in_n_ucast_pkts),
                    r.out_ucast_pkts.saturating_add(r.out_n_ucast_pkts),
                    r.in_errors,
                    r.out_errors,
                    r.in_discards,
                    r.out_discards,
                    if r.receive_link_speed > 0 && r.receive_link_speed < u64::MAX / 2 {
                        Some(r.receive_link_speed)
                    } else {
                        info.link_speed_bps
                    },
                )
            } else {
                (0, 0, 0, 0, 0, 0, 0, 0, info.link_speed_bps)
            };

            let mut upload_bps = None;
            let mut download_bps = None;
            let mut pps_sent = None;
            let mut pps_recv = None;
            let mut delta_rx = 0u64;
            let mut delta_tx = 0u64;
            let mut availability = if row.is_some() {
                MetricAvailability::FirstSample
            } else {
                MetricAvailability::Unavailable
            };

            if row.is_some() {
                if let Some(prev) = self.previous.get(&info.luid) {
                    let dt = now.duration_since(prev.captured_at).as_secs_f64();
                    if dt > 0.05 && in_bytes >= prev.in_octets && out_bytes >= prev.out_octets {
                        delta_rx = in_bytes - prev.in_octets;
                        delta_tx = out_bytes - prev.out_octets;
                        download_bps = Some(delta_rx as f64 / dt);
                        upload_bps = Some(delta_tx as f64 / dt);
                        if in_pkts >= prev.in_packets && out_pkts >= prev.out_packets {
                            pps_recv = Some((in_pkts - prev.in_packets) as f64 / dt);
                            pps_sent = Some((out_pkts - prev.out_packets) as f64 / dt);
                        }
                        availability = MetricAvailability::Available;
                    }
                }
                self.previous.insert(
                    info.luid,
                    PrevIfCounters {
                        in_octets: in_bytes,
                        out_octets: out_bytes,
                        in_packets: in_pkts,
                        out_packets: out_pkts,
                        captured_at: now,
                    },
                );
            }

            samples.push(NetworkAdapterSample {
                luid: info.luid,
                friendly_name: info.friendly_name.clone(),
                is_up: info.is_up,
                is_virtual: info.is_virtual,
                is_loopback: info.is_loopback,
                upload_bytes_per_sec: upload_bps,
                download_bytes_per_sec: download_bps,
                packets_sent_per_sec: pps_sent,
                packets_recv_per_sec: pps_recv,
                in_bytes_total: in_bytes,
                out_bytes_total: out_bytes,
                in_errors: in_err,
                out_errors: out_err,
                in_discards: in_disc,
                out_discards: out_disc,
                delta_rx_bytes: delta_rx,
                delta_tx_bytes: delta_tx,
                link_speed_bps: link_bps,
                availability,
            });
        }

        (infos, samples)
    }
}

#[derive(Debug, Clone, Copy)]
struct RawIfRowStats {
    in_octets: u64,
    out_octets: u64,
    in_ucast_pkts: u64,
    in_n_ucast_pkts: u64,
    out_ucast_pkts: u64,
    out_n_ucast_pkts: u64,
    in_errors: u64,
    out_errors: u64,
    in_discards: u64,
    out_discards: u64,
    receive_link_speed: u64,
}

fn read_if_table2() -> HashMap<u64, RawIfRowStats> {
    let mut map = HashMap::new();
    let mut table: *mut MIB_IF_TABLE2 = null_mut();
    // SAFETY: GetIfTable2 allocates a MIB_IF_TABLE2 pointer which we free with FreeMibTable.
    let status = unsafe { GetIfTable2(&mut table) };
    if status != NO_ERROR || table.is_null() {
        return map;
    }

    // SAFETY: table is non-null and valid until FreeMibTable is called.
    unsafe {
        let count = (*table).NumEntries as usize;
        let rows_ptr: *const MIB_IF_ROW2 = (*table).Table.as_ptr();
        for idx in 0..count {
            let row = &*rows_ptr.add(idx);
            let luid = row.InterfaceLuid.Value;
            map.insert(
                luid,
                RawIfRowStats {
                    in_octets: row.InOctets,
                    out_octets: row.OutOctets,
                    in_ucast_pkts: row.InUcastPkts,
                    in_n_ucast_pkts: row.InNUcastPkts,
                    out_ucast_pkts: row.OutUcastPkts,
                    out_n_ucast_pkts: row.OutNUcastPkts,
                    in_errors: row.InErrors,
                    out_errors: row.OutErrors,
                    in_discards: row.InDiscards,
                    out_discards: row.OutDiscards,
                    receive_link_speed: row.ReceiveLinkSpeed,
                },
            );
        }
        FreeMibTable(table as *const c_void);
    }

    map
}

pub fn enumerate_adapters() -> Vec<NetworkAdapterInfo> {
    let flags = GAA_FLAG_INCLUDE_PREFIX | GAA_FLAG_INCLUDE_GATEWAYS;
    let mut size: u32 = 32 * 1024;
    let mut buf: Vec<u8> = vec![0u8; size as usize];

    for _ in 0..3 {
        let ptr = buf.as_mut_ptr() as *mut _;
        // SAFETY: Buffer size matches buf.len().
        let ret =
            unsafe { GetAdaptersAddresses(AF_UNSPEC as u32, flags, null_mut(), ptr, &mut size) };
        if ret == ERROR_SUCCESS {
            break;
        }
        if ret == ERROR_BUFFER_OVERFLOW && size > 0 {
            buf.resize(size as usize, 0);
            continue;
        }
        return Vec::new();
    }

    let mut result = Vec::new();
    let mut current = buf.as_ptr()
        as *const windows_sys::Win32::NetworkManagement::IpHelper::IP_ADAPTER_ADDRESSES_LH;

    // SAFETY: GetAdaptersAddresses succeeded and buffer holds linked list of adapter records.
    unsafe {
        while !current.is_null() {
            let a = &*current;
            let adapter_name = if !a.AdapterName.is_null() {
                std::ffi::CStr::from_ptr(a.AdapterName as *const i8)
                    .to_string_lossy()
                    .into_owned()
            } else {
                String::new()
            };
            let friendly_name = wide_ptr_to_string(a.FriendlyName);
            let description = wide_ptr_to_string(a.Description);

            let is_loopback = a.IfType == 24;
            let is_wifi = a.IfType == 71;
            let lower_desc = description.to_ascii_lowercase();
            let lower_name = friendly_name.to_ascii_lowercase();
            let is_virtual = is_loopback
                || a.IfType == 131
                || lower_desc.contains("virtual")
                || lower_desc.contains("vmware")
                || lower_desc.contains("virtualbox")
                || lower_desc.contains("hyper-v")
                || lower_desc.contains("vethernet")
                || lower_desc.contains("tap-")
                || lower_desc.contains("tun")
                || lower_desc.contains("wintun")
                || lower_desc.contains("wireguard")
                || lower_desc.contains("tailscale")
                || lower_desc.contains("clash")
                || lower_desc.contains("mihomo")
                || lower_desc.contains("npcap")
                || lower_desc.contains("loopback")
                || lower_desc.contains("qos packet scheduler")
                || lower_desc.contains("wfp")
                || lower_name.contains("vethernet")
                || lower_name.contains("loopback");

            let mac_address = if a.PhysicalAddressLength > 0 && a.PhysicalAddressLength <= 8 {
                let bytes = &a.PhysicalAddress[..a.PhysicalAddressLength as usize];
                if bytes.iter().all(|b| *b == 0) {
                    None
                } else {
                    Some(
                        bytes
                            .iter()
                            .map(|b| format!("{b:02X}"))
                            .collect::<Vec<_>>()
                            .join(":"),
                    )
                }
            } else {
                None
            };

            let mut ipv4_addresses = Vec::new();
            let mut ipv6_addresses = Vec::new();
            let mut unicast = a.FirstUnicastAddress;
            while !unicast.is_null() {
                let u = &*unicast;
                if let Some(ip) = sockaddr_to_ip(u.Address.lpSockaddr) {
                    let prefix = u.OnLinkPrefixLength;
                    match ip {
                        IpAddr::V4(v4) => ipv4_addresses.push(format!("{v4}/{prefix}")),
                        IpAddr::V6(v6) => ipv6_addresses.push(format!("{v6}/{prefix}")),
                    }
                }
                unicast = u.Next;
            }

            let mut dns_servers = Vec::new();
            let mut dns = a.FirstDnsServerAddress;
            while !dns.is_null() {
                let d = &*dns;
                if let Some(ip) = sockaddr_to_ip(d.Address.lpSockaddr) {
                    dns_servers.push(ip.to_string());
                }
                dns = d.Next;
            }

            let mut gateways = Vec::new();
            let mut gw = a.FirstGatewayAddress;
            while !gw.is_null() {
                let g = &*gw;
                if let Some(ip) = sockaddr_to_ip(g.Address.lpSockaddr) {
                    gateways.push(ip.to_string());
                }
                gw = g.Next;
            }

            let is_up = a.OperStatus == 1;
            let oper_status = format_oper_status(a.OperStatus).to_string();
            let adapter_type = format_if_type(a.IfType).to_string();
            let link_speed_bps = if a.ReceiveLinkSpeed > 0 && a.ReceiveLinkSpeed < u64::MAX / 2 {
                Some(a.ReceiveLinkSpeed)
            } else {
                None
            };
            let dhcp_enabled = (a.Anonymous2.Flags & 0x0004) != 0;
            let mtu = if a.Mtu > 0 { Some(a.Mtu) } else { None };
            let interface_index = a.Anonymous1.Anonymous.IfIndex;
            let luid = a.Luid.Value;

            result.push(NetworkAdapterInfo {
                luid,
                interface_index,
                name: adapter_name,
                friendly_name,
                description,
                adapter_type,
                oper_status,
                is_up,
                is_virtual,
                is_loopback,
                is_wifi,
                mac_address,
                ipv4_addresses,
                ipv6_addresses,
                gateways,
                dns_servers,
                dhcp_enabled,
                mtu,
                link_speed_bps,
            });

            current = a.Next;
        }
    }

    result.sort_by(|a, b| {
        b.is_up
            .cmp(&a.is_up)
            .then_with(|| a.is_virtual.cmp(&b.is_virtual))
            .then_with(|| a.is_loopback.cmp(&b.is_loopback))
            .then_with(|| a.friendly_name.cmp(&b.friendly_name))
    });
    result
}

pub fn collect_wifi_snapshots() -> Vec<WifiInterfaceSnapshot> {
    let mut client_handle: windows_sys::Win32::Foundation::HANDLE = null_mut();
    let mut negotiated_version: u32 = 0;

    // SAFETY: Valid pointers passed to WlanOpenHandle.
    let open_res =
        unsafe { WlanOpenHandle(2, null_mut(), &mut negotiated_version, &mut client_handle) };
    if open_res != ERROR_SUCCESS || client_handle.is_null() {
        return Vec::new();
    }

    let mut list_ptr: *mut WLAN_INTERFACE_INFO_LIST = null_mut();
    let mut results = Vec::new();

    // SAFETY: client_handle is valid, list_ptr is freed via WlanFreeMemory if non-null.
    unsafe {
        let enum_res = WlanEnumInterfaces(client_handle, null_mut(), &mut list_ptr);
        if enum_res == ERROR_SUCCESS && !list_ptr.is_null() {
            let count = (*list_ptr).dwNumberOfItems as usize;
            let items_ptr = (*list_ptr).InterfaceInfo.as_ptr();
            for idx in 0..count {
                let info = &*items_ptr.add(idx);
                let desc = wide_slice_to_string(&info.strInterfaceDescription);
                let mut data_size: u32 = 0;
                let mut data_ptr: *mut c_void = null_mut();
                let q_res = WlanQueryInterface(
                    client_handle,
                    &info.InterfaceGuid,
                    wlan_intf_opcode_current_connection,
                    null_mut(),
                    &mut data_size,
                    &mut data_ptr,
                    null_mut(),
                );
                if q_res == ERROR_SUCCESS && !data_ptr.is_null() {
                    let conn = &*(data_ptr as *const WLAN_CONNECTION_ATTRIBUTES);
                    let ssid_len = (conn.wlanAssociationAttributes.dot11Ssid.uSSIDLength as usize)
                        .min(conn.wlanAssociationAttributes.dot11Ssid.ucSSID.len());
                    let ssid_bytes = &conn.wlanAssociationAttributes.dot11Ssid.ucSSID[..ssid_len];
                    let ssid = String::from_utf8_lossy(ssid_bytes).trim().to_string();
                    let bssid_bytes = &conn.wlanAssociationAttributes.dot11Bssid;
                    let bssid = bssid_bytes
                        .iter()
                        .map(|b| format!("{b:02X}"))
                        .collect::<Vec<_>>()
                        .join(":");
                    let phy = format!("{:?}", conn.wlanAssociationAttributes.dot11PhyType);
                    results.push(WifiInterfaceSnapshot {
                        interface_description: desc,
                        ssid: if ssid.is_empty() { None } else { Some(ssid) },
                        bssid: Some(bssid),
                        phy_type: Some(phy),
                        signal_quality_percent: Some(
                            conn.wlanAssociationAttributes.wlanSignalQuality,
                        ),
                        rx_rate_kbps: Some(conn.wlanAssociationAttributes.ulRxRate),
                        tx_rate_kbps: Some(conn.wlanAssociationAttributes.ulTxRate),
                        security_enabled: Some(conn.wlanSecurityAttributes.bSecurityEnabled != 0),
                        availability: if conn.isState == wlan_interface_state_connected {
                            MetricAvailability::Available
                        } else {
                            MetricAvailability::Unavailable
                        },
                        note: None,
                    });
                    WlanFreeMemory(data_ptr);
                } else if q_res == ERROR_ACCESS_DENIED {
                    results.push(WifiInterfaceSnapshot {
                        interface_description: desc,
                        ssid: None,
                        bssid: None,
                        phy_type: None,
                        signal_quality_percent: None,
                        rx_rate_kbps: None,
                        tx_rate_kbps: None,
                        security_enabled: None,
                        availability: MetricAvailability::PermissionDenied,
                        note: Some(
                            "Windows location permission may be required to read Wi-Fi SSID/BSSID"
                                .to_string(),
                        ),
                    });
                } else {
                    results.push(WifiInterfaceSnapshot {
                        interface_description: desc,
                        ssid: None,
                        bssid: None,
                        phy_type: None,
                        signal_quality_percent: None,
                        rx_rate_kbps: None,
                        tx_rate_kbps: None,
                        security_enabled: None,
                        availability: MetricAvailability::Unavailable,
                        note: None,
                    });
                }
            }
            WlanFreeMemory(list_ptr as *const c_void);
        }
        WlanCloseHandle(client_handle, null_mut());
    }

    results
}

pub fn collect_routing_table(limit: usize) -> Vec<RouteEntryInfo> {
    let mut table: *mut MIB_IPFORWARD_TABLE2 = null_mut();
    // SAFETY: GetIpForwardTable2 allocates a table freed with FreeMibTable.
    let status = unsafe { GetIpForwardTable2(AF_UNSPEC, &mut table) };
    if status != NO_ERROR || table.is_null() {
        return Vec::new();
    }

    let mut entries = Vec::new();
    // SAFETY: table is non-null until FreeMibTable.
    unsafe {
        let count = ((*table).NumEntries as usize).min(limit.max(64));
        let rows_ptr: *const MIB_IPFORWARD_ROW2 = (*table).Table.as_ptr();
        for idx in 0..count {
            let row = &*rows_ptr.add(idx);
            let family_u16 = row.DestinationPrefix.Prefix.si_family;
            let family = if family_u16 == AF_INET {
                "IPv4"
            } else if family_u16 == AF_INET6 {
                "IPv6"
            } else {
                "Other"
            };
            let prefix_ip = sockaddr_inet_to_ip(&row.DestinationPrefix.Prefix)
                .map(|ip| ip.to_string())
                .unwrap_or_else(|| "0.0.0.0".to_string());
            let dest_prefix = format!("{prefix_ip}/{}", row.DestinationPrefix.PrefixLength);
            let next_hop = sockaddr_inet_to_ip(&row.NextHop)
                .map(|ip| ip.to_string())
                .unwrap_or_else(|| "0.0.0.0".to_string());
            entries.push(RouteEntryInfo {
                family: family.to_string(),
                destination_prefix: dest_prefix,
                next_hop,
                interface_luid: row.InterfaceLuid.Value,
                interface_index: row.InterfaceIndex,
                metric: row.Metric,
                protocol: format!("proto({})", row.Protocol),
                is_loopback: row.Loopback,
            });
        }
        FreeMibTable(table as *const c_void);
    }

    entries.sort_by(|a, b| {
        a.metric
            .cmp(&b.metric)
            .then_with(|| a.destination_prefix.cmp(&b.destination_prefix))
    });
    entries
}

pub fn resolve_best_route_for_ip(target_ip: IpAddr) -> Option<RouteEntryInfo> {
    let mut dest: SOCKADDR_INET = unsafe { std::mem::zeroed() };
    match target_ip {
        IpAddr::V4(v4) => {
            dest.si_family = AF_INET;
            dest.Ipv4.sin_family = AF_INET;
            dest.Ipv4.sin_addr.S_un.S_addr = u32::from_ne_bytes(v4.octets());
        }
        IpAddr::V6(v6) => {
            dest.si_family = AF_INET6;
            dest.Ipv6.sin6_family = AF_INET6;
            dest.Ipv6.sin6_addr.u.Byte = v6.octets();
        }
    }

    let mut best_route: MIB_IPFORWARD_ROW2 = unsafe { std::mem::zeroed() };
    let mut best_src: SOCKADDR_INET = unsafe { std::mem::zeroed() };
    let status =
        unsafe { GetBestRoute2(null(), 0, null(), &dest, 0, &mut best_route, &mut best_src) };
    if status != NO_ERROR {
        return None;
    }

    let (prefix_ip, next_hop, interface_luid) = unsafe {
        let p = sockaddr_inet_to_ip(&best_route.DestinationPrefix.Prefix)
            .map(|ip| ip.to_string())
            .unwrap_or_else(|| target_ip.to_string());
        let nh = sockaddr_inet_to_ip(&best_route.NextHop)
            .map(|ip| ip.to_string())
            .unwrap_or_else(|| "on-link".to_string());
        (p, nh, best_route.InterfaceLuid.Value)
    };

    Some(RouteEntryInfo {
        family: match target_ip {
            IpAddr::V4(_) => "IPv4".to_string(),
            IpAddr::V6(_) => "IPv6".to_string(),
        },
        destination_prefix: format!("{prefix_ip}/{}", best_route.DestinationPrefix.PrefixLength),
        next_hop,
        interface_luid,
        interface_index: best_route.InterfaceIndex,
        metric: best_route.Metric,
        protocol: format!("proto({})", best_route.Protocol),
        is_loopback: best_route.Loopback,
    })
}

pub fn read_windows_hosts_entries(limit: usize) -> Vec<HostsEntryInfo> {
    let sys_root = std::env::var("SystemRoot").unwrap_or_else(|_| "C:\\Windows".to_string());
    let path = PathBuf::from(sys_root)
        .join("System32")
        .join("drivers")
        .join("etc")
        .join("hosts");
    let Ok(content) = fs::read_to_string(path) else {
        return Vec::new();
    };
    let mut entries = Vec::new();
    for (idx, line) in content.lines().enumerate() {
        let trimmed = line.trim();
        if trimmed.is_empty() || trimmed.starts_with('#') {
            continue;
        }
        let (body, comment) = match trimmed.split_once('#') {
            Some((left, right)) => (left.trim(), Some(right.trim().to_string())),
            None => (trimmed, None),
        };
        let mut parts = body.split_whitespace();
        let Some(ip) = parts.next() else {
            continue;
        };
        let hostnames: Vec<String> = parts.map(|s| s.to_string()).collect();
        if hostnames.is_empty() {
            continue;
        }
        entries.push(HostsEntryInfo {
            ip: ip.to_string(),
            hostnames,
            line_number: idx + 1,
            comment,
        });
        if entries.len() >= limit {
            break;
        }
    }
    entries
}

pub fn default_dns_servers_from_adapters(adapters: &[NetworkAdapterInfo]) -> Vec<String> {
    let mut servers = Vec::new();
    for adapter in adapters {
        if !adapter.is_up || adapter.is_loopback {
            continue;
        }
        for dns in &adapter.dns_servers {
            if !servers.contains(dns) && !dns.starts_with("fec0:") {
                servers.push(dns.clone());
            }
        }
    }
    servers
}

fn format_oper_status(status: IF_OPER_STATUS) -> &'static str {
    match status {
        1 => "Up",
        2 => "Down",
        _ => "Other",
    }
}

fn format_if_type(if_type: u32) -> &'static str {
    match if_type {
        6 => "Ethernet",
        71 => "Wi-Fi",
        24 => "Loopback",
        131 => "Tunnel",
        _ => "Other",
    }
}

unsafe fn wide_ptr_to_string(ptr: *const u16) -> String {
    if ptr.is_null() {
        return String::new();
    }
    let mut len = 0usize;
    while len < 512 && *ptr.add(len) != 0 {
        len += 1;
    }
    String::from_utf16_lossy(std::slice::from_raw_parts(ptr, len))
}

fn wide_slice_to_string(slice: &[u16]) -> String {
    let len = slice.iter().position(|c| *c == 0).unwrap_or(slice.len());
    String::from_utf16_lossy(&slice[..len])
}

unsafe fn sockaddr_to_ip(
    sa: *const windows_sys::Win32::Networking::WinSock::SOCKADDR,
) -> Option<IpAddr> {
    if sa.is_null() {
        return None;
    }
    let family = (*sa).sa_family;
    if family == AF_INET {
        let sin = &*(sa as *const SOCKADDR_IN);
        let bytes = sin.sin_addr.S_un.S_addr.to_ne_bytes();
        Some(IpAddr::V4(Ipv4Addr::from(bytes)))
    } else if family == AF_INET6 {
        let sin6 = &*(sa as *const SOCKADDR_IN6);
        Some(IpAddr::V6(Ipv6Addr::from(sin6.sin6_addr.u.Byte)))
    } else {
        None
    }
}

unsafe fn sockaddr_inet_to_ip(addr: &SOCKADDR_INET) -> Option<IpAddr> {
    if addr.si_family == AF_INET {
        let bytes = addr.Ipv4.sin_addr.S_un.S_addr.to_ne_bytes();
        Some(IpAddr::V4(Ipv4Addr::from(bytes)))
    } else if addr.si_family == AF_INET6 {
        Some(IpAddr::V6(Ipv6Addr::from(addr.Ipv6.sin6_addr.u.Byte)))
    } else {
        None
    }
}
