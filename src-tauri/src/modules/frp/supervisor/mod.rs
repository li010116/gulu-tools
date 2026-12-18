use std::collections::{HashMap, VecDeque};
use std::fs::{self, OpenOptions};
use std::io::Write;
use std::net::TcpListener;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use rand::rngs::OsRng;
use rand::RngCore;
use tauri::{AppHandle, Emitter};
use tokio::io::{AsyncBufReadExt, BufReader};
use tokio::sync::{Mutex as AsyncMutex, Notify};

use crate::core::error::{AppError, AppResult, ErrorCode};
use crate::core::logging::{log_event, LogLevel};
use crate::core::tray::refresh_tray_menu;
use crate::platform::windows::frp_credentials::{
    restrict_path_to_current_user, CredentialStoreState,
};
use crate::platform::windows::process::{
    collect_process_details, enumerate_processes, system_cpu_sample, terminate_verified_process,
    RawProcessRecord, SystemTimeSample,
};
use crate::storage::frp_db::{FrpDatabase, RuntimeSessionRow};

use super::admin_api::{fetch_frpc_admin_status, trigger_frpc_admin_reload};
use super::compatibility::resolve_version_capabilities;
use super::configuration::{
    redact_sensitive_text, render_profile_to_source, RenderSecretMode, RuntimeAdminInjection,
};
use super::diagnostics::match_diagnostic_rule_from_log;
use super::dto::{
    ConnectionState, ExternalFrpcProcessDto, FrpLogEntryDto, ProcessRunState,
    ProfileRuntimeStateDto,
};
use super::models::{
    ConfigFormat, FrpcProfile, InstalledVersionRecord, ProfileRunMode, ServerProfile,
};
use super::versions::list_installed_versions;

pub const EVENT_FRP_RUNTIME_CHANGED: &str = "frp:runtime-changed";
pub const EVENT_FRP_LOGS_BATCH: &str = "frp:logs-batch";
pub const EVENT_FRP_NOTIFICATION: &str = "frp:notification";

const MAX_IN_MEMORY_LOGS_PER_PROFILE: usize = 2000;
const MAX_LOG_FILE_BYTES: u64 = 10 * 1024 * 1024;

fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

fn generate_random_secret(len: usize) -> String {
    const ALPHABET: &[u8] = b"abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
    let mut raw = vec![0u8; len];
    OsRng.fill_bytes(&mut raw);
    raw.into_iter()
        .map(|b| ALPHABET[(b as usize) % ALPHABET.len()] as char)
        .collect()
}

fn allocate_loopback_port(preferred: Option<u16>, excluded: &[u16]) -> AppResult<u16> {
    if let Some(port) = preferred {
        if port >= 1024 && !excluded.contains(&port) {
            if let Ok(listener) = TcpListener::bind(("127.0.0.1", port)) {
                let actual = listener.local_addr().map(|a| a.port()).unwrap_or(port);
                drop(listener);
                return Ok(actual);
            }
        }
    }
    for _ in 0..8 {
        let listener = TcpListener::bind(("127.0.0.1", 0))
            .map_err(|e| AppError::new(ErrorCode::ResourceBusy).with_source(e))?;
        let port = listener
            .local_addr()
            .map_err(|e| AppError::internal().with_source(e))?
            .port();
        drop(listener);
        if !excluded.contains(&port) {
            return Ok(port);
        }
    }
    Err(AppError::new(ErrorCode::ResourceBusy).with_message_key("frp:errors.adminPortUnavailable"))
}

struct ManagedChildHandle {
    child: tokio::process::Child,
    stop_requested: Arc<AtomicBool>,
    admin_port: u16,
    admin_user: String,
    admin_password: String,
    runtime_config_path: PathBuf,
    pid: u32,
    creation_time_100ns: u64,
    binary_path: String,
    started_instant: Instant,
}

#[derive(Default)]
struct SupervisorInner {
    runtimes: HashMap<String, ProfileRuntimeStateDto>,
    children: HashMap<String, ManagedChildHandle>,
    logs: HashMap<String, VecDeque<FrpLogEntryDto>>,
    profile_locks: HashMap<String, Arc<AsyncMutex<()>>>,
    last_notify_at: HashMap<String, Instant>,
    prev_cpu_sample: Option<SystemTimeSample>,
    prev_proc_cpu: HashMap<(u32, u64), u64>,
    monitor_wake: Arc<Notify>,
}

pub struct FrpSupervisor {
    frp_root: PathBuf,
    db: Arc<FrpDatabase>,
    creds: Arc<CredentialStoreState>,
    log_seq: AtomicU64,
    shutting_down: AtomicBool,
    inner: std::sync::Mutex<SupervisorInner>,
}

impl FrpSupervisor {
    pub fn new(
        frp_root: PathBuf,
        db: Arc<FrpDatabase>,
        creds: Arc<CredentialStoreState>,
    ) -> Arc<Self> {
        let _ = fs::create_dir_all(frp_root.join("binaries"));
        let _ = fs::create_dir_all(frp_root.join("profiles"));
        let _ = fs::create_dir_all(frp_root.join("runtime"));
        let _ = fs::create_dir_all(frp_root.join("logs"));
        let _ = fs::create_dir_all(frp_root.join("certificates"));
        let _ = fs::create_dir_all(frp_root.join("backups"));
        let _ = fs::create_dir_all(frp_root.join("cache"));

        Arc::new(Self {
            frp_root,
            db,
            creds,
            log_seq: AtomicU64::new(1),
            shutting_down: AtomicBool::new(false),
            inner: std::sync::Mutex::new(SupervisorInner::default()),
        })
    }

