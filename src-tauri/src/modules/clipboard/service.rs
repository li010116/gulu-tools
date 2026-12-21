use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{self, RecvTimeoutError};
use std::sync::{Arc, Mutex};
use std::thread::{self, JoinHandle};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use base64::{engine::general_purpose::STANDARD as BASE64, Engine};
use png::{BitDepth, ColorType, Decoder, Encoder};
use sha2::{Digest, Sha256};
use tauri::{AppHandle, Emitter, Manager};

use crate::core::error::{AppError, AppResult, ErrorCode};
use crate::core::events::EVENT_CLIPBOARD_CHANGED;
use crate::core::logging::{log_event, LogLevel};
use crate::core::settings::SettingsManagerState;
use crate::modules::clipboard::classifier::{build_preview_text, classify_text_content};
use crate::modules::clipboard::models::{
    ClipboardChangedEventDto, ClipboardFormatMetaDto, ClipboardItemDetailDto,
    ClipboardItemSummaryDto, ClipboardListQuery, ClipboardListResponse, ClipboardSettingsDto,
    ClipboardStatsDto, ClipboardStatusDto, CollectionDto, ContentKind, DedupePolicy,
    ExportClipboardRequest, ImportCommitRequest, ImportCommitResponse, ImportPreviewResponse,
    MonitorState, PasteActionMode, PasteQueueEntryDto, SaveCollectionRequest, SaveSnippetRequest,
    SensitivePolicy, SnippetDto, TagDto, TransformExecuteRequest, TransformExecuteResponse,
    TransformSpecDto,
};
use crate::modules::clipboard::privacy::{detect_sensitive_content, matches_excluded_app};
use crate::modules::clipboard::storage::{inspect_file_entry, ClipboardStorage, NewCapturedItem};
use crate::modules::clipboard::transform::{
    execute_transform, generate_uuid_v4, list_transform_specs, unix_secs_to_utc_ymd_hms,
};
use crate::platform::windows::clipboard::listener::NativeClipboardListener;
use crate::platform::windows::clipboard::types::{
    ClipboardListenerSignal, ClipboardWritePayload, ForegroundTargetInfo, PasteDeliveryOutcome,
    PasteOutcomeKind, RawClipboardSnapshot,
};
use crate::platform::windows::clipboard::win32_io;
use crate::platform::windows::icons::ProcessIconCacheState;

pub const EVENT_CLIPBOARD_STATUS: &str = "clipboard:status";
pub const CLIPBOARD_MODULE_ID: &str = "clipboard";

#[derive(Debug, Default)]
struct ClipboardRuntimeInner {
    app: Option<AppHandle>,
    settings: ClipboardSettingsDto,
    monitor_state: MonitorStateWrapper,
    paused_by_user: bool,
    privacy_mode_until_ms: Option<i64>,
    last_sequence_number: u32,
    last_self_marker: Option<String>,
    last_self_sequence: Option<u32>,
    last_captured_at_ms: Option<i64>,
    last_excluded_reason: Option<String>,
    last_error: Option<String>,
    target_window: Option<ForegroundTargetInfo>,
    previous_clipboard: Option<RawClipboardSnapshot>,
    paste_queue: Vec<PasteQueueEntryDto>,
    listener: Option<NativeClipboardListener>,
}

#[derive(Debug, Clone, Copy)]
struct MonitorStateWrapper(MonitorState);

impl Default for MonitorStateWrapper {
    fn default() -> Self {
        Self(MonitorState::Disabled)
    }
}

pub struct ClipboardModuleState {
    storage: Mutex<Option<Arc<ClipboardStorage>>>,
    inner: Arc<Mutex<ClipboardRuntimeInner>>,
    worker_stop: Arc<AtomicBool>,
    worker_handle: Mutex<Option<JoinHandle<()>>>,
}

impl Default for ClipboardModuleState {
    fn default() -> Self {
        Self {
            storage: Mutex::new(None),
            inner: Arc::new(Mutex::new(ClipboardRuntimeInner::default())),
            worker_stop: Arc::new(AtomicBool::new(false)),
            worker_handle: Mutex::new(None),
        }
    }
}

impl ClipboardModuleState {
    pub fn initialize(&self, app: &AppHandle) {
        let base_dir = app
            .path()
            .app_data_dir()
            .unwrap_or_else(|_| std::env::temp_dir().join("desktop-tools"))
            .join("clipboard");

        match ClipboardStorage::open(base_dir) {
            Ok(storage) => {
                if let Ok(mut st_guard) = self.storage.lock() {
                    *st_guard = Some(Arc::new(storage));
                }
            }
            Err(err) => {
                log_event(
                    LogLevel::Error,
                    "modules::clipboard",
                    &format!("Failed to open clipboard SQLite storage: {err}"),
                );
                if let Ok(mut guard) = self.inner.lock() {
                    guard.monitor_state.0 = MonitorState::Error;
                    guard.last_error = Some("storageInitFailed".to_string());
                }
                return;
            }
        }

        let loaded_settings = app
            .try_state::<SettingsManagerState>()
            .and_then(|s| s.snapshot(None).ok())
            .and_then(|dto| dto.module_settings.get(CLIPBOARD_MODULE_ID).cloned())
            .and_then(|val| serde_json::from_value::<ClipboardSettingsDto>(val).ok())
            .unwrap_or_default();

        if let Ok(mut guard) = self.inner.lock() {
            guard.app = Some(app.clone());
            guard.settings = loaded_settings.clone();
            guard.last_sequence_number = win32_io::current_clipboard_sequence();
            guard.monitor_state.0 =
                if loaded_settings.consent_accepted && loaded_settings.history_enabled {
                    MonitorState::Monitoring
                } else {
                    MonitorState::Disabled
                };
        }

        self.start_listener_if_needed();
    }

    pub fn shutdown(&self) {
        self.worker_stop.store(true, Ordering::SeqCst);
        if let Ok(mut guard) = self.inner.lock() {
            if let Some(mut listener) = guard.listener.take() {
                listener.stop();
            }
        }
        if let Ok(mut handle_guard) = self.worker_handle.lock() {
            if let Some(handle) = handle_guard.take() {
                let _ = handle.join();
            }
        }
        if let Ok(st) = self.storage() {
            st.clear_session_only();
        }
    }

    fn storage(&self) -> AppResult<Arc<ClipboardStorage>> {
        self.storage
            .lock()
            .map_err(|_| AppError::new(ErrorCode::InternalError))?
            .clone()
            .ok_or_else(|| AppError::new(ErrorCode::StorageError))
    }

