use std::net::{IpAddr, Ipv4Addr, Ipv6Addr, SocketAddr, TcpListener, UdpSocket};

use serde::{Deserialize, Serialize};

// native-tls wraps the Schannel io::Error and can hide its downcastable source.
// The OS error suffix is stable even when Windows localizes the preceding message.
#[cfg(target_os = "windows")]
pub(crate) fn is_certificate_error(message: &str) -> bool {
    use windows_sys::Win32::Foundation::{
        CERT_E_EXPIRED, CERT_E_INVALID_NAME, CRYPT_E_REVOCATION_OFFLINE, CRYPT_E_REVOKED,
        SEC_E_CERT_EXPIRED, SEC_E_CERT_UNKNOWN, SEC_E_CERT_WRONG_USAGE, SEC_E_UNTRUSTED_ROOT,
        SEC_E_WRONG_PRINCIPAL,
    };
    let code = message
        .strip_suffix(')')
        .and_then(|text| text.rsplit_once("(os error "))
        .and_then(|(_, number)| number.parse::<i32>().ok());
    matches!(
        code,
        Some(
            CERT_E_EXPIRED
                ..=CERT_E_INVALID_NAME
                    | CRYPT_E_REVOKED
                    | CRYPT_E_REVOCATION_OFFLINE
                    | SEC_E_UNTRUSTED_ROOT
                    | SEC_E_CERT_EXPIRED
                    | SEC_E_CERT_UNKNOWN
                    | SEC_E_CERT_WRONG_USAGE
                    | SEC_E_WRONG_PRINCIPAL
        )
    )
}