    pub fn frp_root(&self) -> &Path {
        &self.frp_root
    }

    pub fn db(&self) -> &Arc<FrpDatabase> {
        &self.db
    }

    pub fn creds(&self) -> &Arc<CredentialStoreState> {
        &self.creds
    }

    pub fn spawn_background_loops(self: &Arc<Self>, app: AppHandle) {
        let sup = Arc::clone(self);
        tauri::async_runtime::spawn(async move {
            sup.recover_orphaned_sessions(&app);
            loop {
                if sup.shutting_down.load(Ordering::SeqCst) {
                    break;
                }
                sup.poll_running_instances(&app).await;
                let wake = {
                    sup.inner
                        .lock()
                        .map(|g| Arc::clone(&g.monitor_wake))
                        .unwrap_or_else(|_| Arc::new(Notify::new()))
                };
                tokio::select! {
                    _ = tokio::time::sleep(Duration::from_millis(2500)) => {}
                    _ = wake.notified() => {}
                }
            }
        });
    }

    fn profile_lock(&self, profile_id: &str) -> Arc<AsyncMutex<()>> {
        if let Ok(mut guard) = self.inner.lock() {
            return Arc::clone(
                guard
                    .profile_locks
                    .entry(profile_id.to_string())
                    .or_insert_with(|| Arc::new(AsyncMutex::new(()))),
            );
        }
        Arc::new(AsyncMutex::new(()))
    }

    fn recover_orphaned_sessions(&self, app: &AppHandle) {
        let Ok(sessions) = self.db.list_runtime_sessions() else {
            return;
        };
        if sessions.is_empty() {
            return;
        }
        let mut user_cache = HashMap::new();
        let procs = enumerate_processes(&mut user_cache);
        for sess in sessions {
            let alive = procs.iter().any(|p| {
                p.pid == sess.pid && p.creation_time_100ns == Some(sess.creation_time_100ns)
            });
            if !alive {
                let _ = self.db.remove_runtime_session(&sess.profile_id);
            } else {
                // Record read-only recovery state without assuming full stdout stream handle
                if let Ok(mut guard) = self.inner.lock() {
                    guard.runtimes.insert(
                        sess.profile_id.clone(),
                        ProfileRuntimeStateDto {
                            profile_id: sess.profile_id.clone(),
                            profile_name: sess.profile_id.clone(),
                            process_state: ProcessRunState::Running,
                            connection_state: ConnectionState::Unknown,
                            pid: Some(sess.pid),
                            creation_time_100ns: Some(sess.creation_time_100ns),
                            binary_path: Some(sess.binary_path),
                            binary_version: None,
                            admin_port: Some(sess.admin_port),
                            started_at_ms: Some(sess.started_at_ms),
                            last_connected_at_ms: None,
                            exit_code: None,
                            restart_count: 0,
                            last_error: None,
                            matched_diagnostic_rule_id: None,
                            cpu_percent: None,
                            memory_bytes: None,
                            thread_count: None,
                            handle_count: None,
                            pending_restart: false,
                            proxies: vec![],
                        },
                    );
                }
                let _ = app.emit(EVENT_FRP_RUNTIME_CHANGED, self.list_runtime_states());
            }
        }
    }

    pub fn load_profile(&self, profile_id: &str) -> AppResult<FrpcProfile> {
        for row in self.db.list_profiles()? {
            if row.id == profile_id {
                return serde_json::from_str::<FrpcProfile>(&row.payload_json)
                    .map_err(|e| AppError::internal().with_source(e));
            }
        }
        Err(AppError::new(ErrorCode::NotFound).with_message_key("frp:errors.profileNotFound"))
    }

    pub fn load_server(&self, server_id: &str) -> AppResult<Option<ServerProfile>> {
        for row in self.db.list_servers()? {
            if row.id == server_id {
                let srv = serde_json::from_str::<ServerProfile>(&row.payload_json)
                    .map_err(|e| AppError::internal().with_source(e))?;
                return Ok(Some(srv));
            }
        }
        Ok(None)
    }

    pub fn resolve_profile_version(
        &self,
        profile: &FrpcProfile,
    ) -> AppResult<InstalledVersionRecord> {
        let versions = list_installed_versions(&self.db)?;
        if let Some(ref vid) = profile.version_id {
            if let Some(found) = versions.iter().find(|v| &v.id == vid) {
                return Ok(found.clone());
            }
            return Err(AppError::new(ErrorCode::NotFound)
                .with_message_key("frp:errors.selectedVersionNotFound"));
        }
        if let Some(def) = versions.iter().find(|v| v.is_default) {
            return Ok(def.clone());
        }
        versions.into_iter().next().ok_or_else(|| {
            AppError::new(ErrorCode::NotFound).with_message_key("frp:errors.noFrpcInstalled")
        })
    }