    fn start_listener_if_needed(&self) {
        let should_run = self
            .inner
            .lock()
            .map(|g| g.listener.is_none())
            .unwrap_or(false);
        if !should_run {
            return;
        }

        let (tx, rx) = mpsc::channel::<ClipboardListenerSignal>();
        let listener = NativeClipboardListener::start(tx);
        if let Ok(mut guard) = self.inner.lock() {
            guard.listener = Some(listener);
        }

        self.worker_stop.store(false, Ordering::SeqCst);
        let stop_flag = Arc::clone(&self.worker_stop);
        let inner_arc = Arc::clone(&self.inner);
        let storage_opt = self.storage.lock().ok().and_then(|g| g.clone());

        let handle = thread::Builder::new()
            .name("clipboard-worker".to_string())
            .spawn(move || {
                let mut last_full_cleanup = std::time::Instant::now();
                while !stop_flag.load(Ordering::SeqCst) {
                    match rx.recv_timeout(Duration::from_secs(10)) {
                        Ok(signal) => {
                            if stop_flag.load(Ordering::SeqCst) {
                                break;
                            }
                            Self::handle_listener_signal(&inner_arc, &storage_opt, signal);
                        }
                        Err(RecvTimeoutError::Timeout) => {
                            let run_full = last_full_cleanup.elapsed() >= Duration::from_secs(300);
                            Self::handle_periodic_maintenance(&inner_arc, &storage_opt, run_full);
                            if run_full {
                                last_full_cleanup = std::time::Instant::now();
                            }
                        }
                        Err(RecvTimeoutError::Disconnected) => break,
                    }
                }
            })
            .ok();

        if let Ok(mut handle_guard) = self.worker_handle.lock() {
            *handle_guard = handle;
        }
    }

    fn handle_periodic_maintenance(
        inner_arc: &Arc<Mutex<ClipboardRuntimeInner>>,
        storage_opt: &Option<Arc<ClipboardStorage>>,
        run_full_cleanup: bool,
    ) {
        let now_ms = current_now_ms();
        let (expired_privacy, settings_copy, app_opt) = {
            let Ok(mut guard) = inner_arc.lock() else {
                return;
            };
            let mut changed = false;
            if let Some(until) = guard.privacy_mode_until_ms {
                if now_ms >= until {
                    guard.privacy_mode_until_ms = None;
                    guard.paused_by_user = false;
                    guard.monitor_state.0 =
                        if guard.settings.consent_accepted && guard.settings.history_enabled {
                            MonitorState::Monitoring
                        } else {
                            MonitorState::Disabled
                        };
                    changed = true;
                }
            }
            (changed, guard.settings.clone(), guard.app.clone())
        };

        let removed = if let Some(ref st) = storage_opt {
            if run_full_cleanup {
                st.run_retention_and_capacity_cleanup(
                    now_ms,
                    settings_copy.max_items,
                    settings_copy.retention_days,
                    settings_copy.trash_retention_days,
                    settings_copy.max_total_mb,
                    settings_copy.auto_cleanup_enabled,
                )
                .unwrap_or(0)
            } else {
                st.delete_expired_only(now_ms).unwrap_or(0)
            }
        } else {
            0
        };

        if removed > 0 || expired_privacy {
            if let Some(ref app) = app_opt {
                Self::emit_changed_internal(
                    app,
                    inner_arc,
                    storage_opt,
                    if expired_privacy && removed == 0 {
                        "privacyExpired"
                    } else {
                        "maintenance"
                    },
                    None,
                );
            }
        }
    }

    fn handle_listener_signal(
        inner_arc: &Arc<Mutex<ClipboardRuntimeInner>>,
        storage_opt: &Option<Arc<ClipboardStorage>>,
        signal: ClipboardListenerSignal,
    ) {
        let now_ms = current_now_ms();
        match signal {
            ClipboardListenerSignal::ListenerError => {
                if let Ok(mut guard) = inner_arc.lock() {
                    guard.monitor_state.0 = MonitorState::Error;
                    guard.last_error = Some("listenerInitFailed".to_string());
                    if let Some(app) = guard.app.clone() {
                        drop(guard);
                        Self::emit_changed_internal(&app, inner_arc, storage_opt, "status", None);
                    }
                }
            }
            ClipboardListenerSignal::PowerSuspend | ClipboardListenerSignal::SessionLocked => {
                if let Ok(mut guard) = inner_arc.lock() {
                    if guard.monitor_state.0 == MonitorState::Monitoring {
                        guard.monitor_state.0 = MonitorState::Paused;
                    }
                    if let Some(app) = guard.app.clone() {
                        drop(guard);
                        Self::emit_changed_internal(&app, inner_arc, storage_opt, "paused", None);
                    }
                }
            }
            ClipboardListenerSignal::PowerResume | ClipboardListenerSignal::SessionUnlocked => {
                if let Ok(mut guard) = inner_arc.lock() {
                    let privacy_active = guard
                        .privacy_mode_until_ms
                        .map(|u| u > now_ms)
                        .unwrap_or(false);
                    if !guard.paused_by_user
                        && !privacy_active
                        && guard.settings.consent_accepted
                        && guard.settings.history_enabled
                    {
                        guard.monitor_state.0 = MonitorState::Monitoring;
                    }
                    if let Some(app) = guard.app.clone() {
                        drop(guard);
                        Self::emit_changed_internal(&app, inner_arc, storage_opt, "resumed", None);
                    }
                }
            }
            ClipboardListenerSignal::ClipboardUpdated { sequence_number } => {
                let (can_capture, settings, self_marker, self_seq, app_opt) = {
                    let Ok(mut guard) = inner_arc.lock() else {
                        return;
                    };
                    if guard
                        .privacy_mode_until_ms
                        .map(|u| u <= now_ms)
                        .unwrap_or(false)
                    {
                        guard.privacy_mode_until_ms = None;
                    }
                    let privacy_active = guard
                        .privacy_mode_until_ms
                        .map(|u| u > now_ms)
                        .unwrap_or(false);
                    let enabled = guard.settings.consent_accepted
                        && guard.settings.history_enabled
                        && !guard.paused_by_user
                        && !privacy_active;
                    if !enabled {
                        guard.last_sequence_number = sequence_number;
                        return;
                    }
                    if guard.last_self_sequence == Some(sequence_number) {
                        guard.last_sequence_number = sequence_number;
                        return;
                    }
                    guard.monitor_state.0 = MonitorState::Reading;
                    guard.last_sequence_number = sequence_number;
                    (
                        enabled,
                        guard.settings.clone(),
                        guard.last_self_marker.clone(),
                        guard.last_self_sequence,
                        guard.app.clone(),
                    )
                };

                if !can_capture {
                    return;
                }
                let Some(ref storage) = storage_opt else {
                    return;
                };

                let snapshot = match win32_io::read_clipboard_snapshot() {
                    Ok(snap) => snap,
                    Err(err) => {
                        log_event(
                            LogLevel::Warn,
                            "modules::clipboard",
                            &format!("Failed to capture clipboard snapshot: {err}"),
                        );
                        if let Ok(mut guard) = inner_arc.lock() {
                            guard.monitor_state.0 = MonitorState::Monitoring;
                            guard.last_error = Some("clipboardReadFailed".to_string());
                        }
                        return;
                    }
                };

                // Double check self-write via custom marker and sequence.
                if (self_marker.is_some() && snapshot.internal_marker == self_marker)
                    || self_seq == Some(snapshot.sequence_number)
                {
                    if let Ok(mut guard) = inner_arc.lock() {
                        guard.monitor_state.0 = MonitorState::Monitoring;
                    }
                    return;
                }

                // Honor Windows OS privacy marker formats.
                if settings.honor_windows_privacy_markers
                    && (snapshot.privacy_flags.exclude_from_monitor
                        || snapshot.privacy_flags.can_include_in_history == Some(false))
                {
                    if let Ok(mut guard) = inner_arc.lock() {
                        guard.monitor_state.0 = MonitorState::Excluded;
                        guard.last_excluded_reason = Some("windowsPrivacyMarker".to_string());
                    }
                    if let Some(ref app) = app_opt {
                        Self::emit_changed_internal(app, inner_arc, storage_opt, "excluded", None);
                    }
                    return;
                }

                // Honor user App Exclusion list.
                if matches_excluded_app(
                    &settings.excluded_apps,
                    snapshot.source_app.process_name.as_deref(),
                    snapshot.source_app.exe_path.as_deref(),
                ) {
                    if let Ok(mut guard) = inner_arc.lock() {
                        guard.monitor_state.0 = MonitorState::Excluded;
                        guard.last_excluded_reason = Some("excludedApp".to_string());
                    }
                    if let Some(ref app) = app_opt {
                        Self::emit_changed_internal(app, inner_arc, storage_opt, "excluded", None);
                    }
                    return;
                }

                match Self::ingest_snapshot(storage, &settings, &snapshot) {
                    Ok(Some(item_id)) => {
                        if let Ok(mut guard) = inner_arc.lock() {
                            guard.monitor_state.0 = MonitorState::Monitoring;
                            guard.last_captured_at_ms = Some(snapshot.captured_at_ms);
                            guard.last_excluded_reason = None;
                            guard.last_error = None;
                        }
                        if let Some(ref app) = app_opt {
                            Self::emit_changed_internal(
                                app,
                                inner_arc,
                                storage_opt,
                                "captured",
                                Some(item_id),
                            );
                            crate::core::tray::refresh_tray_menu(app);
                        }
                    }
                    Ok(None) => {
                        if let Ok(mut guard) = inner_arc.lock() {
                            guard.monitor_state.0 = MonitorState::Monitoring;
                        }
                    }
                    Err(err) => {
                        log_event(
                            LogLevel::Warn,
                            "modules::clipboard",
                            &format!("Failed to ingest clipboard snapshot: {err}"),
                        );
                        if let Ok(mut guard) = inner_arc.lock() {
                            guard.monitor_state.0 = MonitorState::Monitoring;
                            guard.last_error = Some("clipboardIngestFailed".to_string());
                        }
                    }
                }
            }
        }
    }

