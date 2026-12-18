use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum ClipboardListenerSignal {
    ClipboardUpdated { sequence_number: u32 },
    PowerSuspend,
    PowerResume,
    SessionLocked,
    SessionUnlocked,
    ListenerError,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ClipboardPrivacyFlags {
    pub exclude_from_monitor: bool,
    pub can_include_in_history: Option<bool>,
    pub can_upload_to_cloud: Option<bool>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RawClipboardFormatMeta {
    pub format_id: u32,
    pub format_name: String,
    pub byte_len: usize,
}

#[derive(Debug, Clone)]
pub struct RawClipboardImage {
    pub png_bytes: Vec<u8>,
    pub width: u32,
    pub height: u32,
    pub source_format: String,
    pub has_alpha: bool,
}

#[derive(Debug, Clone, Default)]
pub struct SourceAppInfo {
    pub pid: Option<u32>,
    pub process_name: Option<String>,
    pub exe_path: Option<String>,
}

#[derive(Debug, Clone)]
pub struct RawClipboardSnapshot {
    pub sequence_number: u32,
    pub captured_at_ms: i64,
    pub internal_marker: Option<String>,
    pub privacy_flags: ClipboardPrivacyFlags,
    pub formats: Vec<RawClipboardFormatMeta>,
    pub plain_text: Option<String>,
    pub html_fragment: Option<String>,
    pub html_raw: Option<String>,
    pub html_source_url: Option<String>,
    pub rtf_raw: Option<String>,
    pub rtf_plain_text: Option<String>,
    pub image: Option<RawClipboardImage>,
    pub file_paths: Vec<String>,
    pub source_app: SourceAppInfo,
}

#[derive(Debug, Clone)]
pub struct ClipboardWritePayload {
    pub plain_text: Option<String>,
    pub html_raw: Option<String>,
    pub rtf_raw: Option<String>,
    pub png_bytes: Option<Vec<u8>>,
    pub file_paths: Vec<String>,
    pub internal_marker: String,
    pub mark_sensitive_privacy: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ForegroundTargetInfo {
    pub hwnd: isize,
    pub pid: Option<u32>,
    pub process_name: Option<String>,
    pub exe_path: Option<String>,
    pub captured_at_ms: i64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum PasteOutcomeKind {
    PastedToTarget,
    CopiedFallbackManualPaste,
    TargetUnavailableCopiedOnly,
    PermissionOrUipiBlockedCopiedOnly,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PasteDeliveryOutcome {
    pub outcome: PasteOutcomeKind,
    pub clipboard_written: bool,
    pub target_restored: bool,
    pub paste_keys_sent: bool,
    pub restored_previous_clipboard: bool,
    pub target_process_name: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub fallback_reason: Option<String>,
}