    pub fn is_version_in_use(&self, version_id: &str) -> bool {
        if let Ok(guard) = self.inner.lock() {
            for (pid, st) in &guard.runtimes {
                if matches!(
                    st.process_state,
                    ProcessRunState::Starting
                        | ProcessRunState::Running
                        | ProcessRunState::Stopping
                ) {
                    if let Ok(prof) = self.load_profile(pid) {
                        if let Ok(resolved) = self.resolve_profile_version(&prof) {
                            if resolved.id == version_id {
                                return true;
                            }
                        }
                    }
                }
            }
        }
        false
    }

    pub fn list_runtime_states(&self) -> Vec<ProfileRuntimeStateDto> {
        let Ok(guard) = self.inner.lock() else {
            return vec![];
        };
        guard.runtimes.values().cloned().collect()
    }

    pub fn get_logs(&self, profile_id: Option<&str>, limit: usize) -> Vec<FrpLogEntryDto> {
        let Ok(guard) = self.inner.lock() else {
            return vec![];
        };
        let cap = limit.clamp(1, 2000);
        if let Some(pid) = profile_id {
            guard
                .logs
                .get(pid)
                .map(|dq| {
                    dq.iter()
                        .rev()
                        .take(cap)
                        .cloned()
                        .collect::<Vec<_>>()
                        .into_iter()
                        .rev()
                        .collect()
                })
                .unwrap_or_default()
        } else {
            let mut all: Vec<FrpLogEntryDto> = guard
                .logs
                .values()
                .flat_map(|dq| dq.iter().cloned())
                .collect();
            all.sort_by_key(|e| e.seq);
            if all.len() > cap {
                all.drain(..all.len() - cap);
            }
            all
        }
    }

    pub fn clear_logs(&self, profile_id: Option<&str>) {
        if let Ok(mut guard) = self.inner.lock() {
            if let Some(pid) = profile_id {
                guard.logs.remove(pid);
            } else {
                guard.logs.clear();
            }
        }
    }

    fn append_log_entry(
        &self,
        app: &AppHandle,
        profile_id: &str,
        level: &str,
        source: &str,
        raw_msg: &str,
    ) {
        let redacted = redact_sensitive_text(raw_msg);
        let hint = match_diagnostic_rule_from_log(&redacted).map(|m| m.rule_id);
        let proxy_name = extract_proxy_name_from_log(&redacted);
        let entry = FrpLogEntryDto {
            seq: self.log_seq.fetch_add(1, Ordering::SeqCst),
            profile_id: profile_id.to_string(),
            ts_ms: now_ms(),
            level: level.to_string(),
            source: source.to_string(),
            proxy_name,
            message: redacted.clone(),
            diagnostic_hint_id: hint.clone(),
        };

        // Write redacted log to rotating file on disk
        let log_dir = self.frp_root.join("logs").join(profile_id);
        let _ = fs::create_dir_all(&log_dir);
        let log_file = log_dir.join("frpc-runtime.log");
        if let Ok(meta) = fs::metadata(&log_file) {
            if meta.len() >= MAX_LOG_FILE_BYTES {
                let rotated = log_dir.join("frpc-runtime.log.1");
                let _ = fs::remove_file(&rotated);
                let _ = fs::rename(&log_file, &rotated);
            }
        }
        if let Ok(mut f) = OpenOptions::new().create(true).append(true).open(&log_file) {
            let _ = writeln!(
                f,
                "[{}] [{}] {}",
                entry.ts_ms,
                entry.level.to_ascii_uppercase(),
                redacted
            );
        }

        // Update ConnectionState heuristically from authentic FRPC log lines
        let lower = redacted.to_ascii_lowercase();
        let mut conn_changed = false;
        if let Ok(mut guard) = self.inner.lock() {
            let dq = guard.logs.entry(profile_id.to_string()).or_default();
            dq.push_back(entry.clone());
            while dq.len() > MAX_IN_MEMORY_LOGS_PER_PROFILE {
                dq.pop_front();
            }

            if let Some(rt) = guard.runtimes.get_mut(profile_id) {
                if let Some(ref h) = hint {
                    rt.matched_diagnostic_rule_id = Some(h.clone());
                }
                if lower.contains("login to server success") {
                    rt.connection_state = ConnectionState::Connected;
                    rt.last_connected_at_ms = Some(entry.ts_ms);
                    rt.last_error = None;
                    conn_changed = true;
                } else if lower.contains("token in login doesn't match")
                    || lower.contains("authorization failed")
                {
                    rt.connection_state = ConnectionState::AuthenticationFailed;
                    rt.last_error = Some(redacted.clone());
                    conn_changed = true;
                } else if lower.contains("try to reconnect") || lower.contains("reconnect") {
                    rt.connection_state = ConnectionState::Reconnecting;
                    conn_changed = true;
                } else if lower.contains("login to server failed")
                    || lower.contains("connect to server error")
                {
                    rt.connection_state = ConnectionState::ConnectionFailed;
                    rt.last_error = Some(redacted.clone());
                    conn_changed = true;
                }
            }
        }

        let _ = app.emit(EVENT_FRP_LOGS_BATCH, vec![entry]);
        if conn_changed {
            let dedup_key = if lower.contains("login to server success") {
                Some(("connected", "success"))
            } else if lower.contains("token in login doesn't match")
                || lower.contains("authorization failed")
            {
                Some(("auth_failed", "error"))
            } else if lower.contains("login to server failed") {
                Some(("conn_failed", "warning"))
            } else {
                None
            };
            if let Some((kind, level)) = dedup_key {
                let notify_key = format!("{profile_id}:{kind}");
                let should_emit = self
                    .inner
                    .lock()
                    .map(|mut g| {
                        let ok = g
                            .last_notify_at
                            .get(&notify_key)
                            .map_or(true, |t| t.elapsed() >= Duration::from_secs(30));
                        if ok {
                            g.last_notify_at.insert(notify_key, Instant::now());
                        }
                        ok
                    })
                    .unwrap_or(false);
                if should_emit {
                    let _ = app.emit(
                        EVENT_FRP_NOTIFICATION,
                        serde_json::json!({
                            "profileId": profile_id,
                            "kind": kind,
                            "level": level,
                            "detail": redacted,
                        }),
                    );
                }
            }
            let _ = app.emit(EVENT_FRP_RUNTIME_CHANGED, self.list_runtime_states());
            refresh_tray_menu(app);
        }
    }