    fn ingest_snapshot(
        storage: &ClipboardStorage,
        settings: &ClipboardSettingsDto,
        snap: &RawClipboardSnapshot,
    ) -> AppResult<Option<String>> {
        let mut plain_text = snap.plain_text.clone();
        if plain_text.is_none() {
            plain_text = snap.rtf_plain_text.clone();
        }

        let has_files = !snap.file_paths.is_empty();
        let has_image = snap.image.is_some();
        let has_html = snap.html_raw.is_some();
        let has_rtf = snap.rtf_raw.is_some();
        let has_plain = plain_text
            .as_deref()
            .map(|t| !t.is_empty())
            .unwrap_or(false);

        if !has_files && !has_image && !has_html && !has_rtf && !has_plain {
            return Ok(None);
        }

        // Enforce max sizes
        if let Some(ref txt) = plain_text {
            if txt.len() > settings.max_text_bytes {
                return Ok(None);
            }
        }
        if let Some(ref img) = snap.image {
            if img.png_bytes.len() > settings.max_image_mb * 1024 * 1024 {
                return Ok(None);
            }
        }

        // Sensitive detection before storage or FTS indexing
        let sens_check = if settings.sensitive_detection_enabled {
            plain_text
                .as_deref()
                .map(detect_sensitive_content)
                .unwrap_or_else(
                    || crate::modules::clipboard::privacy::SensitiveDetectionResult {
                        is_sensitive: false,
                        kind: None,
                        masked_preview: None,
                    },
                )
        } else {
            crate::modules::clipboard::privacy::SensitiveDetectionResult {
                is_sensitive: false,
                kind: None,
                masked_preview: None,
            }
        };

        if sens_check.is_sensitive && settings.sensitive_policy == SensitivePolicy::Skip {
            return Ok(None);
        }

        let content_hash = compute_snapshot_hash(snap, plain_text.as_deref());
        match settings.dedupe_policy {
            DedupePolicy::Consecutive => {
                if let Some((latest_id, latest_hash)) = storage.latest_active_hash() {
                    if latest_hash == content_hash {
                        storage.bump_item_recency(&latest_id, snap.captured_at_ms)?;
                        return Ok(Some(latest_id));
                    }
                }
            }
            DedupePolicy::All => {
                if let Some(existing_id) = storage.find_active_by_hash(&content_hash) {
                    storage.bump_item_recency(&existing_id, snap.captured_at_ms)?;
                    return Ok(Some(existing_id));
                }
            }
            DedupePolicy::None => {}
        }

        let (content_kind, mut preview_text, search_hint, extra_metadata) = if has_files {
            let names: Vec<String> = snap
                .file_paths
                .iter()
                .take(4)
                .map(|p| {
                    Path::new(p)
                        .file_name()
                        .and_then(|n| n.to_str())
                        .unwrap_or(p)
                        .to_string()
                })
                .collect();
            (
                ContentKind::Files,
                names.join("\n"),
                Some(format!("{} files", snap.file_paths.len())),
                serde_json::json!({ "fileCount": snap.file_paths.len() }),
            )
        } else if let Some(ref img) = snap.image {
            if !has_plain {
                (
                    ContentKind::Image,
                    format!(
                        "Image {} × {} ({})",
                        img.width, img.height, img.source_format
                    ),
                    Some(format!("{}x{}", img.width, img.height)),
                    serde_json::json!({
                        "width": img.width,
                        "height": img.height,
                        "sourceFormat": img.source_format,
                        "hasAlpha": img.has_alpha,
                    }),
                )
            } else {
                let txt = plain_text.as_deref().unwrap_or("");
                let c = classify_text_content(txt);
                (
                    ContentKind::Image,
                    c.preview_text,
                    c.search_hint,
                    c.extra_metadata,
                )
            }
        } else if let Some(ref txt) = plain_text {
            let c = classify_text_content(txt);
            let kind = if (has_html || has_rtf) && c.kind == ContentKind::Text {
                ContentKind::RichText
            } else {
                c.kind
            };
            (kind, c.preview_text, c.search_hint, c.extra_metadata)
        } else {
            (
                ContentKind::RichText,
                build_preview_text(snap.html_fragment.as_deref().unwrap_or(""), 200),
                None,
                serde_json::json!({}),
            )
        };

        if sens_check.is_sensitive {
            if let Some(ref masked) = sens_check.masked_preview {
                preview_text = masked.clone();
            }
        }

        let is_session_only =
            sens_check.is_sensitive && settings.sensitive_policy == SensitivePolicy::SessionOnly;
        let is_encrypted =
            sens_check.is_sensitive && settings.sensitive_policy == SensitivePolicy::Encrypt;
        let expires_at_ms = if sens_check.is_sensitive
            && settings.sensitive_policy == SensitivePolicy::AutoExpire
        {
            Some(snap.captured_at_ms + i64::from(settings.sensitive_expire_seconds) * 1000)
        } else {
            None
        };

        let text_ref = plain_text.as_deref().unwrap_or("");
        let byte_len = snap
            .image
            .as_ref()
            .map(|i| i.png_bytes.len())
            .unwrap_or_else(|| text_ref.len());

        let formats: Vec<ClipboardFormatMetaDto> = snap
            .formats
            .iter()
            .map(|f| ClipboardFormatMetaDto {
                format_name: f.format_name.clone(),
                byte_len: f.byte_len,
            })
            .collect();

        let id = generate_uuid_v4();
        let inserted = storage.insert_captured_item(NewCapturedItem {
            id: id.clone(),
            now_ms: snap.captured_at_ms,
            content_kind,
            preview_text,
            search_hint,
            byte_len,
            char_count: text_ref.chars().count(),
            line_count: text_ref
                .lines()
                .count()
                .max(usize::from(!text_ref.is_empty())),
            has_plain_text: has_plain,
            has_html,
            has_rtf,
            has_image,
            has_files,
            image_width: snap.image.as_ref().map(|i| i.width),
            image_height: snap.image.as_ref().map(|i| i.height),
            image_png_bytes: snap.image.as_ref().map(|i| i.png_bytes.clone()),
            file_paths: snap.file_paths.clone(),
            formats,
            source_app_name: if settings.record_source_app {
                snap.source_app.process_name.clone()
            } else {
                None
            },
            source_app_exe: if settings.record_source_app {
                snap.source_app.exe_path.clone()
            } else {
                None
            },
            is_sensitive: sens_check.is_sensitive,
            sensitive_kind: sens_check.kind,
            is_encrypted,
            is_session_only,
            expires_at_ms,
            content_hash,
            plain_text,
            html_fragment: snap.html_fragment.clone(),
            html_raw: snap.html_raw.clone(),
            html_source_url: snap.html_source_url.clone(),
            rtf_raw: snap.rtf_raw.clone(),
            rtf_plain_text: snap.rtf_plain_text.clone(),
            extra_metadata,
        })?;

        Ok(Some(inserted.id))
    }

