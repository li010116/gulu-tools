use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum MonitorState {
    Disabled,
    Monitoring,
    Paused,
    Reading,
    Excluded,
    Error,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum ContentKind {
    Text,
    LongText,
    Url,
    Email,
    Phone,
    FilePath,
    Ipv4,
    Ipv6,
    Json,
    Xml,
    Yaml,
    Toml,
    Sql,
    Html,
    Css,
    Javascript,
    Typescript,
    Python,
    Java,
    Shell,
    Markdown,
    Color,
    Uuid,
    Base64,
    Timestamp,
    Number,
    Image,
    Files,
    RichText,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum SensitiveKind {
    Password,
    ApiKey,
    JwtOrBearer,
    PrivateKey,
    BankCard,
    IdCard,
    OtpCode,
    ConnectionString,
    UrlCredential,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum SensitivePolicy {
    Skip,
    SessionOnly,
    Encrypt,
    AutoExpire,
    MaskPreview,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum DedupePolicy {
    None,
    Consecutive,
    All,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum QuickPastePositionMode {
    CursorMonitorCenter,
    NearCursor,
    MainWindowMonitor,
    PrimaryCenter,
    SavedPosition,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum PasteActionMode {
    PasteToTarget,
    CopyOnly,
    PastePlainText,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ClipboardSettingsDto {
    pub consent_accepted: bool,
    pub history_enabled: bool,
    pub monitor_in_tray: bool,
    pub max_items: usize,
    pub max_total_mb: usize,
    pub retention_days: u32,
    pub auto_cleanup_enabled: bool,
    pub dedupe_policy: DedupePolicy,
    pub sensitive_detection_enabled: bool,
    pub sensitive_policy: SensitivePolicy,
    pub sensitive_expire_seconds: u32,
    pub honor_windows_privacy_markers: bool,
    pub record_source_app: bool,
    pub excluded_apps: Vec<String>,
    pub quick_paste_position: QuickPastePositionMode,
    pub quick_paste_default_action: PasteActionMode,
    pub restore_clipboard_after_paste: bool,
    pub auto_hide_quick_paste: bool,
    pub trash_retention_days: u32,
    pub max_text_bytes: usize,
    pub max_image_mb: usize,
}

impl Default for ClipboardSettingsDto {
    fn default() -> Self {
        Self {
            consent_accepted: false,
            history_enabled: false,
            monitor_in_tray: true,
            max_items: 2000,
            max_total_mb: 512,
            retention_days: 30,
            auto_cleanup_enabled: true,
            dedupe_policy: DedupePolicy::Consecutive,
            sensitive_detection_enabled: true,
            sensitive_policy: SensitivePolicy::MaskPreview,
            sensitive_expire_seconds: 120,
            honor_windows_privacy_markers: true,
            record_source_app: true,
            excluded_apps: vec![
                "1Password.exe".to_string(),
                "Bitwarden.exe".to_string(),
                "KeePass.exe".to_string(),
                "KeePassXC.exe".to_string(),
            ],
            quick_paste_position: QuickPastePositionMode::CursorMonitorCenter,
            quick_paste_default_action: PasteActionMode::PasteToTarget,
            restore_clipboard_after_paste: false,
            auto_hide_quick_paste: true,
            trash_retention_days: 7,
            max_text_bytes: 2 * 1024 * 1024,
            max_image_mb: 15,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ClipboardStatusDto {
    pub monitor_state: MonitorState,
    pub consent_accepted: bool,
    pub history_enabled: bool,
    pub privacy_mode_until_ms: Option<i64>,
    pub total_items: usize,
    pub active_items: usize,
    pub favorite_items: usize,
    pub pinned_items: usize,
    pub trash_items: usize,
    pub snippet_count: usize,
    pub last_sequence_number: u32,
    pub last_captured_at_ms: Option<i64>,
    pub last_excluded_reason: Option<String>,
    pub last_error: Option<String>,
    pub queue_count: usize,
    pub has_previous_clipboard: bool,
    pub target_process_name: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ClipboardFormatMetaDto {
    pub format_name: String,
    pub byte_len: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ClipboardItemSummaryDto {
    pub id: String,
    pub created_at_ms: i64,
    pub updated_at_ms: i64,
    pub last_used_at_ms: i64,
    pub copy_count: u32,
    pub paste_count: u32,
    pub content_kind: ContentKind,
    pub preview_text: String,
    pub search_hint: Option<String>,
    pub byte_len: usize,
    pub char_count: usize,
    pub line_count: usize,
    pub has_plain_text: bool,
    pub has_html: bool,
    pub has_rtf: bool,
    pub has_image: bool,
    pub has_files: bool,
    pub image_width: Option<u32>,
    pub image_height: Option<u32>,
    pub thumbnail_data_url: Option<String>,
    pub file_count: usize,
    pub file_names_preview: Vec<String>,
    pub source_app_name: Option<String>,
    pub source_app_icon_data_url: Option<String>,
    pub is_favorite: bool,
    pub is_pinned: bool,
    pub is_deleted: bool,
    pub deleted_at_ms: Option<i64>,
    pub is_sensitive: bool,
    pub sensitive_kind: Option<SensitiveKind>,
    pub is_encrypted: bool,
    pub is_session_only: bool,
    pub expires_at_ms: Option<i64>,
    pub collection_id: Option<String>,
    pub tags: Vec<String>,
    pub content_hash: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FileEntryStateDto {
    pub path: String,
    pub name: String,
    pub exists: bool,
    pub is_dir: bool,
    pub size_bytes: Option<u64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ClipboardItemDetailDto {
    pub summary: ClipboardItemSummaryDto,
    pub plain_text: Option<String>,
    pub html_fragment: Option<String>,
    pub html_raw: Option<String>,
    pub html_source_url: Option<String>,
    pub rtf_raw: Option<String>,
    pub rtf_plain_text: Option<String>,
    pub image_data_url: Option<String>,
    pub image_path: Option<String>,
    pub files: Vec<FileEntryStateDto>,
    pub formats: Vec<ClipboardFormatMetaDto>,
    pub notes: Option<String>,
    pub extra_metadata: serde_json::Value,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ClipboardListQuery {
    pub scope: Option<String>, // all | favorites | pinned | images | files | trash | collection
    pub collection_id: Option<String>,
    pub search: Option<String>,
    pub content_kind: Option<ContentKind>,
    pub source_app: Option<String>,
    pub tag: Option<String>,
    pub date_range: Option<String>, // today | week | month | all
    pub limit: Option<usize>,
    pub offset: Option<usize>,
    pub pinned_first: Option<bool>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ClipboardListResponse {
    pub items: Vec<ClipboardItemSummaryDto>,
    pub total_matched: usize,
    pub has_more: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CollectionDto {
    pub id: String,
    pub name: String,
    pub description: Option<String>,
    pub color: Option<String>,
    pub icon: Option<String>,
    pub item_count: usize,
    pub created_at_ms: i64,
    pub updated_at_ms: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveCollectionRequest {
    pub id: Option<String>,
    pub name: String,
    pub description: Option<String>,
    pub color: Option<String>,
    pub icon: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TagDto {
    pub name: String,
    pub item_count: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SnippetDto {
    pub id: String,
    pub title: String,
    pub description: Option<String>,
    pub group_name: String,
    pub language: String,
    pub content: String,
    pub tags: Vec<String>,
    pub variables: Vec<String>,
    pub use_count: u32,
    pub is_pinned: bool,
    pub created_at_ms: i64,
    pub updated_at_ms: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveSnippetRequest {
    pub id: Option<String>,
    pub title: String,
    pub description: Option<String>,
    pub group_name: String,
    pub language: String,
    pub content: String,
    pub tags: Vec<String>,
    pub is_pinned: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PasteQueueEntryDto {
    pub id: String,
    pub item_id: Option<String>,
    pub label: String,
    pub preview: String,
    pub text_content: Option<String>,
    pub position: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TransformSpecDto {
    pub id: String,
    pub category: String,
    pub title_key: String,
    pub description_key: String,
    pub supports_params: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TransformExecuteRequest {
    pub transform_id: String,
    pub input: String,
    pub param_a: Option<String>,
    pub param_b: Option<String>,
    pub use_regex: Option<bool>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TransformExecuteResponse {
    pub output: String,
    pub changed: bool,
    pub byte_len: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ClipboardDailyCountDto {
    pub day: String,
    pub copies: u32,
    pub pastes: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ClipboardKindCountDto {
    pub content_kind: ContentKind,
    pub count: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ClipboardAppCountDto {
    pub app_name: String,
    pub count: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ClipboardStatsDto {
    pub total_items: usize,
    pub active_items: usize,
    pub favorite_items: usize,
    pub pinned_items: usize,
    pub trash_items: usize,
    pub image_count: usize,
    pub snippet_count: usize,
    pub collection_count: usize,
    pub db_size_bytes: u64,
    pub image_storage_bytes: u64,
    pub total_copies_recorded: u64,
    pub total_pastes_recorded: u64,
    pub daily_activity: Vec<ClipboardDailyCountDto>,
    pub by_kind: Vec<ClipboardKindCountDto>,
    pub top_source_apps: Vec<ClipboardAppCountDto>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ClipboardChangedEventDto {
    pub reason: String,
    pub item_id: Option<String>,
    pub status: ClipboardStatusDto,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportClipboardRequest {
    pub format: String, // json | txt | csv | zip | encrypted
    pub item_ids: Option<Vec<String>>,
    pub include_sensitive: bool,
    pub sanitize_csv_formulas: bool,
    pub passphrase: Option<String>,
    pub target_path: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportPreviewResponse {
    pub format: String,
    pub encrypted: bool,
    pub item_count: usize,
    pub collection_count: usize,
    pub snippet_count: usize,
    pub valid: bool,
    pub warnings: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportCommitRequest {
    pub path: String,
    pub passphrase: Option<String>,
    pub conflict_strategy: String, // skip | overwrite | keep_both
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportCommitResponse {
    pub imported_items: usize,
    pub skipped_items: usize,
    pub imported_collections: usize,
    pub imported_snippets: usize,
}