    pub async fn start_profile(
        self: &Arc<Self>,
        app: &AppHandle,
        profile_id: &str,
        attempt_restart_count: u32,
    ) -> AppResult<ProfileRuntimeStateDto> {
        let lock = self.profile_lock(profile_id);
        let _guard = lock.lock().await;

        let profile = self.load_profile(profile_id)?;
        if profile.run_mode == ProfileRunMode::WindowsService {
            return Err(AppError::new(ErrorCode::InvalidArgument)
                .with_message_key("frp:errors.profileUsesWindowsService"));
        }

        // Prevent duplicate running instance
        {
            let guard = self
                .inner
                .lock()
                .map_err(|_| AppError::new(ErrorCode::InternalError))?;
            if let Some(existing) = guard.runtimes.get(profile_id) {
                if matches!(
                    existing.process_state,
                    ProcessRunState::Starting | ProcessRunState::Running
                ) {
                    return Ok(existing.clone());
                }
            }
        }

        let version = self.resolve_profile_version(&profile)?;
        let bin_path = PathBuf::from(&version.binary_path);
        if !bin_path.is_file() {
            return Err(AppError::new(ErrorCode::NotFound)
                .with_message_key("frp:versions.binaryMissingQuarantineHint"));
        }

        let server = match profile.server_id.as_deref() {
            Some(sid) => self.load_server(sid)?,
            None => None,
        };

        let caps = resolve_version_capabilities(Some(&version.version));
        let runtime_format = if caps.supports_ini_only {
            ConfigFormat::Ini
        } else if profile.config_format == ConfigFormat::Ini {
            ConfigFormat::Toml
        } else {
            profile.config_format
        };

        let used_ports: Vec<u16> = {
            let guard = self
                .inner
                .lock()
                .map_err(|_| AppError::new(ErrorCode::InternalError))?;
            guard.children.values().map(|c| c.admin_port).collect()
        };

        let admin_port = allocate_loopback_port(profile.preferred_admin_port, &used_ports)?;
        let admin_user = "dt_admin".to_string();
        let admin_password = generate_random_secret(24);
        let admin_injection = if profile.enable_admin_api && caps.supports_web_server {
            Some(RuntimeAdminInjection {
                addr: "127.0.0.1".to_string(),
                port: admin_port,
                user: admin_user.clone(),
                password: admin_password.clone(),
            })
        } else {
            None
        };

        let runtime_dir = self.frp_root.join("runtime").join(&profile.id);
        fs::create_dir_all(&runtime_dir).map_err(|e| AppError::internal().with_source(e))?;
        let _ = restrict_path_to_current_user(&runtime_dir);

        let ext = match runtime_format {
            ConfigFormat::Toml => "toml",
            ConfigFormat::Yaml => "yaml",
            ConfigFormat::Json => "json",
            ConfigFormat::Ini => "ini",
        };
        let runtime_config_path = runtime_dir.join(format!("frpc.{ext}"));
        let rendered = render_profile_to_source(
            &profile,
            server.as_ref(),
            Some(&self.creds),
            runtime_format,
            RenderSecretMode::RuntimePlaintext,
            admin_injection.as_ref(),
            None,
        )?;
        fs::write(&runtime_config_path, rendered.as_bytes())
            .map_err(|e| AppError::internal().with_source(e))?;
        let _ = restrict_path_to_current_user(&runtime_config_path);

        let work_dir = profile
            .work_dir
            .as_deref()
            .filter(|s| !s.trim().is_empty())
            .map(PathBuf::from)
            .filter(|p| p.is_dir())
            .unwrap_or_else(|| runtime_dir.clone());

        let mut cmd = tokio::process::Command::new(&bin_path);
        cmd.arg("-c")
            .arg(&runtime_config_path)
            .current_dir(&work_dir)
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());
        #[cfg(target_os = "windows")]
        {
            cmd.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
        }