    fn build_status_snapshot(
        inner: &ClipboardRuntimeInner,
        counts: &crate::modules::clipboard::storage::ClipboardStatusCounts,
    ) -> ClipboardStatusDto {
        ClipboardStatusDto {
            monitor_state: inner.monitor_state.0,
            consent_accepted: inner.settings.consent_accepted,
            history_enabled: inner.settings.history_enabled,
            privacy_mode_until_ms: inner.privacy_mode_until_ms,
            total_items: counts.total_items,
            active_items: counts.active_items,
            favorite_items: counts.favorite_items,
            pinned_items: counts.pinned_items,
            trash_items: counts.trash_items,
            snippet_count: counts.snippet_count,
            last_sequence_number: inner.last_sequence_number,
            last_captured_at_ms: inner.last_captured_at_ms,
            last_excluded_reason: inner.last_excluded_reason.clone(),
            last_error: inner.last_error.clone(),
            queue_count: inner.paste_queue.len(),
            has_previous_clipboard: inner.previous_clipboard.is_some(),
            target_process_name: inner
                .target_window
                .as_ref()
                .and_then(|t| t.process_name.clone()),
        }
    }

    fn emit_changed_internal(
        app: &AppHandle,
        inner_arc: &Arc<Mutex<ClipboardRuntimeInner>>,
        storage_opt: &Option<Arc<ClipboardStorage>>,
        reason: &str,
        item_id: Option<String>,
    ) {
        // Compute lightweight SQL counts outside the runtime mutex lock.
        let counts = storage_opt
            .as_ref()
            .and_then(|s| s.stats_counts().ok())
            .unwrap_or_default();
        let Ok(guard) = inner_arc.lock() else {
            return;
        };
        let status = Self::build_status_snapshot(&guard, &counts);
        drop(guard);
        let payload = ClipboardChangedEventDto {
            reason: reason.to_string(),
            item_id,
            status: status.clone(),
        };
        let _ = app.emit(EVENT_CLIPBOARD_CHANGED, &payload);
        let _ = app.emit(EVENT_CLIPBOARD_STATUS, &status);
    }

    fn emit_changed(&self, reason: &str, item_id: Option<String>) {
        let st_opt = self.storage.lock().ok().and_then(|g| g.clone());
        let app_opt = self.inner.lock().ok().and_then(|g| g.app.clone());
        if let Some(app) = app_opt {
            Self::emit_changed_internal(&app, &self.inner, &st_opt, reason, item_id);
            crate::core::tray::refresh_tray_menu(&app);
        }
    }

    pub fn tray_summary(&self) -> (MonitorState, bool, usize, bool) {
        let st_opt = self.storage.lock().ok().and_then(|g| g.clone());
        let count = st_opt
            .and_then(|s| s.stats_counts().ok())
            .map(|s| s.active_items)
            .unwrap_or(0);
        let Ok(guard) = self.inner.lock() else {
            return (MonitorState::Disabled, false, 0, false);
        };
        let privacy_on = guard
            .privacy_mode_until_ms
            .map(|u| u > current_now_ms())
            .unwrap_or(false);
        (
            guard.monitor_state.0,
            guard.settings.history_enabled && guard.settings.consent_accepted,
            count,
            privacy_on,
        )
    }

    pub fn get_status(&self) -> AppResult<ClipboardStatusDto> {
        let st_opt = self.storage.lock().ok().and_then(|g| g.clone());
        let counts = st_opt
            .as_ref()
            .and_then(|s| s.stats_counts().ok())
            .unwrap_or_default();
        let guard = self
            .inner
            .lock()
            .map_err(|_| AppError::new(ErrorCode::InternalError))?;
        Ok(Self::build_status_snapshot(&guard, &counts))
    }

    pub fn get_settings(&self) -> AppResult<ClipboardSettingsDto> {
        let guard = self
            .inner
            .lock()
            .map_err(|_| AppError::new(ErrorCode::InternalError))?;
        Ok(guard.settings.clone())
    }

    pub fn update_settings(
        &self,
        app: &AppHandle,
        next: ClipboardSettingsDto,
    ) -> AppResult<ClipboardSettingsDto> {
        let mut sanitized = next;
        sanitized.max_items = sanitized.max_items.clamp(50, 50_000);
        sanitized.max_total_mb = sanitized.max_total_mb.clamp(32, 8192);
        sanitized.retention_days = sanitized.retention_days.clamp(1, 3650);
        sanitized.sensitive_expire_seconds = sanitized.sensitive_expire_seconds.clamp(15, 86_400);
        sanitized.trash_retention_days = sanitized.trash_retention_days.clamp(1, 365);

        if let Some(settings_mgr) = app.try_state::<SettingsManagerState>() {
            let val = serde_json::to_value(&sanitized)
                .map_err(|_| AppError::new(ErrorCode::InternalError))?;
            settings_mgr.update_module_config(CLIPBOARD_MODULE_ID, val, None)?;
        }

        if let Ok(mut guard) = self.inner.lock() {
            guard.settings = sanitized.clone();
            let now_ms = current_now_ms();
            let privacy_active = guard
                .privacy_mode_until_ms
                .map(|u| u > now_ms)
                .unwrap_or(false);
            guard.monitor_state.0 = if !sanitized.consent_accepted || !sanitized.history_enabled {
                MonitorState::Disabled
            } else if guard.paused_by_user || privacy_active {
                MonitorState::Paused
            } else {
                MonitorState::Monitoring
            };
        }
        self.emit_changed("settingsUpdated", None);
        Ok(sanitized)
    }

