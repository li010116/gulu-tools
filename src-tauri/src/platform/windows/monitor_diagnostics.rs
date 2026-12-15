use std::ffi::c_void;
use std::io::{Read, Write};
use std::net::{IpAddr, Ipv4Addr, Ipv6Addr, SocketAddr, TcpStream, ToSocketAddrs, UdpSocket};
use std::ptr::{null, null_mut};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};
use windows_sys::Win32::Foundation::{GetLastError, HANDLE, INVALID_HANDLE_VALUE};
use windows_sys::Win32::NetworkManagement::IpHelper::{
    Icmp6CreateFile, Icmp6SendEcho2, IcmpCloseHandle, IcmpCreateFile, IcmpSendEcho2,
    ICMPV6_ECHO_REPLY_LH, ICMP_ECHO_REPLY, IP_OPTION_INFORMATION, IP_REQ_TIMED_OUT, IP_SUCCESS,
    IP_TTL_EXPIRED_TRANSIT,
};
use windows_sys::Win32::Networking::WinSock::{AF_INET6, SOCKADDR_IN6};

use super::monitor_network::{default_dns_servers_from_adapters, enumerate_adapters};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PingProbeResult {
    pub seq: u32,
    pub target_ip: String,
    pub success: bool,
    pub rtt_ms: Option<f64>,
    pub ttl: Option<u8>,
    pub bytes: usize,
    pub status: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PingSummaryResult {
    pub host: String,
    pub resolved_ip: Option<String>,
    pub sent: u32,
    pub received: u32,
    pub loss_percent: f64,
    pub min_ms: Option<f64>,
    pub avg_ms: Option<f64>,
    pub max_ms: Option<f64>,
    pub p95_ms: Option<f64>,
    pub stddev_ms: Option<f64>,
    pub cancelled: bool,
    pub probes: Vec<PingProbeResult>,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TcpCheckResult {
    pub host: String,
    pub port: u16,
    pub resolved_ip: Option<String>,
    pub connected: bool,
    pub latency_ms: Option<f64>,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DnsRecordEntry {
    pub name: String,
    pub record_type: String,
    pub ttl: u32,
    pub value: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DnsLookupResult {
    pub domain: String,
    pub record_type: String,
    pub server_used: String,
    pub transport: String,
    pub rcode: String,
    pub authoritative: bool,
    pub recursion_available: bool,
    pub truncated: bool,
    pub latency_ms: f64,
    pub answers: Vec<DnsRecordEntry>,
    pub authorities: Vec<DnsRecordEntry>,
    pub additionals: Vec<DnsRecordEntry>,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TracerouteHop {
    pub hop: u8,
    pub ip: Option<String>,
    pub hostname: Option<String>,
    pub rtt_ms: Vec<Option<f64>>,
    pub avg_ms: Option<f64>,
    pub loss_percent: f64,
    pub reached: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TracerouteResult {
    pub host: String,
    pub resolved_ip: Option<String>,
    pub max_hops: u8,
    pub completed: bool,
    pub cancelled: bool,
    pub hops: Vec<TracerouteHop>,
    pub error: Option<String>,
}

pub fn resolve_target_ip(host: &str, prefer_ipv6: Option<bool>) -> Result<IpAddr, String> {
    let trimmed = host.trim();
    if trimmed.is_empty() {
        return Err("Host cannot be empty".to_string());
    }
    if let Ok(ip) = trimmed.parse::<IpAddr>() {
        return Ok(ip);
    }
    let addrs: Vec<IpAddr> = (trimmed, 0)
        .to_socket_addrs()
        .map_err(|e| format!("DNS resolution failed for {trimmed}: {e}"))?
        .map(|sa| sa.ip())
        .collect();
    if addrs.is_empty() {
        return Err(format!("No IP addresses resolved for {trimmed}"));
    }
    if let Some(true) = prefer_ipv6 {
        if let Some(v6) = addrs.iter().copied().find(|ip| ip.is_ipv6()) {
            return Ok(v6);
        }
    } else if let Some(false) = prefer_ipv6 {
        if let Some(v4) = addrs.iter().copied().find(|ip| ip.is_ipv4()) {
            return Ok(v4);
        }
    }
    Ok(addrs[0])
}

pub fn run_ping_batch(
    host: &str,
    count: u32,
    timeout_ms: u32,
    interval_ms: u32,
    payload_bytes: usize,
    prefer_ipv6: Option<bool>,
    cancel_flag: &Arc<AtomicBool>,
) -> PingSummaryResult {
    let clamped_count = count.clamp(1, 30);
    let clamped_timeout = timeout_ms.clamp(200, 10_000);
    let clamped_interval = interval_ms.clamp(100, 5_000);
    let payload_len = payload_bytes.clamp(8, 1024);

    let resolved_ip = match resolve_target_ip(host, prefer_ipv6) {
        Ok(ip) => ip,
        Err(err) => {
            return PingSummaryResult {
                host: host.to_string(),
                resolved_ip: None,
                sent: 0,
                received: 0,
                loss_percent: 100.0,
                min_ms: None,
                avg_ms: None,
                max_ms: None,
                p95_ms: None,
                stddev_ms: None,
                cancelled: false,
                probes: Vec::new(),
                error: Some(err),
            };
        }
    };

    let mut probes = Vec::with_capacity(clamped_count as usize);
    let mut cancelled = false;

    for seq in 1..=clamped_count {
        if cancel_flag.load(Ordering::Relaxed) {
            cancelled = true;
            break;
        }
        let probe = send_single_icmp_echo(seq, resolved_ip, clamped_timeout, payload_len, 128);
        probes.push(probe);
        if seq < clamped_count && !cancel_flag.load(Ordering::Relaxed) {
            std::thread::sleep(Duration::from_millis(clamped_interval as u64));
        }
    }

    let sent = probes.len() as u32;
    let mut rtts: Vec<f64> = probes
        .iter()
        .filter(|p| p.success)
        .filter_map(|p| p.rtt_ms)
        .collect();
    let received = rtts.len() as u32;
    let loss_percent = if sent > 0 {
        ((sent - received) as f64 / sent as f64) * 100.0
    } else {
        100.0
    };

    rtts.sort_by(|a, b| a.total_cmp(b));
    let min_ms = rtts.first().copied();
    let max_ms = rtts.last().copied();
    let avg_ms = if !rtts.is_empty() {
        Some(rtts.iter().sum::<f64>() / rtts.len() as f64)
    } else {
        None
    };
    let p95_ms = if !rtts.is_empty() {
        let idx = (((rtts.len() as f64) * 0.95).ceil() as usize)
            .saturating_sub(1)
            .min(rtts.len() - 1);
        Some(rtts[idx])
    } else {
        None
    };
    let stddev_ms = if let (Some(avg), true) = (avg_ms, rtts.len() > 1) {
        let variance = rtts
            .iter()
            .map(|x| {
                let d = *x - avg;
                d * d
            })
            .sum::<f64>()
            / rtts.len() as f64;
        Some(variance.sqrt())
    } else {
        None
    };

    PingSummaryResult {
        host: host.to_string(),
        resolved_ip: Some(resolved_ip.to_string()),
        sent,
        received,
        loss_percent,
        min_ms,
        avg_ms,
        max_ms,
        p95_ms,
        stddev_ms,
        cancelled,
        probes,
        error: None,
    }
}

pub fn send_single_icmp_echo(
    seq: u32,
    ip: IpAddr,
    timeout_ms: u32,
    payload_len: usize,
    ttl: u8,
) -> PingProbeResult {
    let payload = vec![b'g'; payload_len];
    match ip {
        IpAddr::V4(v4) => send_icmp_v4(seq, v4, timeout_ms, &payload, ttl),
        IpAddr::V6(v6) => send_icmp_v6(seq, v6, timeout_ms, &payload, ttl),
    }
}

fn send_icmp_v4(
    seq: u32,
    v4: Ipv4Addr,
    timeout_ms: u32,
    payload: &[u8],
    ttl: u8,
) -> PingProbeResult {
    // SAFETY: Standard Windows IcmpCreateFile / IcmpSendEcho2 usage with appropriately sized reply buffer.
    unsafe {
        let handle: HANDLE = IcmpCreateFile();
        if handle == INVALID_HANDLE_VALUE || handle.is_null() {
            return PingProbeResult {
                seq,
                target_ip: v4.to_string(),
                success: false,
                rtt_ms: None,
                ttl: None,
                bytes: 0,
                status: format!("IcmpCreateFile failed ({})", GetLastError()),
            };
        }

        let reply_size = std::mem::size_of::<ICMP_ECHO_REPLY>() + payload.len() + 64;
        let mut reply_buf = vec![0u8; reply_size];
        let dest_addr = u32::from_ne_bytes(v4.octets());
        let mut opts = IP_OPTION_INFORMATION {
            Ttl: ttl,
            Tos: 0,
            Flags: 0,
            OptionsSize: 0,
            OptionsData: null_mut(),
        };

        let t0 = Instant::now();
        let count = IcmpSendEcho2(
            handle,
            null_mut(),
            None,
            null(),
            dest_addr,
            payload.as_ptr() as *const c_void,
            payload.len() as u16,
            &opts,
            reply_buf.as_mut_ptr() as *mut c_void,
            reply_size as u32,
            timeout_ms,
        );
        let elapsed_ms = t0.elapsed().as_secs_f64() * 1000.0;

        if count > 0 {
            let reply = &*(reply_buf.as_ptr() as *const ICMP_ECHO_REPLY);
            let responder = Ipv4Addr::from(reply.Address.to_ne_bytes()).to_string();
            let status_code = reply.Status;
            let rtt_ms = if reply.RoundTripTime == 0 {
                elapsed_ms.max(0.05)
            } else {
                reply.RoundTripTime as f64
            };
            let reply_ttl = Some(reply.Options.Ttl);
            let reply_bytes = reply.DataSize as usize;
            let _ = &mut opts;
            IcmpCloseHandle(handle);

            let (success, status_text) = if status_code == IP_SUCCESS {
                (true, "Success".to_string())
            } else if status_code == IP_TTL_EXPIRED_TRANSIT {
                (false, "TTL Expired".to_string())
            } else if status_code == IP_REQ_TIMED_OUT {
                (false, "Timed Out".to_string())
            } else {
                (false, format!("ICMP status {status_code}"))
            };

            PingProbeResult {
                seq,
                target_ip: responder,
                success,
                rtt_ms: if success || status_code == IP_TTL_EXPIRED_TRANSIT {
                    Some(rtt_ms)
                } else {
                    None
                },
                ttl: reply_ttl,
                bytes: reply_bytes,
                status: status_text,
            }
        } else {
            let err = GetLastError();
            IcmpCloseHandle(handle);
            let status_text = if err == IP_REQ_TIMED_OUT || err == 11010 {
                "Timed Out".to_string()
            } else {
                format!("ICMP error {err}")
            };
            PingProbeResult {
                seq,
                target_ip: v4.to_string(),
                success: false,
                rtt_ms: None,
                ttl: None,
                bytes: 0,
                status: status_text,
            }
        }
    }
}

fn send_icmp_v6(
    seq: u32,
    v6: Ipv6Addr,
    timeout_ms: u32,
    payload: &[u8],
    ttl: u8,
) -> PingProbeResult {
    // SAFETY: Standard Windows Icmp6CreateFile / Icmp6SendEcho2 call.
    unsafe {
        let handle: HANDLE = Icmp6CreateFile();
        if handle == INVALID_HANDLE_VALUE || handle.is_null() {
            return PingProbeResult {
                seq,
                target_ip: v6.to_string(),
                success: false,
                rtt_ms: None,
                ttl: None,
                bytes: 0,
                status: format!("Icmp6CreateFile failed ({})", GetLastError()),
            };
        }

        let reply_size = std::mem::size_of::<ICMPV6_ECHO_REPLY_LH>() + payload.len() + 64;
        let mut reply_buf = vec![0u8; reply_size];

        let mut src_sa: SOCKADDR_IN6 = std::mem::zeroed();
        src_sa.sin6_family = AF_INET6;
        let mut dst_sa: SOCKADDR_IN6 = std::mem::zeroed();
        dst_sa.sin6_family = AF_INET6;
        dst_sa.sin6_addr.u.Byte = v6.octets();

        let opts = IP_OPTION_INFORMATION {
            Ttl: ttl,
            Tos: 0,
            Flags: 0,
            OptionsSize: 0,
            OptionsData: null_mut(),
        };

        let t0 = Instant::now();
        let count = Icmp6SendEcho2(
            handle,
            null_mut(),
            None,
            null(),
            &src_sa,
            &dst_sa,
            payload.as_ptr() as *const c_void,
            payload.len() as u16,
            &opts,
            reply_buf.as_mut_ptr() as *mut c_void,
            reply_size as u32,
            timeout_ms,
        );
        let elapsed_ms = t0.elapsed().as_secs_f64() * 1000.0;

        if count > 0 {
            let reply = &*(reply_buf.as_ptr() as *const ICMPV6_ECHO_REPLY_LH);
            let responder_bytes = reply.Address.sin6_addr;
            let responder_ip =
                Ipv6Addr::from(std::mem::transmute::<[u16; 8], [u8; 16]>(responder_bytes));
            let status_code = reply.Status;
            let rtt_ms = if reply.RoundTripTime == 0 {
                elapsed_ms.max(0.05)
            } else {
                reply.RoundTripTime as f64
            };
            IcmpCloseHandle(handle);

            let (success, status_text) = if status_code == IP_SUCCESS {
                (true, "Success".to_string())
            } else if status_code == IP_TTL_EXPIRED_TRANSIT {
                (false, "TTL Expired".to_string())
            } else if status_code == IP_REQ_TIMED_OUT {
                (false, "Timed Out".to_string())
            } else {
                (false, format!("ICMPv6 status {status_code}"))
            };

            PingProbeResult {
                seq,
                target_ip: responder_ip.to_string(),
                success,
                rtt_ms: if success || status_code == IP_TTL_EXPIRED_TRANSIT {
                    Some(rtt_ms)
                } else {
                    None
                },
                ttl: None,
                bytes: payload.len(),
                status: status_text,
            }
        } else {
            let err = GetLastError();
            IcmpCloseHandle(handle);
            PingProbeResult {
                seq,
                target_ip: v6.to_string(),
                success: false,
                rtt_ms: None,
                ttl: None,
                bytes: 0,
                status: format!("ICMPv6 timeout/error {err}"),
            }
        }
    }
}

pub fn run_traceroute(
    host: &str,
    max_hops: u8,
    timeout_ms: u32,
    probes_per_hop: u8,
    resolve_hostnames: bool,
    cancel_flag: &Arc<AtomicBool>,
) -> TracerouteResult {
    let clamped_hops = max_hops.clamp(1, 32);
    let clamped_probes = probes_per_hop.clamp(1, 3);
    let clamped_timeout = timeout_ms.clamp(300, 5_000);

    let resolved_ip = match resolve_target_ip(host, None) {
        Ok(ip) => ip,
        Err(err) => {
            return TracerouteResult {
                host: host.to_string(),
                resolved_ip: None,
                max_hops: clamped_hops,
                completed: false,
                cancelled: false,
                hops: Vec::new(),
                error: Some(err),
            };
        }
    };

    let mut hops = Vec::new();
    let mut reached_dest = false;
    let mut cancelled = false;

    for hop_ttl in 1..=clamped_hops {
        if cancel_flag.load(Ordering::Relaxed) {
            cancelled = true;
            break;
        }

        let mut hop_ip: Option<String> = None;
        let mut rtts = Vec::with_capacity(clamped_probes as usize);
        let mut reached = false;
        let mut valid_count = 0usize;

        for p_idx in 0..clamped_probes {
            if cancel_flag.load(Ordering::Relaxed) {
                cancelled = true;
                break;
            }
            let res = send_single_icmp_echo(
                (hop_ttl as u32) * 10 + p_idx as u32,
                resolved_ip,
                clamped_timeout,
                32,
                hop_ttl,
            );
            if res.rtt_ms.is_some() {
                if hop_ip.is_none() {
                    hop_ip = Some(res.target_ip.clone());
                }
                valid_count += 1;
            }
            if res.success {
                reached = true;
            }
            rtts.push(res.rtt_ms);
        }

        let hostname = if resolve_hostnames {
            hop_ip.as_deref().and_then(reverse_ptr_hostname)
        } else {
            None
        };

        let avg_ms = if valid_count > 0 {
            let sum: f64 = rtts.iter().flatten().sum();
            Some(sum / valid_count as f64)
        } else {
            None
        };

        let loss_percent = if !rtts.is_empty() {
            ((rtts.len() - valid_count) as f64 / rtts.len() as f64) * 100.0
        } else {
            100.0
        };

        hops.push(TracerouteHop {
            hop: hop_ttl,
            ip: hop_ip,
            hostname,
            rtt_ms: rtts,
            avg_ms,
            loss_percent,
            reached,
        });

        if reached || cancelled {
            reached_dest = reached;
            break;
        }
    }

    TracerouteResult {
        host: host.to_string(),
        resolved_ip: Some(resolved_ip.to_string()),
        max_hops: clamped_hops,
        completed: reached_dest,
        cancelled,
        hops,
        error: None,
    }
}

pub fn run_tcp_port_check(host: &str, port: u16, timeout_ms: u32) -> TcpCheckResult {
    let clamped_timeout = timeout_ms.clamp(200, 15_000);
    let resolved_ip = match resolve_target_ip(host, None) {
        Ok(ip) => ip,
        Err(err) => {
            return TcpCheckResult {
                host: host.to_string(),
                port,
                resolved_ip: None,
                connected: false,
                latency_ms: None,
                error: Some(err),
            };
        }
    };

    let socket_addr = SocketAddr::new(resolved_ip, port);
    let t0 = Instant::now();
    match TcpStream::connect_timeout(&socket_addr, Duration::from_millis(clamped_timeout as u64)) {
        Ok(stream) => {
            let elapsed = t0.elapsed().as_secs_f64() * 1000.0;
            drop(stream);
            TcpCheckResult {
                host: host.to_string(),
                port,
                resolved_ip: Some(resolved_ip.to_string()),
                connected: true,
                latency_ms: Some(elapsed),
                error: None,
            }
        }
        Err(err) => TcpCheckResult {
            host: host.to_string(),
            port,
            resolved_ip: Some(resolved_ip.to_string()),
            connected: false,
            latency_ms: None,
            error: Some(err.to_string()),
        },
    }
}

pub fn run_dns_lookup(
    domain: &str,
    record_type: &str,
    custom_server: Option<&str>,
    timeout_ms: u32,
) -> DnsLookupResult {
    let clean_domain = domain.trim().trim_end_matches('.');
    let qtype_upper = record_type.trim().to_ascii_uppercase();
    let qtype_code = record_type_to_code(&qtype_upper);

    if clean_domain.is_empty() {
        return empty_dns_error(domain, &qtype_upper, "", "Empty domain");
    }

    let server_str = match custom_server.map(str::trim).filter(|s| !s.is_empty()) {
        Some(custom) => custom.to_string(),
        None => {
            let adapters = enumerate_adapters();
            let servers = default_dns_servers_from_adapters(&adapters);
            servers
                .into_iter()
                .next()
                .unwrap_or_else(|| "1.1.1.1".to_string())
        }
    };

    let server_addr: SocketAddr = if server_str.contains(':')
        && !server_str.starts_with('[')
        && server_str.parse::<Ipv6Addr>().is_err()
    {
        match server_str.parse::<SocketAddr>() {
            Ok(sa) => sa,
            Err(e) => {
                return empty_dns_error(clean_domain, &qtype_upper, &server_str, &e.to_string())
            }
        }
    } else {
        match server_str.parse::<IpAddr>() {
            Ok(ip) => SocketAddr::new(ip, 53),
            Err(e) => {
                return empty_dns_error(clean_domain, &qtype_upper, &server_str, &e.to_string())
            }
        }
    };

    let packet = match build_dns_query(clean_domain, qtype_code) {
        Ok(pkt) => pkt,
        Err(e) => return empty_dns_error(clean_domain, &qtype_upper, &server_str, &e),
    };

    let timeout = Duration::from_millis(timeout_ms.clamp(300, 10_000) as u64);
    let bind_addr = if server_addr.is_ipv6() {
        "[::]:0"
    } else {
        "0.0.0.0:0"
    };

    let t0 = Instant::now();
    let udp_resp = (|| -> Result<Vec<u8>, String> {
        let sock = UdpSocket::bind(bind_addr).map_err(|e| e.to_string())?;
        sock.set_read_timeout(Some(timeout))
            .map_err(|e| e.to_string())?;
        sock.set_write_timeout(Some(timeout))
            .map_err(|e| e.to_string())?;
        sock.send_to(&packet, server_addr)
            .map_err(|e| e.to_string())?;
        let mut buf = vec![0u8; 4096];
        let (n, _) = sock.recv_from(&mut buf).map_err(|e| e.to_string())?;
        buf.truncate(n);
        Ok(buf)
    })();

    let (raw_resp, transport) = match udp_resp {
        Ok(bytes) if bytes.len() >= 12 && (bytes[2] & 0x02) != 0 => {
            // TC=1 truncated, retry over TCP
            match send_dns_tcp(&packet, server_addr, timeout) {
                Ok(tcp_bytes) => (tcp_bytes, "TCP".to_string()),
                Err(_) => (bytes, "UDP".to_string()),
            }
        }
        Ok(bytes) => (bytes, "UDP".to_string()),
        Err(err) => {
            return empty_dns_error(clean_domain, &qtype_upper, &server_addr.to_string(), &err)
        }
    };

    let latency_ms = t0.elapsed().as_secs_f64() * 1000.0;
    parse_dns_response(
        clean_domain,
        &qtype_upper,
        &server_addr.to_string(),
        &transport,
        latency_ms,
        &raw_resp,
    )
}

fn reverse_ptr_hostname(ip_str: &str) -> Option<String> {
    let ip: IpAddr = ip_str.parse().ok()?;
    let ptr_name = match ip {
        IpAddr::V4(v4) => {
            let o = v4.octets();
            format!("{}.{}.{}.{}.in-addr.arpa", o[3], o[2], o[1], o[0])
        }
        IpAddr::V6(v6) => {
            let mut nibbles = String::with_capacity(74);
            for b in v6.octets().iter().rev() {
                nibbles.push_str(&format!("{:x}.{:x}.", b & 0x0F, (b >> 4) & 0x0F));
            }
            nibbles.push_str("ip6.arpa");
            nibbles
        }
    };
    let res = run_dns_lookup(&ptr_name, "PTR", None, 450);
    res.answers.into_iter().next().map(|a| a.value)
}

fn empty_dns_error(domain: &str, rtype: &str, server: &str, error: &str) -> DnsLookupResult {
    DnsLookupResult {
        domain: domain.to_string(),
        record_type: rtype.to_string(),
        server_used: server.to_string(),
        transport: "UDP".to_string(),
        rcode: "ERROR".to_string(),
        authoritative: false,
        recursion_available: false,
        truncated: false,
        latency_ms: 0.0,
        answers: Vec::new(),
        authorities: Vec::new(),
        additionals: Vec::new(),
        error: Some(error.to_string()),
    }
}

fn send_dns_tcp(query: &[u8], server: SocketAddr, timeout: Duration) -> Result<Vec<u8>, String> {
    let mut stream = TcpStream::connect_timeout(&server, timeout).map_err(|e| e.to_string())?;
    let _ = stream.set_read_timeout(Some(timeout));
    let _ = stream.set_write_timeout(Some(timeout));
    let len_prefix = (query.len() as u16).to_be_bytes();
    stream.write_all(&len_prefix).map_err(|e| e.to_string())?;
    stream.write_all(query).map_err(|e| e.to_string())?;
    let mut len_buf = [0u8; 2];
    stream.read_exact(&mut len_buf).map_err(|e| e.to_string())?;
    let resp_len = u16::from_be_bytes(len_buf) as usize;
    if resp_len == 0 || resp_len > 65535 {
        return Err("Invalid TCP DNS length".to_string());
    }
    let mut resp = vec![0u8; resp_len];
    stream.read_exact(&mut resp).map_err(|e| e.to_string())?;
    Ok(resp)
}

fn build_dns_query(domain: &str, qtype: u16) -> Result<Vec<u8>, String> {
    let tx_id: u16 = (std::process::id() as u16) ^ 0xA55A;
    let mut pkt = Vec::with_capacity(64);
    pkt.extend_from_slice(&tx_id.to_be_bytes());
    pkt.extend_from_slice(&0x0100u16.to_be_bytes()); // RD=1
    pkt.extend_from_slice(&1u16.to_be_bytes()); // QDCOUNT=1
    pkt.extend_from_slice(&0u16.to_be_bytes()); // ANCOUNT
    pkt.extend_from_slice(&0u16.to_be_bytes()); // NSCOUNT
    pkt.extend_from_slice(&1u16.to_be_bytes()); // ARCOUNT=1 (EDNS0)

    for label in domain.split('.') {
        if label.is_empty() || label.len() > 63 {
            return Err(format!("Invalid DNS label in {domain}"));
        }
        pkt.push(label.len() as u8);
        pkt.extend_from_slice(label.as_bytes());
    }
    pkt.push(0); // Root label
    pkt.extend_from_slice(&qtype.to_be_bytes());
    pkt.extend_from_slice(&1u16.to_be_bytes()); // QCLASS=IN

    // EDNS0 OPT pseudo-record for 1232 byte UDP payload
    pkt.push(0);
    pkt.extend_from_slice(&41u16.to_be_bytes()); // OPT
    pkt.extend_from_slice(&1232u16.to_be_bytes());
    pkt.extend_from_slice(&0u32.to_be_bytes());
    pkt.extend_from_slice(&0u16.to_be_bytes());
    Ok(pkt)
}

fn parse_dns_response(
    domain: &str,
    qtype: &str,
    server: &str,
    transport: &str,
    latency_ms: f64,
    data: &[u8],
) -> DnsLookupResult {
    if data.len() < 12 {
        return empty_dns_error(domain, qtype, server, "Truncated DNS header");
    }
    let flags = u16::from_be_bytes([data[2], data[3]]);
    let aa = (flags & 0x0400) != 0;
    let tc = (flags & 0x0200) != 0;
    let ra = (flags & 0x0080) != 0;
    let rcode_num = flags & 0x000F;
    let rcode = match rcode_num {
        0 => "NOERROR".to_string(),
        1 => "FORMERR".to_string(),
        2 => "SERVFAIL".to_string(),
        3 => "NXDOMAIN".to_string(),
        4 => "NOTIMP".to_string(),
        5 => "REFUSED".to_string(),
        n => format!("RCODE({n})"),
    };

    let qdcount = u16::from_be_bytes([data[4], data[5]]) as usize;
    let ancount = u16::from_be_bytes([data[6], data[7]]) as usize;
    let nscount = u16::from_be_bytes([data[8], data[9]]) as usize;
    let arcount = u16::from_be_bytes([data[10], data[11]]) as usize;

    let mut offset = 12usize;
    for _ in 0..qdcount {
        if let Some((_, next)) = read_dns_name(data, offset, 0) {
            offset = next.saturating_add(4);
        } else {
            return empty_dns_error(domain, qtype, server, "Malformed question section");
        }
    }

    let mut answers = Vec::new();
    for _ in 0..ancount {
        if let Some((rec, next)) = read_dns_rr(data, offset) {
            offset = next;
            if rec.record_type != "OPT" {
                answers.push(rec);
            }
        } else {
            break;
        }
    }

    let mut authorities = Vec::new();
    for _ in 0..nscount {
        if let Some((rec, next)) = read_dns_rr(data, offset) {
            offset = next;
            if rec.record_type != "OPT" {
                authorities.push(rec);
            }
        } else {
            break;
        }
    }

    let mut additionals = Vec::new();
    for _ in 0..arcount {
        if let Some((rec, next)) = read_dns_rr(data, offset) {
            offset = next;
            if rec.record_type != "OPT" {
                additionals.push(rec);
            }
        } else {
            break;
        }
    }

    DnsLookupResult {
        domain: domain.to_string(),
        record_type: qtype.to_string(),
        server_used: server.to_string(),
        transport: transport.to_string(),
        rcode,
        authoritative: aa,
        recursion_available: ra,
        truncated: tc,
        latency_ms,
        answers,
        authorities,
        additionals,
        error: None,
    }
}

fn read_dns_rr(data: &[u8], start: usize) -> Option<(DnsRecordEntry, usize)> {
    let (name, pos) = read_dns_name(data, start, 0)?;
    if pos + 10 > data.len() {
        return None;
    }
    let rtype = u16::from_be_bytes([data[pos], data[pos + 1]]);
    let ttl = u32::from_be_bytes([data[pos + 4], data[pos + 5], data[pos + 6], data[pos + 7]]);
    let rdlen = u16::from_be_bytes([data[pos + 8], data[pos + 9]]) as usize;
    let rdata_start = pos + 10;
    let rdata_end = rdata_start.checked_add(rdlen)?;
    if rdata_end > data.len() {
        return None;
    }
    let rdata = &data[rdata_start..rdata_end];
    let rtype_name = code_to_record_type(rtype);
    let value = match rtype {
        1 if rdlen == 4 => Ipv4Addr::new(rdata[0], rdata[1], rdata[2], rdata[3]).to_string(),
        28 if rdlen == 16 => {
            let mut octets = [0u8; 16];
            octets.copy_from_slice(rdata);
            Ipv6Addr::from(octets).to_string()
        }
        2 | 5 | 12 => read_dns_name(data, rdata_start, 0)
            .map(|(n, _)| n)
            .unwrap_or_else(|| format!("{rdlen} bytes")),
        15 if rdlen >= 3 => {
            let pref = u16::from_be_bytes([rdata[0], rdata[1]]);
            let exch = read_dns_name(data, rdata_start + 2, 0)
                .map(|(n, _)| n)
                .unwrap_or_default();
            format!("{pref} {exch}")
        }
        16 => {
            let mut txt_parts = Vec::new();
            let mut idx = 0usize;
            while idx < rdata.len() {
                let slen = rdata[idx] as usize;
                idx += 1;
                if idx + slen <= rdata.len() {
                    txt_parts.push(String::from_utf8_lossy(&rdata[idx..idx + slen]).into_owned());
                }
                idx += slen;
            }
            txt_parts.join("")
        }
        6 => {
            if let Some((mname, after_m)) = read_dns_name(data, rdata_start, 0) {
                if let Some((rname, after_r)) = read_dns_name(data, after_m, 0) {
                    if after_r + 4 <= rdata_end {
                        let serial = u32::from_be_bytes([
                            data[after_r],
                            data[after_r + 1],
                            data[after_r + 2],
                            data[after_r + 3],
                        ]);
                        format!("{mname} {rname} (serial {serial})")
                    } else {
                        format!("{mname} {rname}")
                    }
                } else {
                    mname
                }
            } else {
                format!("SOA ({rdlen} bytes)")
            }
        }
        33 if rdlen >= 7 => {
            let prio = u16::from_be_bytes([rdata[0], rdata[1]]);
            let weight = u16::from_be_bytes([rdata[2], rdata[3]]);
            let port = u16::from_be_bytes([rdata[4], rdata[5]]);
            let target = read_dns_name(data, rdata_start + 6, 0)
                .map(|(n, _)| n)
                .unwrap_or_default();
            format!("{prio} {weight} {port} {target}")
        }
        257 if rdlen >= 3 => {
            let flags = rdata[0];
            let tag_len = rdata[1] as usize;
            if 2 + tag_len <= rdata.len() {
                let tag = String::from_utf8_lossy(&rdata[2..2 + tag_len]);
                let val = String::from_utf8_lossy(&rdata[2 + tag_len..]);
                format!("{flags} {tag} \"{val}\"")
            } else {
                format!("CAA ({rdlen} bytes)")
            }
        }
        _ => rdata
            .iter()
            .map(|b| format!("{b:02x}"))
            .collect::<Vec<_>>()
            .join(""),
    };

    Some((
        DnsRecordEntry {
            name,
            record_type: rtype_name,
            ttl,
            value,
        },
        rdata_end,
    ))
}

fn read_dns_name(data: &[u8], mut offset: usize, depth: u8) -> Option<(String, usize)> {
    if depth > 12 {
        return None;
    }
    let mut labels = Vec::new();
    let mut end_offset = None;
    loop {
        if offset >= data.len() {
            return None;
        }
        let len = data[offset];
        if (len & 0xC0) == 0xC0 {
            if offset + 1 >= data.len() {
                return None;
            }
            let ptr = (((len as usize) & 0x3F) << 8) | (data[offset + 1] as usize);
            if end_offset.is_none() {
                end_offset = Some(offset + 2);
            }
            let (pointed, _) = read_dns_name(data, ptr, depth + 1)?;
            if !pointed.is_empty() {
                labels.push(pointed);
            }
            break;
        } else if len == 0 {
            if end_offset.is_none() {
                end_offset = Some(offset + 1);
            }
            break;
        } else {
            let l = len as usize;
            offset += 1;
            if offset + l > data.len() {
                return None;
            }
            labels.push(String::from_utf8_lossy(&data[offset..offset + l]).into_owned());
            offset += l;
        }
    }
    let joined = if labels.is_empty() {
        ".".to_string()
    } else {
        labels.join(".")
    };
    Some((joined, end_offset.unwrap_or(offset)))
}

fn record_type_to_code(name: &str) -> u16 {
    match name {
        "A" => 1,
        "NS" => 2,
        "CNAME" => 5,
        "SOA" => 6,
        "PTR" => 12,
        "MX" => 15,
        "TXT" => 16,
        "AAAA" => 28,
        "SRV" => 33,
        "CAA" => 257,
        _ => 1,
    }
}

fn code_to_record_type(code: u16) -> String {
    match code {
        1 => "A".to_string(),
        2 => "NS".to_string(),
        5 => "CNAME".to_string(),
        6 => "SOA".to_string(),
        12 => "PTR".to_string(),
        15 => "MX".to_string(),
        16 => "TXT".to_string(),
        28 => "AAAA".to_string(),
        33 => "SRV".to_string(),
        41 => "OPT".to_string(),
        257 => "CAA".to_string(),
        other => format!("TYPE{other}"),
    }
}