        let mut child = cmd
            .spawn()
            .map_err(|e| AppError::new(ErrorCode::PermissionDenied).with_source(e))?;
        let pid = child.id().unwrap_or(0);
        let creation_time = collect_process_details(pid)
            .creation_time_100ns
            .unwrap_or(0);
        let started_ms = now_ms();

        let stdout = child.stdout.take();
        let stderr = child.stderr.take();
        let stop_flag = Arc::new(AtomicBool::new(false));

        let initial_state = ProfileRuntimeStateDto {
            profile_id: profile.id.clone(),
            profile_name: profile.name.clone(),
            process_state: ProcessRunState::Running,
            connection_state: ConnectionState::Connecting,
            pid: Some(pid),
            creation_time_100ns: Some(creation_time),
            binary_path: Some(version.binary_path.clone()),
            binary_version: Some(version.version.clone()),
            admin_port: admin_injection.as_ref().map(|a| a.port),
            started_at_ms: Some(started_ms),
            last_connected_at_ms: None,
            exit_code: None,
            restart_count: attempt_restart_count,
            last_error: None,
            matched_diagnostic_rule_id: None,
            cpu_percent: None,
            memory_bytes: None,
            thread_count: None,
            handle_count: None,
            pending_restart: false,
            proxies: vec![],
        };

        {
            let mut guard = self
                .inner
                .lock()
                .map_err(|_| AppError::new(ErrorCode::InternalError))?;
            guard
                .runtimes
                .insert(profile.id.clone(), initial_state.clone());
            guard.children.insert(
                profile.id.clone(),
                ManagedChildHandle {
                    child,
                    stop_requested: Arc::clone(&stop_flag),
                    admin_port,
                    admin_user,
                    admin_password,
                    runtime_config_path: runtime_config_path.clone(),
                    pid,
                    creation_time_100ns: creation_time,
                    binary_path: version.binary_path.clone(),
                    started_instant: Instant::now(),
                },
            );
            guard.monitor_wake.notify_one();
        }

        let _ = self.db.upsert_runtime_session(&RuntimeSessionRow {
            profile_id: profile.id.clone(),
            pid,
            creation_time_100ns: creation_time,
            binary_path: version.binary_path.clone(),
            admin_port,
            started_at_ms: started_ms,
        });
        let _ = self.db.record_operation(
            "profile",
            &profile.id,
            &profile.name,
            "start",
            "ok",
            &format!("PID {pid}, FRPC {}", version.version),
            started_ms,
        );

        self.append_log_entry(
            app,
            &profile.id,
            "info",
            "supervisor",
            &format!("Started FRPC {} (PID {pid})", version.version),
        );

        if let Some(out) = stdout {
            let sup = Arc::clone(self);
            let app_c = app.clone();
            let pid_str = profile.id.clone();
            tauri::async_runtime::spawn(async move {
                let mut lines = BufReader::new(out).lines();
                while let Ok(Some(line)) = lines.next_line().await {
                    let lvl = infer_log_level(&line);
                    sup.append_log_entry(&app_c, &pid_str, lvl, "frpc_stdout", &line);
                }
            });
        }
        if let Some(err) = stderr {
            let sup = Arc::clone(self);
            let app_c = app.clone();
            let pid_str = profile.id.clone();
            tauri::async_runtime::spawn(async move {
                let mut lines = BufReader::new(err).lines();
                while let Ok(Some(line)) = lines.next_line().await {
                    let lvl = infer_log_level(&line);
                    sup.append_log_entry(&app_c, &pid_str, lvl, "frpc_stderr", &line);
                }
            });
        }