    pub fn set_monitoring_paused(
        &self,
        paused: bool,
        privacy_minutes: Option<u32>,
    ) -> AppResult<ClipboardStatusDto> {
        let now_ms = current_now_ms();
        {
            let mut guard = self
                .inner
                .lock()
                .map_err(|_| AppError::new(ErrorCode::InternalError))?;
            guard.paused_by_user = paused;
            guard.privacy_mode_until_ms = if paused {
                privacy_minutes.map(|mins| now_ms + i64::from(mins.clamp(1, 1440)) * 60_000)
            } else {
                None
            };
            guard.monitor_state.0 =
                if !guard.settings.consent_accepted || !guard.settings.history_enabled {
                    MonitorState::Disabled
                } else if paused {
                    MonitorState::Paused
                } else {
                    MonitorState::Monitoring
                };
        }
        self.emit_changed(if paused { "paused" } else { "resumed" }, None);
        self.get_status()
    }

    pub fn toggle_privacy_mode_from_tray(&self, minutes: u32) -> AppResult<ClipboardStatusDto> {
        let is_currently_paused = self
            .inner
            .lock()
            .map(|g| g.paused_by_user || g.privacy_mode_until_ms.is_some())
            .unwrap_or(false);
        self.set_monitoring_paused(!is_currently_paused, Some(minutes))
    }

    pub fn capture_quick_paste_target(&self) {
        let target = win32_io::capture_foreground_target();
        let prev = win32_io::read_clipboard_snapshot().ok();
        if let Ok(mut guard) = self.inner.lock() {
            if target.is_some() {
                guard.target_window = target;
            }
            guard.previous_clipboard = prev;
        }
    }

    pub fn list_items(
        &self,
        app: &AppHandle,
        query: ClipboardListQuery,
    ) -> AppResult<ClipboardListResponse> {
        let st = self.storage()?;
        let mut res = st.list_items(&query)?;
        if let Some(icon_cache) = app.try_state::<ProcessIconCacheState>() {
            // Best-effort resolve cached exe icons by app exe/name when available
            let _ = icon_cache;
        }
        for item in &mut res.items {
            item.source_app_icon_data_url = None;
        }
        Ok(res)
    }

    pub fn get_item_detail(
        &self,
        id: &str,
        reveal_sensitive: bool,
    ) -> AppResult<ClipboardItemDetailDto> {
        let st = self.storage()?;
        st.get_item_detail(id, reveal_sensitive)?
            .ok_or_else(|| AppError::new(ErrorCode::NotFound))
    }

    pub fn create_manual_item(&self, text: &str) -> AppResult<ClipboardItemSummaryDto> {
        let trimmed = text;
        if trimmed.trim().is_empty() {
            return Err(AppError::new(ErrorCode::InvalidArgument));
        }
        let st = self.storage()?;
        let settings = self.get_settings()?;
        let now_ms = current_now_ms();
        let snap = RawClipboardSnapshot {
            sequence_number: 0,
            captured_at_ms: now_ms,
            internal_marker: None,
            privacy_flags: Default::default(),
            formats: vec![],
            plain_text: Some(trimmed.to_string()),
            html_fragment: None,
            html_raw: None,
            html_source_url: None,
            rtf_raw: None,
            rtf_plain_text: None,
            image: None,
            file_paths: vec![],
            source_app: Default::default(),
        };
        let Some(id) = Self::ingest_snapshot(&st, &settings, &snap)? else {
            return Err(AppError::new(ErrorCode::InvalidArgument));
        };
        self.emit_changed("created", Some(id.clone()));
        st.get_item_summary(&id)?
            .ok_or_else(|| AppError::new(ErrorCode::InternalError))
    }

    pub fn paste_item(
        &self,
        app: &AppHandle,
        id: &str,
        action_mode: PasteActionMode,
        restore_previous_override: Option<bool>,
    ) -> AppResult<PasteDeliveryOutcome> {
        let st = self.storage()?;
        let detail = st
            .get_item_detail(id, true)?
            .ok_or_else(|| AppError::new(ErrorCode::NotFound))?;

        let img_bytes =
            if detail.summary.has_image && action_mode != PasteActionMode::PastePlainText {
                st.load_item_raw_image_bytes(id)?
            } else {
                None
            };

        let file_paths: Vec<String> = detail.files.iter().map(|f| f.path.clone()).collect();
        let plain_fallback = detail
            .plain_text
            .clone()
            .or_else(|| detail.rtf_plain_text.clone())
            .or_else(|| {
                if !file_paths.is_empty() {
                    Some(file_paths.join("\n"))
                } else {
                    None
                }
            });

        let payload = if action_mode == PasteActionMode::PastePlainText {
            ClipboardWritePayload {
                plain_text: plain_fallback,
                html_raw: None,
                rtf_raw: None,
                png_bytes: None,
                file_paths: Vec::new(),
                internal_marker: format!("dt:{}", generate_uuid_v4()),
                mark_sensitive_privacy: detail.summary.is_sensitive,
            }
        } else {
            ClipboardWritePayload {
                plain_text: plain_fallback,
                html_raw: detail.html_raw.clone(),
                rtf_raw: detail.rtf_raw.clone(),
                png_bytes: img_bytes,
                file_paths,
                internal_marker: format!("dt:{}", generate_uuid_v4()),
                mark_sensitive_privacy: detail.summary.is_sensitive,
            }
        };

        self.write_with_self_marker(&payload)?;
        st.record_item_paste(id, current_now_ms())?;

        self.deliver_written_clipboard(app, action_mode, restore_previous_override)
    }

    pub fn paste_raw_text(
        &self,
        app: &AppHandle,
        text: &str,
        action_mode: PasteActionMode,
    ) -> AppResult<PasteDeliveryOutcome> {
        let payload = ClipboardWritePayload {
            plain_text: Some(text.to_string()),
            html_raw: None,
            rtf_raw: None,
            png_bytes: None,
            file_paths: Vec::new(),
            internal_marker: format!("dt:{}", generate_uuid_v4()),
            mark_sensitive_privacy: false,
        };
        self.write_with_self_marker(&payload)?;
        self.deliver_written_clipboard(app, action_mode, None)
    }

    pub fn merge_and_paste(
        &self,
        app: &AppHandle,
        ids: &[String],
        separator: &str,
        action_mode: PasteActionMode,
    ) -> AppResult<PasteDeliveryOutcome> {
        let st = self.storage()?;
        let mut parts = Vec::new();
        for id in ids {
            if let Some(d) = st.get_item_detail(id, true)? {
                let text = d
                    .plain_text
                    .or(d.rtf_plain_text)
                    .unwrap_or_else(|| d.summary.preview_text.clone());
                if !text.is_empty() {
                    parts.push(text);
                }
            }
        }
        if parts.is_empty() {
            return Err(AppError::new(ErrorCode::InvalidArgument));
        }
        let merged = parts.join(separator);
        self.paste_raw_text(app, &merged, action_mode)
    }

    fn write_with_self_marker(&self, payload: &ClipboardWritePayload) -> AppResult<u32> {
        if let Ok(mut guard) = self.inner.lock() {
            guard.last_self_marker = Some(payload.internal_marker.clone());
        }
        let seq = win32_io::write_clipboard_payload(payload)?;
        if let Ok(mut guard) = self.inner.lock() {
            guard.last_self_sequence = Some(seq);
            guard.last_sequence_number = seq;
        }
        Ok(seq)
    }