#[cfg(all(test, target_os = "windows"))]
#[test]
fn identifies_localized_schannel_certificate_errors() {
    use windows_sys::Win32::Foundation::{CERT_E_UNTRUSTEDROOT, SEC_E_WRONG_PRINCIPAL};
    for code in [CERT_E_UNTRUSTEDROOT, SEC_E_WRONG_PRINCIPAL] {
        let error = std::io::Error::from_raw_os_error(code);
        assert!(is_certificate_error(&error.to_string()));
    }
    assert!(!is_certificate_error("connection refused (os error 10061)"));
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum TransportProtocol {
    Tcp,
    Udp,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum AddressFamilyKind {
    Ipv4,
    Ipv6,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum BindScope {
    LoopbackV4,
    LoopbackV6,
    AnyV4,
    AnyV6,
    Specific,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum TcpConnectionState {
    Closed,
    Listen,
    SynSent,
    SynReceived,
    Established,
    FinWait1,
    FinWait2,
    CloseWait,
    Closing,
    LastAck,
    TimeWait,
    DeleteTcb,
    Unknown,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RawNetworkEndpoint {
    pub protocol: TransportProtocol,
    pub family: AddressFamilyKind,
    pub local_addr: String,
    pub local_port: u16,
    pub remote_addr: Option<String>,
    pub remote_port: Option<u16>,
    pub pid: u32,
    pub tcp_state: Option<TcpConnectionState>,
    pub is_listening: bool,
    pub bind_scope: BindScope,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DynamicPortRangeInfo {
    pub tcp_v4_start: u16,
    pub tcp_v4_count: u16,
    pub udp_v4_start: u16,
    pub udp_v4_count: u16,
    pub tcp_v6_start: u16,
    pub tcp_v6_count: u16,
    pub udp_v6_start: u16,
    pub udp_v6_count: u16,
    pub source: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BindProbeResult {
    pub protocol: TransportProtocol,
    pub address: String,
    pub port: u16,
    pub bind_succeeded: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error_kind: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub raw_os_error: Option<i32>,
}

pub fn classify_bind_scope(addr: IpAddr) -> BindScope {
    match addr {
        IpAddr::V4(v4) => {
            if v4.is_loopback() {
                BindScope::LoopbackV4
            } else if v4.is_unspecified() {
                BindScope::AnyV4
            } else {
                BindScope::Specific
            }
        }
        IpAddr::V6(v6) => {
            if v6.is_loopback() {
                BindScope::LoopbackV6
            } else if v6.is_unspecified() {
                BindScope::AnyV6
            } else {
                BindScope::Specific
            }
        }
    }
}

pub fn probe_local_bind(protocol: TransportProtocol, addr: IpAddr, port: u16) -> BindProbeResult {
    let sock_addr = SocketAddr::new(addr, port);
    let result = match protocol {
        TransportProtocol::Tcp => TcpListener::bind(sock_addr).map(drop),
        TransportProtocol::Udp => UdpSocket::bind(sock_addr).map(drop),
    };
    match result {
        Ok(()) => BindProbeResult {
            protocol,
            address: addr.to_string(),
            port,
            bind_succeeded: true,
            error_kind: None,
            raw_os_error: None,
        },
        Err(err) => BindProbeResult {
            protocol,
            address: addr.to_string(),
            port,
            bind_succeeded: false,
            error_kind: Some(format!("{:?}", err.kind())),
            raw_os_error: err.raw_os_error(),
        },
    }
}

#[cfg(target_os = "windows")]
mod win_impl {
    use super::*;
    use std::ptr;

    use windows_sys::Win32::Foundation::{ERROR_INSUFFICIENT_BUFFER, FALSE, NO_ERROR};
    use windows_sys::Win32::NetworkManagement::IpHelper::{
        GetExtendedTcpTable, GetExtendedUdpTable, MIB_TCP6ROW_OWNER_PID, MIB_TCP6TABLE_OWNER_PID,
        MIB_TCPROW_OWNER_PID, MIB_TCPTABLE_OWNER_PID, MIB_TCP_STATE_CLOSED,
        MIB_TCP_STATE_CLOSE_WAIT, MIB_TCP_STATE_CLOSING, MIB_TCP_STATE_DELETE_TCB,
        MIB_TCP_STATE_ESTAB, MIB_TCP_STATE_FIN_WAIT1, MIB_TCP_STATE_FIN_WAIT2,
        MIB_TCP_STATE_LAST_ACK, MIB_TCP_STATE_LISTEN, MIB_TCP_STATE_SYN_RCVD,
        MIB_TCP_STATE_SYN_SENT, MIB_TCP_STATE_TIME_WAIT, MIB_UDP6ROW_OWNER_PID,
        MIB_UDP6TABLE_OWNER_PID, MIB_UDPROW_OWNER_PID, MIB_UDPTABLE_OWNER_PID,
        TCP_TABLE_OWNER_PID_ALL, UDP_TABLE_OWNER_PID,
    };
    use windows_sys::Win32::Networking::WinSock::{AF_INET, AF_INET6};

    fn map_tcp_state(state: u32) -> TcpConnectionState {
        match state as i32 {
            x if x == MIB_TCP_STATE_CLOSED => TcpConnectionState::Closed,
            x if x == MIB_TCP_STATE_LISTEN => TcpConnectionState::Listen,
            x if x == MIB_TCP_STATE_SYN_SENT => TcpConnectionState::SynSent,
            x if x == MIB_TCP_STATE_SYN_RCVD => TcpConnectionState::SynReceived,
            x if x == MIB_TCP_STATE_ESTAB => TcpConnectionState::Established,
            x if x == MIB_TCP_STATE_FIN_WAIT1 => TcpConnectionState::FinWait1,
            x if x == MIB_TCP_STATE_FIN_WAIT2 => TcpConnectionState::FinWait2,
            x if x == MIB_TCP_STATE_CLOSE_WAIT => TcpConnectionState::CloseWait,
            x if x == MIB_TCP_STATE_CLOSING => TcpConnectionState::Closing,
            x if x == MIB_TCP_STATE_LAST_ACK => TcpConnectionState::LastAck,
            x if x == MIB_TCP_STATE_TIME_WAIT => TcpConnectionState::TimeWait,
            x if x == MIB_TCP_STATE_DELETE_TCB => TcpConnectionState::DeleteTcb,
            _ => TcpConnectionState::Unknown,
        }
    }

    fn port_from_network_dword(raw: u32) -> u16 {
        u16::from_be((raw & 0xFFFF) as u16)
    }

    fn ipv4_from_dword(raw: u32) -> Ipv4Addr {
        Ipv4Addr::from(raw.to_ne_bytes())
    }

    fn collect_tcp_v4(out: &mut Vec<RawNetworkEndpoint>) {
        let mut size: u32 = 0;
        // SAFETY: Initial sizing call to GetExtendedTcpTable for AF_INET.
        let status = unsafe {
            GetExtendedTcpTable(
                ptr::null_mut(),
                &mut size,
                FALSE,
                AF_INET as u32,
                TCP_TABLE_OWNER_PID_ALL,
                0,
            )
        };
        if status != ERROR_INSUFFICIENT_BUFFER && status != NO_ERROR {
            return;
        }
        let mut buf = vec![0u8; (size as usize).max(std::mem::size_of::<MIB_TCPTABLE_OWNER_PID>())];
        // SAFETY: Allocated buffer of reported `size`.
        let status2 = unsafe {
            GetExtendedTcpTable(
                buf.as_mut_ptr().cast(),
                &mut size,
                FALSE,
                AF_INET as u32,
                TCP_TABLE_OWNER_PID_ALL,
                0,
            )
        };
        if status2 != NO_ERROR {
            return;
        }
        // SAFETY: Header is valid MIB_TCPTABLE_OWNER_PID when status2 == NO_ERROR.
        let table = unsafe { &*(buf.as_ptr().cast::<MIB_TCPTABLE_OWNER_PID>()) };
        let count = table.dwNumEntries as usize;
        let header_offset = std::mem::offset_of!(MIB_TCPTABLE_OWNER_PID, table);
        let max_fit =
            (buf.len().saturating_sub(header_offset)) / std::mem::size_of::<MIB_TCPROW_OWNER_PID>();
        let safe_count = count.min(max_fit);
        // SAFETY: `safe_count` bounded strictly by allocated buffer capacity.
        let rows = unsafe { std::slice::from_raw_parts(table.table.as_ptr(), safe_count) };
        for row in rows {
            let local_ip = ipv4_from_dword(row.dwLocalAddr);
            let local_port = port_from_network_dword(row.dwLocalPort);
            let remote_ip = ipv4_from_dword(row.dwRemoteAddr);
            let remote_port = port_from_network_dword(row.dwRemotePort);
            let state = map_tcp_state(row.dwState);
            let is_listening = state == TcpConnectionState::Listen;
            out.push(RawNetworkEndpoint {
                protocol: TransportProtocol::Tcp,
                family: AddressFamilyKind::Ipv4,
                local_addr: local_ip.to_string(),
                local_port,
                remote_addr: if is_listening {
                    None
                } else {
                    Some(remote_ip.to_string())
                },
                remote_port: if is_listening {
                    None
                } else {
                    Some(remote_port)
                },
                pid: row.dwOwningPid,
                tcp_state: Some(state),
                is_listening,
                bind_scope: classify_bind_scope(IpAddr::V4(local_ip)),
            });
        }
    }

    fn collect_tcp_v6(out: &mut Vec<RawNetworkEndpoint>) {
        let mut size: u32 = 0;
        // SAFETY: Initial sizing call to GetExtendedTcpTable for AF_INET6.
        let status = unsafe {
            GetExtendedTcpTable(
                ptr::null_mut(),
                &mut size,
                FALSE,
                AF_INET6 as u32,
                TCP_TABLE_OWNER_PID_ALL,
                0,
            )
        };
        if status != ERROR_INSUFFICIENT_BUFFER && status != NO_ERROR {
            return;
        }
        let mut buf =
            vec![0u8; (size as usize).max(std::mem::size_of::<MIB_TCP6TABLE_OWNER_PID>())];
        // SAFETY: Allocated buffer of reported `size`.
        let status2 = unsafe {
            GetExtendedTcpTable(
                buf.as_mut_ptr().cast(),
                &mut size,
                FALSE,
                AF_INET6 as u32,
                TCP_TABLE_OWNER_PID_ALL,
                0,
            )
        };
        if status2 != NO_ERROR {
            return;
        }
        // SAFETY: Header is valid MIB_TCP6TABLE_OWNER_PID when status2 == NO_ERROR.
        let table = unsafe { &*(buf.as_ptr().cast::<MIB_TCP6TABLE_OWNER_PID>()) };
        let count = table.dwNumEntries as usize;
        let header_offset = std::mem::offset_of!(MIB_TCP6TABLE_OWNER_PID, table);
        let max_fit = (buf.len().saturating_sub(header_offset))
            / std::mem::size_of::<MIB_TCP6ROW_OWNER_PID>();
        let safe_count = count.min(max_fit);
        // SAFETY: `safe_count` bounded strictly by allocated buffer capacity.
        let rows = unsafe { std::slice::from_raw_parts(table.table.as_ptr(), safe_count) };
        for row in rows {
            let local_ip = Ipv6Addr::from(row.ucLocalAddr);
            let local_port = port_from_network_dword(row.dwLocalPort);
            let remote_ip = Ipv6Addr::from(row.ucRemoteAddr);
            let remote_port = port_from_network_dword(row.dwRemotePort);
            let state = map_tcp_state(row.dwState);
            let is_listening = state == TcpConnectionState::Listen;
            out.push(RawNetworkEndpoint {
                protocol: TransportProtocol::Tcp,
                family: AddressFamilyKind::Ipv6,
                local_addr: local_ip.to_string(),
                local_port,
                remote_addr: if is_listening {
                    None
                } else {
                    Some(remote_ip.to_string())
                },
                remote_port: if is_listening {
                    None
                } else {
                    Some(remote_port)
                },
                pid: row.dwOwningPid,
                tcp_state: Some(state),
                is_listening,
                bind_scope: classify_bind_scope(IpAddr::V6(local_ip)),
            });
        }
    }

    fn collect_udp_v4(out: &mut Vec<RawNetworkEndpoint>) {
        let mut size: u32 = 0;
        // SAFETY: Initial sizing call to GetExtendedUdpTable for AF_INET.
        let status = unsafe {
            GetExtendedUdpTable(
                ptr::null_mut(),
                &mut size,
                FALSE,
                AF_INET as u32,
                UDP_TABLE_OWNER_PID,
                0,
            )
        };
        if status != ERROR_INSUFFICIENT_BUFFER && status != NO_ERROR {
            return;
        }
        let mut buf = vec![0u8; (size as usize).max(std::mem::size_of::<MIB_UDPTABLE_OWNER_PID>())];
        // SAFETY: Allocated buffer of reported `size`.
        let status2 = unsafe {
            GetExtendedUdpTable(
                buf.as_mut_ptr().cast(),
                &mut size,
                FALSE,
                AF_INET as u32,
                UDP_TABLE_OWNER_PID,
                0,
            )
        };
        if status2 != NO_ERROR {
            return;
        }
        // SAFETY: Header is valid MIB_UDPTABLE_OWNER_PID when status2 == NO_ERROR.
        let table = unsafe { &*(buf.as_ptr().cast::<MIB_UDPTABLE_OWNER_PID>()) };
        let count = table.dwNumEntries as usize;
        let header_offset = std::mem::offset_of!(MIB_UDPTABLE_OWNER_PID, table);
        let max_fit =
            (buf.len().saturating_sub(header_offset)) / std::mem::size_of::<MIB_UDPROW_OWNER_PID>();
        let safe_count = count.min(max_fit);
        // SAFETY: `safe_count` bounded strictly by allocated buffer capacity.
        let rows = unsafe { std::slice::from_raw_parts(table.table.as_ptr(), safe_count) };
        for row in rows {
            let local_ip = ipv4_from_dword(row.dwLocalAddr);
            let local_port = port_from_network_dword(row.dwLocalPort);
            out.push(RawNetworkEndpoint {
                protocol: TransportProtocol::Udp,
                family: AddressFamilyKind::Ipv4,
                local_addr: local_ip.to_string(),
                local_port,
                remote_addr: None,
                remote_port: None,
                pid: row.dwOwningPid,
                tcp_state: None,
                is_listening: true,
                bind_scope: classify_bind_scope(IpAddr::V4(local_ip)),
            });
        }
    }

    fn collect_udp_v6(out: &mut Vec<RawNetworkEndpoint>) {
        let mut size: u32 = 0;
        // SAFETY: Initial sizing call to GetExtendedUdpTable for AF_INET6.
        let status = unsafe {
            GetExtendedUdpTable(
                ptr::null_mut(),
                &mut size,
                FALSE,
                AF_INET6 as u32,
                UDP_TABLE_OWNER_PID,
                0,
            )
        };
        if status != ERROR_INSUFFICIENT_BUFFER && status != NO_ERROR {
            return;
        }
        let mut buf =
            vec![0u8; (size as usize).max(std::mem::size_of::<MIB_UDP6TABLE_OWNER_PID>())];
        // SAFETY: Allocated buffer of reported `size`.
        let status2 = unsafe {
            GetExtendedUdpTable(
                buf.as_mut_ptr().cast(),
                &mut size,
                FALSE,
                AF_INET6 as u32,
                UDP_TABLE_OWNER_PID,
                0,
            )
        };
        if status2 != NO_ERROR {
            return;
        }
        // SAFETY: Header is valid MIB_UDP6TABLE_OWNER_PID when status2 == NO_ERROR.
        let table = unsafe { &*(buf.as_ptr().cast::<MIB_UDP6TABLE_OWNER_PID>()) };
        let count = table.dwNumEntries as usize;
        let header_offset = std::mem::offset_of!(MIB_UDP6TABLE_OWNER_PID, table);
        let max_fit = (buf.len().saturating_sub(header_offset))
            / std::mem::size_of::<MIB_UDP6ROW_OWNER_PID>();
        let safe_count = count.min(max_fit);
        // SAFETY: `safe_count` bounded strictly by allocated buffer capacity.
        let rows = unsafe { std::slice::from_raw_parts(table.table.as_ptr(), safe_count) };
        for row in rows {
            let local_ip = Ipv6Addr::from(row.ucLocalAddr);
            let local_port = port_from_network_dword(row.dwLocalPort);
            out.push(RawNetworkEndpoint {
                protocol: TransportProtocol::Udp,
                family: AddressFamilyKind::Ipv6,
                local_addr: local_ip.to_string(),
                local_port,
                remote_addr: None,
                remote_port: None,
                pid: row.dwOwningPid,
                tcp_state: None,
                is_listening: true,
                bind_scope: classify_bind_scope(IpAddr::V6(local_ip)),
            });
        }
    }

    pub fn enumerate_network_endpoints() -> Vec<RawNetworkEndpoint> {
        let mut out = Vec::with_capacity(256);
        collect_tcp_v4(&mut out);
        collect_tcp_v6(&mut out);
        collect_udp_v4(&mut out);
        collect_udp_v6(&mut out);
        out
    }

    pub fn default_windows_dynamic_port_range() -> DynamicPortRangeInfo {
        // Standard Windows Vista+ IANA ephemeral range (49152-65535, 16384 ports).
        DynamicPortRangeInfo {
            tcp_v4_start: 49152,
            tcp_v4_count: 16384,
            udp_v4_start: 49152,
            udp_v4_count: 16384,
            tcp_v6_start: 49152,
            tcp_v6_count: 16384,
            udp_v6_start: 49152,
            udp_v6_count: 16384,
            source: "Windows Vista+ Standard IANA Ephemeral Baseline (49152-65535)".to_string(),
        }
    }
}

#[cfg(not(target_os = "windows"))]
mod win_impl {
    use super::*;

    pub fn enumerate_network_endpoints() -> Vec<RawNetworkEndpoint> {
        Vec::new()
    }

    pub fn default_windows_dynamic_port_range() -> DynamicPortRangeInfo {
        DynamicPortRangeInfo {
            tcp_v4_start: 49152,
            tcp_v4_count: 16384,
            udp_v4_start: 49152,
            udp_v4_count: 16384,
            tcp_v6_start: 49152,
            tcp_v6_count: 16384,
            udp_v6_start: 49152,
            udp_v6_count: 16384,
            source: "Non-Windows fallback baseline".to_string(),
        }
    }
}

pub use win_impl::*;