        let _ = app.emit(EVENT_FRP_RUNTIME_CHANGED, self.list_runtime_states());
        refresh_tray_menu(app);
        Ok(initial_state)
    }

    pub async fn stop_profile(
        self: &Arc<Self>,
        app: &AppHandle,
        profile_id: &str,
    ) -> AppResult<ProfileRuntimeStateDto> {
        let lock = self.profile_lock(profile_id);
        let _guard = lock.lock().await;

        let handle_opt = {
            let mut guard = self
                .inner
                .lock()
                .map_err(|_| AppError::new(ErrorCode::InternalError))?;
            if let Some(rt) = guard.runtimes.get_mut(profile_id) {
                rt.process_state = ProcessRunState::Stopping;
            }
            guard.children.remove(profile_id)
        };

        if let Some(mut handle) = handle_opt {
            handle.stop_requested.store(true, Ordering::SeqCst);
            let _ = handle.child.start_kill();
            let _ = tokio::time::timeout(Duration::from_secs(4), handle.child.wait()).await;
            let _ = fs::remove_file(&handle.runtime_config_path);
        } else {
            // Check persisted orphaned session if GUI restarted while FRPC kept running
            if let Ok(sessions) = self.db.list_runtime_sessions() {
                if let Some(sess) = sessions.into_iter().find(|s| s.profile_id == profile_id) {
                    let _ = terminate_verified_process(sess.pid, Some(sess.creation_time_100ns));
                }
            }
        }

        let _ = self.db.remove_runtime_session(profile_id);
        let stopped_state = {
            let mut guard = self
                .inner
                .lock()
                .map_err(|_| AppError::new(ErrorCode::InternalError))?;
            let entry = guard
                .runtimes
                .entry(profile_id.to_string())
                .or_insert_with(|| ProfileRuntimeStateDto {
                    profile_id: profile_id.to_string(),
                    profile_name: profile_id.to_string(),
                    process_state: ProcessRunState::Stopped,
                    connection_state: ConnectionState::Disconnected,
                    pid: None,
                    creation_time_100ns: None,
                    binary_path: None,
                    binary_version: None,
                    admin_port: None,
                    started_at_ms: None,
                    last_connected_at_ms: None,
                    exit_code: Some(0),
                    restart_count: 0,
                    last_error: None,
                    matched_diagnostic_rule_id: None,
                    cpu_percent: None,
                    memory_bytes: None,
                    thread_count: None,
                    handle_count: None,
                    pending_restart: false,
                    proxies: vec![],
                });
            entry.process_state = ProcessRunState::Stopped;
            entry.connection_state = ConnectionState::Disconnected;
            entry.pid = None;
            entry.cpu_percent = None;
            entry.memory_bytes = None;
            entry.proxies.clear();
            entry.clone()
        };

        self.append_log_entry(
            app,
            profile_id,
            "info",
            "supervisor",
            "Stopped FRPC instance",
        );
        let _ = self.db.record_operation(
            "profile",
            profile_id,
            &stopped_state.profile_name,
            "stop",
            "ok",
            "Stopped by user",
            now_ms(),
        );
        let _ = app.emit(EVENT_FRP_RUNTIME_CHANGED, self.list_runtime_states());
        refresh_tray_menu(app);
        Ok(stopped_state)
    }

    pub async fn restart_profile(
        self: &Arc<Self>,
        app: &AppHandle,
        profile_id: &str,
    ) -> AppResult<ProfileRuntimeStateDto> {
        self.stop_profile(app, profile_id).await?;
        self.start_profile(app, profile_id, 0).await
    }

    pub async fn reload_profile_config(
        self: &Arc<Self>,
        app: &AppHandle,
        profile_id: &str,
    ) -> AppResult<ProfileRuntimeStateDto> {
        let profile = self.load_profile(profile_id)?;
        let server = match profile.server_id.as_deref() {
            Some(sid) => self.load_server(sid)?,
            None => None,
        };

        let creds_info = {
            let guard = self
                .inner
                .lock()
                .map_err(|_| AppError::new(ErrorCode::InternalError))?;
            guard.children.get(profile_id).map(|h| {
                (
                    h.admin_port,
                    h.admin_user.clone(),
                    h.admin_password.clone(),
                    h.runtime_config_path.clone(),
                    h.binary_path.clone(),
                )
            })
        };

        let Some((port, user, password, cfg_path, bin_path)) = creds_info else {
            return Err(
                AppError::new(ErrorCode::NotFound).with_message_key("frp:errors.profileNotRunning")
            );
        };

        let rendered = render_profile_to_source(
            &profile,
            server.as_ref(),
            Some(&self.creds),
            profile.config_format,
            RenderSecretMode::RuntimePlaintext,
            Some(&RuntimeAdminInjection {
                addr: "127.0.0.1".to_string(),
                port,
                user: user.clone(),
                password: password.clone(),
            }),
            None,
        )?;

        let backup = fs::read_to_string(&cfg_path).ok();
        fs::write(&cfg_path, rendered.as_bytes())
            .map_err(|e| AppError::internal().with_source(e))?;

        let reload_res = trigger_frpc_admin_reload(port, &user, &password).await;
        if let Err(err) = reload_res {
            // Fallback: try `frpc reload -c <cfg_path>`, or restore last known good config
            let mut cmd = tokio::process::Command::new(&bin_path);
            cmd.arg("reload").arg("-c").arg(&cfg_path);
            #[cfg(target_os = "windows")]
            cmd.creation_flags(0x0800_0000);
            let cli_ok = tokio::time::timeout(Duration::from_secs(5), cmd.status())
                .await
                .ok()
                .and_then(|r| r.ok())
                .is_some_and(|s| s.success());
            if !cli_ok {
                if let Some(prev) = backup {
                    let _ = fs::write(&cfg_path, prev);
                }
                return Err(err);
            }
        }

        self.append_log_entry(
            app,
            profile_id,
            "info",
            "supervisor",
            "Reloaded FRPC proxy configuration dynamically",
        );
        self.poll_running_instances(app).await;
        self.list_runtime_states()
            .into_iter()
            .find(|r| r.profile_id == profile_id)
            .ok_or_else(|| AppError::new(ErrorCode::NotFound))
    }

    async fn poll_running_instances(self: &Arc<Self>, app: &AppHandle) {
        let mut exited_profiles: Vec<(String, i32, bool, Duration)> = Vec::new();
        let mut admin_targets: Vec<(String, u16, String, String, u32, u64)> = Vec::new();

        {
            let Ok(mut guard) = self.inner.lock() else {
                return;
            };
            let keys: Vec<String> = guard.children.keys().cloned().collect();
            for pid_key in keys {
                if let Some(handle) = guard.children.get_mut(&pid_key) {
                    match handle.child.try_wait() {
                        Ok(Some(status)) => {
                            let code = status.code().unwrap_or(-1);
                            let stop_req = handle.stop_requested.load(Ordering::SeqCst);
                            let uptime = handle.started_instant.elapsed();
                            exited_profiles.push((pid_key, code, stop_req, uptime));
                        }
                        Ok(None) => {
                            admin_targets.push((
                                pid_key,
                                handle.admin_port,
                                handle.admin_user.clone(),
                                handle.admin_password.clone(),
                                handle.pid,
                                handle.creation_time_100ns,
                            ));
                        }
                        Err(_) => {}
                    }
                }
            }
        }

        for (pid_key, code, stop_req, uptime) in exited_profiles {
            if let Ok(mut guard) = self.inner.lock() {
                if let Some(h) = guard.children.remove(&pid_key) {
                    let _ = fs::remove_file(&h.runtime_config_path);
                }
                if let Some(rt) = guard.runtimes.get_mut(&pid_key) {
                    rt.exit_code = Some(code);
                    rt.pid = None;
                    rt.cpu_percent = None;
                    rt.memory_bytes = None;
                    rt.proxies.clear();
                    rt.process_state = if stop_req || code == 0 {
                        ProcessRunState::Exited
                    } else {
                        ProcessRunState::Crashed
                    };
                    if rt.connection_state != ConnectionState::AuthenticationFailed {
                        rt.connection_state = ConnectionState::Disconnected;
                    }
                }
            }
            let _ = self.db.remove_runtime_session(&pid_key);
            self.append_log_entry(
                app,
                &pid_key,
                if stop_req || code == 0 {
                    "info"
                } else {
                    "error"
                },
                "supervisor",
                &format!("FRPC process exited with code {code} (stop_requested={stop_req})"),
            );

            // Smart auto-restart policy: NEVER auto-restart if manually stopped or auth failed
            if !stop_req && code != 0 && !self.shutting_down.load(Ordering::SeqCst) {
                if let Ok(prof) = self.load_profile(&pid_key) {
                    let cur_state = self
                        .inner
                        .lock()
                        .ok()
                        .and_then(|g| g.runtimes.get(&pid_key).cloned());
                    let is_auth_fail = cur_state.as_ref().is_some_and(|s| {
                        s.connection_state == ConnectionState::AuthenticationFailed
                    });
                    let prev_restarts = cur_state.map(|s| s.restart_count).unwrap_or(0);
                    let effective_restarts = if uptime.as_secs()
                        >= u64::from(prof.reconnect_policy.stability_reset_secs)
                    {
                        0
                    } else {
                        prev_restarts
                    };
                    if prof.reconnect_policy.auto_restart_on_crash
                        && !is_auth_fail
                        && effective_restarts < prof.reconnect_policy.max_retries
                    {
                        let next_attempt = effective_restarts + 1;
                        let shift = (next_attempt.saturating_sub(1)).min(6);
                        let backoff = u64::from(prof.reconnect_policy.initial_backoff_secs)
                            .saturating_mul(1u64 << shift)
                            .min(u64::from(prof.reconnect_policy.max_backoff_secs));
                        let sup = Arc::clone(self);
                        let app_c = app.clone();
                        let pid_c = pid_key.clone();
                        self.append_log_entry(
                            app,
                            &pid_key,
                            "warn",
                            "supervisor",
                            &format!(
                                "Scheduling restart attempt {next_attempt}/{} in {backoff}s",
                                prof.reconnect_policy.max_retries
                            ),
                        );
                        tauri::async_runtime::spawn(async move {
                            tokio::time::sleep(Duration::from_secs(backoff)).await;
                            if !sup.shutting_down.load(Ordering::SeqCst) {
                                let _ = sup.start_profile(&app_c, &pid_c, next_attempt).await;
                            }
                        });
                    }
                }
            }
            let _ = app.emit(EVENT_FRP_RUNTIME_CHANGED, self.list_runtime_states());
            refresh_tray_menu(app);
        }

        if admin_targets.is_empty() {
            return;
        }

        // Collect process CPU/Memory/Threads/Handles cleanly reusing TASK-015 Win32 enumerator
        let mut user_cache = HashMap::new();
        let proc_list = enumerate_processes(&mut user_cache);
        let sys_sample = system_cpu_sample();
        let proc_by_key: HashMap<(u32, u64), &RawProcessRecord> = proc_list
            .iter()
            .filter_map(|p| p.creation_time_100ns.map(|ct| ((p.pid, ct), p)))
            .collect();

        let total_sys_delta = {
            let mut guard = match self.inner.lock() {
                Ok(g) => g,
                Err(_) => return,
            };
            let delta = match (guard.prev_cpu_sample, sys_sample) {
                (Some(prev), Some(curr)) => {
                    let dk = curr
                        .total_kernel_100ns
                        .saturating_sub(prev.total_kernel_100ns);
                    let du = curr.total_user_100ns.saturating_sub(prev.total_user_100ns);
                    Some((dk + du).max(1))
                }
                _ => None,
            };
            guard.prev_cpu_sample = sys_sample;
            delta
        };

        for (pid_key, port, user, pw, os_pid, ct) in admin_targets {
            let prof_opt = self.load_profile(&pid_key).ok();
            let proxies = if let Some(ref prof) = prof_opt {
                fetch_frpc_admin_status(port, &user, &pw, &prof.proxies)
                    .await
                    .ok()
            } else {
                None
            };

            if let Ok(mut guard) = self.inner.lock() {
                let cpu_pct = if let (Some(rec), Some(sys_delta)) =
                    (proc_by_key.get(&(os_pid, ct)), total_sys_delta)
                {
                    let total_proc = rec
                        .kernel_time_100ns
                        .unwrap_or(0)
                        .saturating_add(rec.user_time_100ns.unwrap_or(0));
                    let prev = guard.prev_proc_cpu.insert((os_pid, ct), total_proc);
                    prev.map(|p| {
                        let d = total_proc.saturating_sub(p);
                        ((d as f64 / sys_delta as f64) * 100.0).clamp(0.0, 100.0)
                    })
                } else {
                    None
                };

                if let Some(rt) = guard.runtimes.get_mut(&pid_key) {
                    if let Some(rec) = proc_by_key.get(&(os_pid, ct)) {
                        rt.cpu_percent = cpu_pct;
                        rt.memory_bytes = rec.working_set_bytes;
                        rt.thread_count = Some(rec.thread_count);
                        rt.handle_count = rec.handle_count;
                    }
                    if let Some(px_list) = proxies {
                        rt.proxies = px_list;
                    }
                }
            }
        }

        let _ = app.emit(EVENT_FRP_RUNTIME_CHANGED, self.list_runtime_states());
    }

    pub fn scan_external_frpc_processes(&self) -> Vec<ExternalFrpcProcessDto> {
        let mut user_cache = HashMap::new();
        let all = enumerate_processes(&mut user_cache);
        let managed_pids: std::collections::HashSet<(u32, u64)> = self
            .inner
            .lock()
            .map(|g| {
                g.children
                    .values()
                    .map(|c| (c.pid, c.creation_time_100ns))
                    .collect()
            })
            .unwrap_or_default();

        all.into_iter()
            .filter(|p| {
                let lower = p.name.to_ascii_lowercase();
                (lower == "frpc.exe" || lower == "frpc")
                    && !p
                        .creation_time_100ns
                        .is_some_and(|ct| managed_pids.contains(&(p.pid, ct)))
            })
            .map(|p| {
                let details = collect_process_details(p.pid);
                ExternalFrpcProcessDto {
                    pid: p.pid,
                    name: p.name,
                    exe_path: p.exe_path,
                    command_line: details.command_line,
                    cpu_percent: None,
                    memory_bytes: p.working_set_bytes,
                }
            })
            .collect()
    }

    pub fn tray_summary(&self) -> (usize, usize, usize) {
        let Ok(guard) = self.inner.lock() else {
            return (0, 0, 0);
        };
        let mut running = 0usize;
        let mut connected = 0usize;
        let mut errors = 0usize;
        for rt in guard.runtimes.values() {
            if matches!(
                rt.process_state,
                ProcessRunState::Running | ProcessRunState::Starting
            ) {
                running += 1;
            }
            if rt.connection_state == ConnectionState::Connected {
                connected += 1;
            }
            if matches!(
                rt.connection_state,
                ConnectionState::AuthenticationFailed | ConnectionState::ConnectionFailed
            ) || rt.process_state == ProcessRunState::Crashed
            {
                errors += 1;
            }
        }
        (running, connected, errors)
    }

    pub fn shutdown(&self) {
        self.shutting_down.store(true, Ordering::SeqCst);
        let handles: Vec<(String, ManagedChildHandle)> = {
            let Ok(mut guard) = self.inner.lock() else {
                return;
            };
            guard.children.drain().collect()
        };
        for (pid, mut h) in handles {
            h.stop_requested.store(true, Ordering::SeqCst);
            let _ = h.child.start_kill();
            let _ = fs::remove_file(&h.runtime_config_path);
            let _ = self.db.remove_runtime_session(&pid);
            log_event(
                LogLevel::Info,
                "modules::frp::supervisor",
                &format!("Stopped managed FRPC profile '{pid}' during application shutdown"),
            );
        }
    }
}

fn infer_log_level(line: &str) -> &'static str {
    let lower = line.to_ascii_lowercase();
    if lower.contains("[e]") || lower.contains(" error ") || lower.contains("failed") {
        "error"
    } else if lower.contains("[w]") || lower.contains(" warn") {
        "warn"
    } else if lower.contains("[d]") || lower.contains(" debug ") {
        "debug"
    } else if lower.contains("[t]") || lower.contains(" trace ") {
        "trace"
    } else {
        "info"
    }
}

fn extract_proxy_name_from_log(line: &str) -> Option<String> {
    let start = line.find('[')?;
    let rest = &line[start + 1..];
    let end = rest.find(']')?;
    let candidate = rest[..end].trim();
    if candidate.is_empty() || candidate.len() > 48 || candidate.len() == 1 {
        return None;
    }
    if candidate.contains(':') || candidate.contains('/') {
        return None;
    }
    Some(candidate.to_string())
}