    pub(crate) fn copy_private_text(&self, value: String) -> AppResult<()> {
        self.write_with_self_marker(&ClipboardWritePayload {
            plain_text: Some(value),
            html_raw: None,
            rtf_raw: None,
            png_bytes: None,
            file_paths: vec![],
            internal_marker: format!("dt:private:{}", generate_uuid_v4()),
            mark_sensitive_privacy: true,
        })?;
        Ok(())
    }

    fn deliver_written_clipboard(
        &self,
        app: &AppHandle,
        action_mode: PasteActionMode,
        restore_previous_override: Option<bool>,
    ) -> AppResult<PasteDeliveryOutcome> {
        if action_mode == PasteActionMode::CopyOnly {
            self.emit_changed("copied", None);
            return Ok(PasteDeliveryOutcome {
                outcome: PasteOutcomeKind::CopiedFallbackManualPaste,
                clipboard_written: true,
                target_restored: false,
                paste_keys_sent: false,
                restored_previous_clipboard: false,
                target_process_name: None,
                fallback_reason: None,
            });
        }

        let (target, prev_opt, should_restore, auto_hide) = {
            let guard = self
                .inner
                .lock()
                .map_err(|_| AppError::new(ErrorCode::InternalError))?;
            (
                guard.target_window.clone(),
                guard.previous_clipboard.clone(),
                restore_previous_override.unwrap_or(guard.settings.restore_clipboard_after_paste),
                guard.settings.auto_hide_quick_paste,
            )
        };

        if auto_hide {
            if let Some(clip_win) = app.get_webview_window("clipboard") {
                let _ = clip_win.hide();
                std::thread::sleep(Duration::from_millis(25));
            }
        }

        let mut outcome = win32_io::restore_and_send_ctrl_v(target.as_ref());

        if should_restore && outcome.outcome == PasteOutcomeKind::PastedToTarget {
            if let Some(prev) = prev_opt {
                std::thread::sleep(Duration::from_millis(180));
                let restore_payload = ClipboardWritePayload {
                    plain_text: prev.plain_text,
                    html_raw: prev.html_raw,
                    rtf_raw: prev.rtf_raw,
                    png_bytes: prev.image.map(|i| i.png_bytes),
                    file_paths: prev.file_paths,
                    internal_marker: format!("dt:restore:{}", generate_uuid_v4()),
                    mark_sensitive_privacy: false,
                };
                if self.write_with_self_marker(&restore_payload).is_ok() {
                    outcome.restored_previous_clipboard = true;
                }
            }
        }

        self.emit_changed("pasted", None);
        Ok(outcome)
    }

    pub fn update_flags(
        &self,
        ids: Vec<String>,
        is_favorite: Option<bool>,
        is_pinned: Option<bool>,
        update_collection: bool,
        collection_id: Option<String>,
    ) -> AppResult<()> {
        let st = self.storage()?;
        st.update_item_flags(
            &ids,
            is_favorite,
            is_pinned,
            update_collection,
            collection_id.as_deref(),
        )?;
        self.emit_changed("updated", ids.first().cloned());
        Ok(())
    }

    pub fn update_tags_and_notes(
        &self,
        id: String,
        tags: Option<Vec<String>>,
        notes: Option<String>,
    ) -> AppResult<ClipboardItemDetailDto> {
        let st = self.storage()?;
        st.update_item_tags_and_notes(&id, tags, notes)?;
        self.emit_changed("updated", Some(id.clone()));
        self.get_item_detail(&id, false)
    }

    pub fn edit_item_text(
        &self,
        id: Option<String>,
        new_text: String,
        save_as_new: bool,
    ) -> AppResult<ClipboardItemSummaryDto> {
        if new_text.len() > 4 * 1024 * 1024 {
            return Err(AppError::new(ErrorCode::InvalidArgument));
        }
        let st = self.storage()?;
        let now_ms = current_now_ms();
        let classified = classify_text_content(&new_text);

        if save_as_new || id.is_none() {
            return self.create_manual_item(&new_text);
        }

        let target_id = id.ok_or_else(|| AppError::new(ErrorCode::InvalidArgument))?;
        st.update_item_text_content(
            &target_id,
            &new_text,
            classified.kind,
            &classified.preview_text,
            now_ms,
        )?;
        self.emit_changed("edited", Some(target_id.clone()));
        st.get_item_summary(&target_id)?
            .ok_or_else(|| AppError::new(ErrorCode::NotFound))
    }

    pub fn soft_delete_items(&self, ids: Vec<String>) -> AppResult<()> {
        let st = self.storage()?;
        st.soft_delete_items(&ids, current_now_ms())?;
        self.emit_changed("deleted", ids.first().cloned());
        Ok(())
    }

    pub fn restore_items(&self, ids: Vec<String>) -> AppResult<()> {
        let st = self.storage()?;
        st.restore_items(&ids, current_now_ms())?;
        self.emit_changed("restored", ids.first().cloned());
        Ok(())
    }

    pub fn permanent_delete_items(&self, ids: Vec<String>) -> AppResult<()> {
        let st = self.storage()?;
        st.permanent_delete_items(&ids)?;
        self.emit_changed("purged", ids.first().cloned());
        Ok(())
    }

    pub fn empty_trash(&self) -> AppResult<usize> {
        let st = self.storage()?;
        let count = st.empty_trash()?;
        self.emit_changed("trashEmptied", None);
        Ok(count)
    }

    pub fn clear_all_history(&self, keep_favorites_and_collections: bool) -> AppResult<usize> {
        let st = self.storage()?;
        let count = st.clear_all_history(keep_favorites_and_collections)?;
        self.emit_changed("cleared", None);
        Ok(count)
    }

    pub fn list_collections(&self) -> AppResult<Vec<CollectionDto>> {
        self.storage()?.list_collections()
    }

    pub fn save_collection(&self, req: SaveCollectionRequest) -> AppResult<CollectionDto> {
        let col = self.storage()?.save_collection(req, current_now_ms())?;
        self.emit_changed("collectionsUpdated", None);
        Ok(col)
    }

    pub fn delete_collection(&self, id: String, delete_items: bool) -> AppResult<()> {
        self.storage()?
            .delete_collection(&id, delete_items, current_now_ms())?;
        self.emit_changed("collectionsUpdated", None);
        Ok(())
    }

    pub fn list_tags(&self) -> AppResult<Vec<TagDto>> {
        self.storage()?.list_tags()
    }

    pub fn list_snippets(&self) -> AppResult<Vec<SnippetDto>> {
        self.storage()?.list_snippets()
    }

    pub fn save_snippet(&self, req: SaveSnippetRequest) -> AppResult<SnippetDto> {
        let snip = self.storage()?.save_snippet(req, current_now_ms())?;
        self.emit_changed("snippetsUpdated", None);
        Ok(snip)
    }

    pub fn delete_snippet(&self, id: String) -> AppResult<()> {
        self.storage()?.delete_snippet(&id)?;
        self.emit_changed("snippetsUpdated", None);
        Ok(())
    }

    pub fn render_and_paste_snippet(
        &self,
        app: &AppHandle,
        snippet_id: &str,
        vars: std::collections::HashMap<String, String>,
        action_mode: PasteActionMode,
    ) -> AppResult<PasteDeliveryOutcome> {
        let st = self.storage()?;
        let snip = st
            .get_snippet_and_bump(snippet_id, current_now_ms())?
            .ok_or_else(|| AppError::new(ErrorCode::NotFound))?;

        let rendered = render_snippet_template(&snip.content, &vars);
        self.paste_raw_text(app, &rendered, action_mode)
    }

    pub fn list_transforms(&self) -> Vec<TransformSpecDto> {
        list_transform_specs()
    }

    pub fn run_transform(
        &self,
        req: &TransformExecuteRequest,
    ) -> AppResult<TransformExecuteResponse> {
        execute_transform(req)
    }

    pub fn get_image_converted(
        &self,
        id: &str,
        format: &str,
        max_width: Option<u32>,
    ) -> AppResult<String> {
        let st = self.storage()?;
        let png_bytes = st
            .load_item_raw_image_bytes(id)?
            .ok_or_else(|| AppError::new(ErrorCode::NotFound))?;

        let resized_png = if let Some(target_w) = max_width {
            resize_png_to_width(&png_bytes, target_w.clamp(32, 4096)).unwrap_or(png_bytes)
        } else {
            png_bytes
        };

        match format {
            "base64" => Ok(BASE64.encode(&resized_png)),
            "dataUrl" | "png" => Ok(format!(
                "data:image/png;base64,{}",
                BASE64.encode(&resized_png)
            )),
            _ => Err(AppError::new(ErrorCode::InvalidArgument)),
        }
    }

    pub fn copy_resized_image(&self, id: &str, max_width: u32) -> AppResult<()> {
        let st = self.storage()?;
        let png_bytes = st
            .load_item_raw_image_bytes(id)?
            .ok_or_else(|| AppError::new(ErrorCode::NotFound))?;
        let target_w = max_width.clamp(32, 4096);
        let resized_png = resize_png_to_width(&png_bytes, target_w).unwrap_or(png_bytes);
        let payload = ClipboardWritePayload {
            plain_text: None,
            html_raw: None,
            rtf_raw: None,
            png_bytes: Some(resized_png),
            file_paths: Vec::new(),
            internal_marker: format!("dt:resize:{}", generate_uuid_v4()),
            mark_sensitive_privacy: false,
        };
        self.write_with_self_marker(&payload)?;
        st.record_item_paste(id, current_now_ms())?;
        self.emit_changed("copied", Some(id.to_string()));
        Ok(())
    }

    pub fn save_image_to_file(&self, id: &str, dest_path: &Path) -> AppResult<()> {
        let st = self.storage()?;
        let png_bytes = st
            .load_item_raw_image_bytes(id)?
            .ok_or_else(|| AppError::new(ErrorCode::NotFound))?;
        if let Some(parent) = dest_path.parent() {
            std::fs::create_dir_all(parent).map_err(|e| AppError::internal().with_source(e))?;
        }
        std::fs::write(dest_path, png_bytes)
            .map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))?;
        Ok(())
    }

    pub fn open_file_in_explorer(&self, path: &str) -> AppResult<()> {
        let info = inspect_file_entry(path);
        if !info.exists {
            return Err(AppError::new(ErrorCode::NotFound));
        }
        #[cfg(target_os = "windows")]
        {
            let mut cmd = std::process::Command::new("explorer.exe");
            if info.is_dir {
                cmd.arg(path);
            } else {
                cmd.arg(format!("/select,{path}"));
            }
            cmd.spawn()
                .map_err(|e| AppError::internal().with_source(e))?;
        }
        Ok(())
    }

    pub fn list_paste_queue(&self) -> AppResult<Vec<PasteQueueEntryDto>> {
        let guard = self
            .inner
            .lock()
            .map_err(|_| AppError::new(ErrorCode::InternalError))?;
        Ok(guard.paste_queue.clone())
    }

    pub fn set_paste_queue_from_items(
        &self,
        ids: Vec<String>,
    ) -> AppResult<Vec<PasteQueueEntryDto>> {
        let st = self.storage()?;
        let mut entries = Vec::new();
        for (pos, id) in ids.into_iter().enumerate() {
            if let Some(detail) = st.get_item_detail(&id, true)? {
                entries.push(PasteQueueEntryDto {
                    id: generate_uuid_v4(),
                    item_id: Some(id),
                    label: format!("#{} · {:?}", pos + 1, detail.summary.content_kind),
                    preview: detail.summary.preview_text,
                    text_content: detail.plain_text.or(detail.rtf_plain_text),
                    position: pos,
                });
            }
        }
        let mut guard = self
            .inner
            .lock()
            .map_err(|_| AppError::new(ErrorCode::InternalError))?;
        guard.paste_queue = entries.clone();
        drop(guard);
        self.emit_changed("queueUpdated", None);
        Ok(entries)
    }

    pub fn set_paste_queue_from_texts(
        &self,
        texts: Vec<String>,
    ) -> AppResult<Vec<PasteQueueEntryDto>> {
        let mut entries = Vec::new();
        for (pos, raw) in texts.into_iter().take(500).enumerate() {
            if raw.is_empty() {
                continue;
            }
            let preview = build_preview_text(&raw, 120);
            entries.push(PasteQueueEntryDto {
                id: generate_uuid_v4(),
                item_id: None,
                label: format!("#{}", pos + 1),
                preview,
                text_content: Some(raw),
                position: pos,
            });
        }
        let mut guard = self
            .inner
            .lock()
            .map_err(|_| AppError::new(ErrorCode::InternalError))?;
        guard.paste_queue = entries.clone();
        drop(guard);
        self.emit_changed("queueUpdated", None);
        Ok(entries)
    }

    pub fn advance_paste_queue(
        &self,
        app: &AppHandle,
        action_mode: PasteActionMode,
    ) -> AppResult<Option<PasteDeliveryOutcome>> {
        let next_entry = {
            let mut guard = self
                .inner
                .lock()
                .map_err(|_| AppError::new(ErrorCode::InternalError))?;
            if guard.paste_queue.is_empty() {
                None
            } else {
                Some(guard.paste_queue.remove(0))
            }
        };
        let Some(entry) = next_entry else {
            return Ok(None);
        };
        let outcome = if let Some(ref item_id) = entry.item_id {
            self.paste_item(app, item_id, action_mode, None)?
        } else if let Some(ref txt) = entry.text_content {
            self.paste_raw_text(app, txt, action_mode)?
        } else {
            return Ok(None);
        };
        self.emit_changed("queueAdvanced", entry.item_id);
        Ok(Some(outcome))
    }

    pub fn clear_paste_queue(&self) -> AppResult<()> {
        if let Ok(mut guard) = self.inner.lock() {
            guard.paste_queue.clear();
        }
        self.emit_changed("queueCleared", None);
        Ok(())
    }

    pub fn stats_summary(&self) -> AppResult<ClipboardStatsDto> {
        self.storage()?.stats_summary()
    }

    pub fn export_history(&self, req: &ExportClipboardRequest, dest: &Path) -> AppResult<usize> {
        self.storage()?.export_to_path(dest, req, current_now_ms())
    }

    pub fn preview_import(
        &self,
        path: &Path,
        passphrase: Option<&str>,
    ) -> AppResult<ImportPreviewResponse> {
        self.storage()?.preview_import(path, passphrase)
    }

    pub fn commit_import(&self, req: &ImportCommitRequest) -> AppResult<ImportCommitResponse> {
        let res = self.storage()?.commit_import(req, current_now_ms())?;
        self.emit_changed("imported", None);
        Ok(res)
    }

    pub fn data_dir_path(&self) -> AppResult<PathBuf> {
        Ok(self.storage()?.data_dir().to_path_buf())
    }
}

pub fn render_snippet_template(
    template: &str,
    user_vars: &std::collections::HashMap<String, String>,
) -> String {
    let now_secs = current_now_ms() / 1000;
    let (y, m, d, hh, mm, ss) = unix_secs_to_utc_ymd_hms(now_secs);
    let date_str = format!("{y:04}-{m:02}-{d:02}");
    let time_str = format!("{hh:02}:{mm:02}:{ss:02}");
    let datetime_str = format!("{date_str}T{time_str}Z");

    let mut cached_clipboard: Option<String> = None;
    let mut out = String::with_capacity(template.len());
    let mut rest = template;

    // Single-pass token replacement so user vars cannot rewrite substituted {{clipboard}} content.
    while let Some(start) = rest.find("{{") {
        out.push_str(&rest[..start]);
        let after = &rest[start + 2..];
        let Some(end) = after.find("}}") else {
            out.push_str(&rest[start..]);
            rest = "";
            break;
        };
        let raw_key = &after[..end];
        let key = raw_key.trim();
        match key {
            "date" => out.push_str(&date_str),
            "time" => out.push_str(&time_str),
            "datetime" => out.push_str(&datetime_str),
            "uuid" => out.push_str(&generate_uuid_v4()),
            "clipboard" => {
                let clip = cached_clipboard.get_or_insert_with(|| {
                    win32_io::read_clipboard_snapshot()
                        .ok()
                        .and_then(|s| s.plain_text)
                        .unwrap_or_default()
                });
                out.push_str(clip);
            }
            _ => {
                if let Some(val) = user_vars.get(key) {
                    out.push_str(val);
                } else {
                    out.push_str("{{");
                    out.push_str(raw_key);
                    out.push_str("}}");
                }
            }
        }
        rest = &after[end + 2..];
    }
    out.push_str(rest);
    out
}

fn compute_snapshot_hash(snap: &RawClipboardSnapshot, plain_text: Option<&str>) -> String {
    let mut hasher = Sha256::new();
    if let Some(txt) = plain_text {
        hasher.update(b"TXT:");
        hasher.update(txt.as_bytes());
    }
    if let Some(ref html) = snap.html_raw {
        hasher.update(b"HTML:");
        hasher.update(html.as_bytes());
    }
    if let Some(ref rtf) = snap.rtf_raw {
        hasher.update(b"RTF:");
        hasher.update(rtf.as_bytes());
    }
    if let Some(ref img) = snap.image {
        hasher.update(b"IMG:");
        hasher.update(&img.png_bytes);
    }
    if !snap.file_paths.is_empty() {
        hasher.update(b"FILES:");
        for p in &snap.file_paths {
            hasher.update(p.as_bytes());
            hasher.update(b"\0");
        }
    }
    hasher
        .finalize()
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect()
}

fn resize_png_to_width(png_bytes: &[u8], target_w: u32) -> Option<Vec<u8>> {
    let decoder = Decoder::new(Cursor::new(png_bytes));
    let mut reader = decoder.read_info().ok()?;
    let buf_size = reader.output_buffer_size()?;
    let mut raw = vec![0u8; buf_size];
    let info = reader.next_frame(&mut raw).ok()?;
    let src_w = info.width;
    let src_h = info.height;
    if src_w == 0 || src_h == 0 {
        return None;
    }
    let dst_w = target_w.max(1);
    let dst_h = ((u64::from(src_h) * u64::from(dst_w)) / u64::from(src_w)).max(1) as u32;
    let mut rgba = vec![0u8; (dst_w as usize) * (dst_h as usize) * 4];
    for dy in 0..dst_h as usize {
        let sy = (dy * src_h as usize) / (dst_h as usize);
        for dx in 0..dst_w as usize {
            let sx = (dx * src_w as usize) / (dst_w as usize);
            let s_idx = sy * (src_w as usize) + sx;
            let d_idx = (dy * (dst_w as usize) + dx) * 4;
            match info.color_type {
                ColorType::Rgba => {
                    rgba[d_idx..d_idx + 4].copy_from_slice(&raw[s_idx * 4..s_idx * 4 + 4]);
                }
                ColorType::Rgb => {
                    rgba[d_idx..d_idx + 3].copy_from_slice(&raw[s_idx * 3..s_idx * 3 + 3]);
                    rgba[d_idx + 3] = 255;
                }
                ColorType::GrayscaleAlpha => {
                    let g = raw[s_idx * 2];
                    let a = raw[s_idx * 2 + 1];
                    rgba[d_idx..d_idx + 4].copy_from_slice(&[g, g, g, a]);
                }
                ColorType::Grayscale => {
                    let g = raw[s_idx];
                    rgba[d_idx..d_idx + 4].copy_from_slice(&[g, g, g, 255]);
                }
                ColorType::Indexed => return None,
            }
        }
    }
    let mut out = Vec::new();
    let mut encoder = Encoder::new(&mut out, dst_w, dst_h);
    encoder.set_color(ColorType::Rgba);
    encoder.set_depth(BitDepth::Eight);
    let mut writer = encoder.write_header().ok()?;
    writer.write_image_data(&rgba).ok()?;
    drop(writer);
    Some(out)
}

use std::io::Cursor;

pub fn current_now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::HashMap;

    #[test]
    fn renders_snippet_safe_builtin_variables() {
        let mut vars = HashMap::new();
        vars.insert("env".to_string(), "staging".to_string());
        let out = render_snippet_template("deploy {{env}} on {{date}} id={{uuid}}", &vars);
        assert!(out.starts_with("deploy staging on "));
        assert!(!out.contains("{{date}}"));
        assert!(!out.contains("{{uuid}}"));
    }

    #[test]
    fn snippet_template_does_not_re_expand_injected_values() {
        let mut vars = HashMap::new();
        vars.insert("a".to_string(), "{{b}}".to_string());
        vars.insert("b".to_string(), "should-not-appear".to_string());
        let out = render_snippet_template("{{a}} / {{b}} / {{unknown}}", &vars);
        assert_eq!(out, "{{b}} / should-not-appear / {{unknown}}");
    }

    #[test]
    fn differentiates_plain_vs_rich_snapshot_hashes() {
        let plain = RawClipboardSnapshot {
            sequence_number: 1,
            captured_at_ms: 1,
            internal_marker: None,
            privacy_flags: Default::default(),
            formats: vec![],
            plain_text: Some("hello".to_string()),
            html_fragment: None,
            html_raw: None,
            html_source_url: None,
            rtf_raw: None,
            rtf_plain_text: None,
            image: None,
            file_paths: vec![],
            source_app: Default::default(),
        };
        let mut rich = plain.clone();
        rich.html_raw = Some("<b>hello</b>".to_string());
        assert_ne!(
            compute_snapshot_hash(&plain, plain.plain_text.as_deref()),
            compute_snapshot_hash(&rich, rich.plain_text.as_deref())
        );
    }
}
