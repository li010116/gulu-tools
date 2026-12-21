use std::collections::HashMap;
use std::fs;
use std::io::{Cursor, Read, Write};
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use aes_gcm::aead::{Aead, KeyInit};
use aes_gcm::{Aes256Gcm, Nonce};
use argon2::Argon2;
use base64::{engine::general_purpose::STANDARD as BASE64, Engine};
use png::{BitDepth, ColorType, Decoder, Encoder};
use rand::RngCore;
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

use crate::core::error::{AppError, AppResult, ErrorCode};
use crate::modules::clipboard::models::{
    ClipboardAppCountDto, ClipboardDailyCountDto, ClipboardFormatMetaDto, ClipboardItemDetailDto,
    ClipboardItemSummaryDto, ClipboardKindCountDto, ClipboardListQuery, ClipboardListResponse,
    ClipboardStatsDto, CollectionDto, ContentKind, ExportClipboardRequest, FileEntryStateDto,
    ImportCommitRequest, ImportCommitResponse, ImportPreviewResponse, SaveCollectionRequest,
    SaveSnippetRequest, SensitiveKind, SnippetDto, TagDto,
};
use crate::modules::clipboard::privacy::ClipboardVaultCrypto;
use crate::modules::clipboard::transform::{generate_uuid_v4, unix_secs_to_utc_ymd_hms};

const MAX_IMPORT_FILE_BYTES: u64 = 50 * 1024 * 1024;
const ENCRYPTED_BUNDLE_MAGIC: &[u8; 8] = b"DTCLIP01";

#[derive(Debug, Clone)]
pub struct NewCapturedItem {
    pub id: String,
    pub now_ms: i64,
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
    pub image_png_bytes: Option<Vec<u8>>,
    pub file_paths: Vec<String>,
    pub formats: Vec<ClipboardFormatMetaDto>,
    pub source_app_name: Option<String>,
    pub source_app_exe: Option<String>,
    pub is_sensitive: bool,
    pub sensitive_kind: Option<SensitiveKind>,
    pub is_encrypted: bool,
    pub is_session_only: bool,
    pub expires_at_ms: Option<i64>,
    pub content_hash: String,
    pub plain_text: Option<String>,
    pub html_fragment: Option<String>,
    pub html_raw: Option<String>,
    pub html_source_url: Option<String>,
    pub rtf_raw: Option<String>,
    pub rtf_plain_text: Option<String>,
    pub extra_metadata: serde_json::Value,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ExportBundle {
    schema_version: u32,
    exported_at_ms: i64,
    items: Vec<ExportItemRecord>,
    collections: Vec<CollectionDto>,
    snippets: Vec<SnippetDto>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ExportItemRecord {
    id: String,
    created_at_ms: i64,
    updated_at_ms: i64,
    last_used_at_ms: i64,
    copy_count: u32,
    paste_count: u32,
    content_kind: ContentKind,
    preview_text: String,
    search_hint: Option<String>,
    plain_text: Option<String>,
    html_fragment: Option<String>,
    html_raw: Option<String>,
    html_source_url: Option<String>,
    rtf_raw: Option<String>,
    rtf_plain_text: Option<String>,
    file_paths: Vec<String>,
    formats: Vec<ClipboardFormatMetaDto>,
    source_app_name: Option<String>,
    is_favorite: bool,
    is_pinned: bool,
    collection_id: Option<String>,
    tags: Vec<String>,
    notes: Option<String>,
    content_hash: String,
}

#[derive(Debug, Clone, Default)]
pub struct ClipboardStatusCounts {
    pub total_items: usize,
    pub active_items: usize,
    pub favorite_items: usize,
    pub pinned_items: usize,
    pub trash_items: usize,
    pub snippet_count: usize,
}

const MAX_THUMB_CACHE_ENTRIES: usize = 256;

pub struct ClipboardStorage {
    data_dir: PathBuf,
    db_path: PathBuf,
    images_dir: PathBuf,
    thumbs_dir: PathBuf,
    conn: Mutex<Connection>,
    vault: ClipboardVaultCrypto,
    session_only: Mutex<HashMap<String, ClipboardItemDetailDto>>,
    thumb_cache: Mutex<HashMap<String, String>>,
}

impl ClipboardStorage {
    pub fn open(data_dir: PathBuf) -> AppResult<Self> {
        let images_dir = data_dir.join("images");
        let thumbs_dir = data_dir.join("thumbs");
        fs::create_dir_all(&data_dir).map_err(|e| AppError::internal().with_source(e))?;
        fs::create_dir_all(&images_dir).map_err(|e| AppError::internal().with_source(e))?;
        fs::create_dir_all(&thumbs_dir).map_err(|e| AppError::internal().with_source(e))?;

        let db_path = data_dir.join("clipboard.db");
        let conn = Connection::open(&db_path)
            .map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))?;
        Self::init_schema(&conn)?;

        Ok(Self {
            data_dir,
            db_path,
            images_dir,
            thumbs_dir,
            conn: Mutex::new(conn),
            vault: ClipboardVaultCrypto::load_or_create(),
            session_only: Mutex::new(HashMap::new()),
            thumb_cache: Mutex::new(HashMap::new()),
        })
    }

    #[cfg(test)]
    pub fn open_for_test(data_dir: PathBuf) -> AppResult<Self> {
        let images_dir = data_dir.join("images");
        let thumbs_dir = data_dir.join("thumbs");
        fs::create_dir_all(&data_dir).map_err(|e| AppError::internal().with_source(e))?;
        fs::create_dir_all(&images_dir).map_err(|e| AppError::internal().with_source(e))?;
        fs::create_dir_all(&thumbs_dir).map_err(|e| AppError::internal().with_source(e))?;
        let db_path = data_dir.join("clipboard.db");
        let conn = Connection::open(&db_path)
            .map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))?;
        Self::init_schema(&conn)?;
        Ok(Self {
            data_dir,
            db_path,
            images_dir,
            thumbs_dir,
            conn: Mutex::new(conn),
            vault: ClipboardVaultCrypto::from_raw_key([9u8; 32]),
            session_only: Mutex::new(HashMap::new()),
            thumb_cache: Mutex::new(HashMap::new()),
        })
    }

    fn init_schema(conn: &Connection) -> AppResult<()> {
        conn.execute_batch(
            "
            PRAGMA journal_mode = WAL;
            PRAGMA synchronous = NORMAL;
            PRAGMA foreign_keys = ON;

            CREATE TABLE IF NOT EXISTS clipboard_items (
                id TEXT PRIMARY KEY,
                created_at_ms INTEGER NOT NULL,
                updated_at_ms INTEGER NOT NULL,
                last_used_at_ms INTEGER NOT NULL,
                copy_count INTEGER NOT NULL DEFAULT 1,
                paste_count INTEGER NOT NULL DEFAULT 0,
                content_kind TEXT NOT NULL,
                preview_text TEXT NOT NULL,
                search_hint TEXT,
                byte_len INTEGER NOT NULL DEFAULT 0,
                char_count INTEGER NOT NULL DEFAULT 0,
                line_count INTEGER NOT NULL DEFAULT 0,
                has_plain_text INTEGER NOT NULL DEFAULT 0,
                has_html INTEGER NOT NULL DEFAULT 0,
                has_rtf INTEGER NOT NULL DEFAULT 0,
                has_image INTEGER NOT NULL DEFAULT 0,
                has_files INTEGER NOT NULL DEFAULT 0,
                image_width INTEGER,
                image_height INTEGER,
                image_rel_path TEXT,
                thumb_rel_path TEXT,
                file_count INTEGER NOT NULL DEFAULT 0,
                file_names_json TEXT NOT NULL DEFAULT '[]',
                source_app_name TEXT,
                source_app_exe TEXT,
                is_favorite INTEGER NOT NULL DEFAULT 0,
                is_pinned INTEGER NOT NULL DEFAULT 0,
                is_deleted INTEGER NOT NULL DEFAULT 0,
                deleted_at_ms INTEGER,
                is_sensitive INTEGER NOT NULL DEFAULT 0,
                sensitive_kind TEXT,
                is_encrypted INTEGER NOT NULL DEFAULT 0,
                expires_at_ms INTEGER,
                collection_id TEXT,
                content_hash TEXT NOT NULL,
                plain_text TEXT,
                html_fragment TEXT,
                html_raw TEXT,
                html_source_url TEXT,
                rtf_raw TEXT,
                rtf_plain_text TEXT,
                files_json TEXT NOT NULL DEFAULT '[]',
                formats_json TEXT NOT NULL DEFAULT '[]',
                notes TEXT,
                extra_metadata_json TEXT NOT NULL DEFAULT '{}'
            );

            CREATE INDEX IF NOT EXISTS idx_clipboard_items_active_updated
                ON clipboard_items(is_deleted, is_pinned DESC, updated_at_ms DESC);
            CREATE INDEX IF NOT EXISTS idx_clipboard_items_hash
                ON clipboard_items(content_hash, is_deleted);
            CREATE INDEX IF NOT EXISTS idx_clipboard_items_expires
                ON clipboard_items(expires_at_ms);

            CREATE VIRTUAL TABLE IF NOT EXISTS clipboard_items_fts USING fts5(
                item_id UNINDEXED,
                preview_text,
                search_hint,
                plain_text,
                file_names,
                tags,
                source_app
            );

            CREATE TABLE IF NOT EXISTS clipboard_collections (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                description TEXT,
                color TEXT,
                icon TEXT,
                created_at_ms INTEGER NOT NULL,
                updated_at_ms INTEGER NOT NULL
            );

            CREATE TABLE IF NOT EXISTS clipboard_item_tags (
                item_id TEXT NOT NULL,
                tag_name TEXT NOT NULL,
                PRIMARY KEY (item_id, tag_name),
                FOREIGN KEY(item_id) REFERENCES clipboard_items(id) ON DELETE CASCADE
            );

            CREATE INDEX IF NOT EXISTS idx_clipboard_item_tags_name
                ON clipboard_item_tags(tag_name);

            CREATE TABLE IF NOT EXISTS clipboard_snippets (
                id TEXT PRIMARY KEY,
                title TEXT NOT NULL,
                description TEXT,
                group_name TEXT NOT NULL,
                language TEXT NOT NULL,
                content TEXT NOT NULL,
                tags_json TEXT NOT NULL DEFAULT '[]',
                variables_json TEXT NOT NULL DEFAULT '[]',
                use_count INTEGER NOT NULL DEFAULT 0,
                is_pinned INTEGER NOT NULL DEFAULT 0,
                created_at_ms INTEGER NOT NULL,
                updated_at_ms INTEGER NOT NULL
            );

            CREATE TABLE IF NOT EXISTS clipboard_daily_stats (
                day TEXT PRIMARY KEY,
                copies INTEGER NOT NULL DEFAULT 0,
                pastes INTEGER NOT NULL DEFAULT 0
            );
            ",
        )
        .map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))?;
        Ok(())
    }

    pub fn data_dir(&self) -> &Path {
        &self.data_dir
    }

    pub fn latest_active_hash(&self) -> Option<(String, String)> {
        let guard = self.conn.lock().ok()?;
        guard
            .query_row(
                "SELECT id, content_hash FROM clipboard_items WHERE is_deleted = 0 ORDER BY updated_at_ms DESC LIMIT 1",
                [],
                |row| Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?)),
            )
            .optional()
            .ok()?
    }

    pub fn find_active_by_hash(&self, content_hash: &str) -> Option<String> {
        let guard = self.conn.lock().ok()?;
        guard
            .query_row(
                "SELECT id FROM clipboard_items WHERE content_hash = ?1 AND is_deleted = 0 ORDER BY updated_at_ms DESC LIMIT 1",
                params![content_hash],
                |row| row.get::<_, String>(0),
            )
            .optional()
            .ok()?
    }

    pub fn bump_item_recency(&self, item_id: &str, now_ms: i64) -> AppResult<()> {
        let guard = self
            .conn
            .lock()
            .map_err(|_| AppError::new(ErrorCode::InternalError))?;
        guard
            .execute(
                "UPDATE clipboard_items SET updated_at_ms = ?1, last_used_at_ms = ?1, copy_count = copy_count + 1 WHERE id = ?2",
                params![now_ms, item_id],
            )
            .map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))?;
        Self::record_daily_stat(&guard, now_ms, true, false)?;
        Ok(())
    }

    pub fn insert_captured_item(
        &self,
        item: NewCapturedItem,
    ) -> AppResult<ClipboardItemSummaryDto> {
        if item.is_session_only {
            let file_names_preview: Vec<String> = item
                .file_paths
                .iter()
                .take(3)
                .map(|p| file_basename(p))
                .collect();
            let file_entries: Vec<FileEntryStateDto> = item
                .file_paths
                .iter()
                .map(|p| inspect_file_entry(p))
                .collect();
            let summary = ClipboardItemSummaryDto {
                id: item.id.clone(),
                created_at_ms: item.now_ms,
                updated_at_ms: item.now_ms,
                last_used_at_ms: item.now_ms,
                copy_count: 1,
                paste_count: 0,
                content_kind: item.content_kind,
                preview_text: item.preview_text,
                search_hint: item.search_hint,
                byte_len: item.byte_len,
                char_count: item.char_count,
                line_count: item.line_count,
                has_plain_text: item.has_plain_text,
                has_html: item.has_html,
                has_rtf: item.has_rtf,
                has_image: false,
                has_files: item.has_files,
                image_width: None,
                image_height: None,
                thumbnail_data_url: None,
                file_count: file_entries.len(),
                file_names_preview,
                source_app_name: item.source_app_name,
                source_app_icon_data_url: None,
                is_favorite: false,
                is_pinned: false,
                is_deleted: false,
                deleted_at_ms: None,
                is_sensitive: item.is_sensitive,
                sensitive_kind: item.sensitive_kind,
                is_encrypted: false,
                is_session_only: true,
                expires_at_ms: item.expires_at_ms,
                collection_id: None,
                tags: Vec::new(),
                content_hash: item.content_hash,
            };
            let detail = ClipboardItemDetailDto {
                summary: summary.clone(),
                plain_text: item.plain_text,
                html_fragment: item.html_fragment,
                html_raw: item.html_raw,
                html_source_url: item.html_source_url,
                rtf_raw: item.rtf_raw,
                rtf_plain_text: item.rtf_plain_text,
                image_data_url: None,
                image_path: None,
                files: file_entries,
                formats: item.formats,
                notes: None,
                extra_metadata: item.extra_metadata,
            };
            if let Ok(mut ram) = self.session_only.lock() {
                ram.insert(item.id, detail);
            }
            return Ok(summary);
        }

        let (image_rel_path, thumb_rel_path) = if let Some(ref png_bytes) = item.image_png_bytes {
            self.save_image_and_thumbnail(png_bytes)?
        } else {
            (None, None)
        };

        let stored_plain = match (&item.plain_text, item.is_encrypted) {
            (Some(txt), true) => Some(self.vault.encrypt_text(txt)?),
            (Some(txt), false) => Some(txt.clone()),
            (None, _) => None,
        };
        let stored_html_frag = match (&item.html_fragment, item.is_encrypted) {
            (Some(h), true) => Some(self.vault.encrypt_text(h)?),
            (Some(h), false) => Some(h.clone()),
            (None, _) => None,
        };
        let stored_html_raw = match (&item.html_raw, item.is_encrypted) {
            (Some(h), true) => Some(self.vault.encrypt_text(h)?),
            (Some(h), false) => Some(h.clone()),
            (None, _) => None,
        };
        let stored_rtf = match (&item.rtf_raw, item.is_encrypted) {
            (Some(r), true) => Some(self.vault.encrypt_text(r)?),
            (Some(r), false) => Some(r.clone()),
            (None, _) => None,
        };
        let stored_rtf_plain = match (&item.rtf_plain_text, item.is_encrypted) {
            (Some(r), true) => Some(self.vault.encrypt_text(r)?),
            (Some(r), false) => Some(r.clone()),
            (None, _) => None,
        };

        let file_names_vec: Vec<String> =
            item.file_paths.iter().map(|p| file_basename(p)).collect();
        let file_names_json =
            serde_json::to_string(&file_names_vec).unwrap_or_else(|_| "[]".into());
        let files_json = serde_json::to_string(&item.file_paths).unwrap_or_else(|_| "[]".into());
        let formats_json = serde_json::to_string(&item.formats).unwrap_or_else(|_| "[]".into());
        let extra_json =
            serde_json::to_string(&item.extra_metadata).unwrap_or_else(|_| "{}".into());
        let kind_str = kind_to_str(item.content_kind);
        let sens_str = item.sensitive_kind.map(sensitive_to_str);

        let guard = self
            .conn
            .lock()
            .map_err(|_| AppError::new(ErrorCode::InternalError))?;
        guard
            .execute(
                "INSERT INTO clipboard_items (
                    id, created_at_ms, updated_at_ms, last_used_at_ms, copy_count, paste_count,
                    content_kind, preview_text, search_hint, byte_len, char_count, line_count,
                    has_plain_text, has_html, has_rtf, has_image, has_files,
                    image_width, image_height, image_rel_path, thumb_rel_path,
                    file_count, file_names_json, source_app_name, source_app_exe,
                    is_favorite, is_pinned, is_deleted, deleted_at_ms,
                    is_sensitive, sensitive_kind, is_encrypted, expires_at_ms,
                    collection_id, content_hash, plain_text, html_fragment, html_raw,
                    html_source_url, rtf_raw, rtf_plain_text, files_json, formats_json,
                    notes, extra_metadata_json
                ) VALUES (
                    ?1, ?2, ?2, ?2, 1, 0,
                    ?3, ?4, ?5, ?6, ?7, ?8,
                    ?9, ?10, ?11, ?12, ?13,
                    ?14, ?15, ?16, ?17,
                    ?18, ?19, ?20, ?21,
                    0, 0, 0, NULL,
                    ?22, ?23, ?24, ?25,
                    NULL, ?26, ?27, ?28, ?29,
                    ?30, ?31, ?32, ?33, ?34,
                    NULL, ?35
                )",
                params![
                    item.id,
                    item.now_ms,
                    kind_str,
                    item.preview_text,
                    item.search_hint,
                    item.byte_len as i64,
                    item.char_count as i64,
                    item.line_count as i64,
                    i32::from(item.has_plain_text),
                    i32::from(item.has_html),
                    i32::from(item.has_rtf),
                    i32::from(item.has_image),
                    i32::from(item.has_files),
                    item.image_width.map(i64::from),
                    item.image_height.map(i64::from),
                    image_rel_path,
                    thumb_rel_path,
                    item.file_paths.len() as i64,
                    file_names_json,
                    item.source_app_name,
                    item.source_app_exe,
                    i32::from(item.is_sensitive),
                    sens_str,
                    i32::from(item.is_encrypted),
                    item.expires_at_ms,
                    item.content_hash,
                    stored_plain,
                    stored_html_frag,
                    stored_html_raw,
                    item.html_source_url,
                    stored_rtf,
                    stored_rtf_plain,
                    files_json,
                    formats_json,
                    extra_json,
                ],
            )
            .map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))?;

        // Never store sensitive/encrypted plaintext in FTS5 index!
        let fts_plain = if item.is_sensitive || item.is_encrypted {
            String::new()
        } else {
            item.plain_text
                .as_deref()
                .or(item.rtf_plain_text.as_deref())
                .unwrap_or("")
                .chars()
                .take(16_384)
                .collect()
        };
        let fts_files = file_names_vec.join(" ");
        guard
            .execute(
                "INSERT INTO clipboard_items_fts (item_id, preview_text, search_hint, plain_text, file_names, tags, source_app)
                 VALUES (?1, ?2, ?3, ?4, ?5, '', ?6)",
                params![
                    item.id,
                    item.preview_text,
                    item.search_hint.clone().unwrap_or_default(),
                    fts_plain,
                    fts_files,
                    item.source_app_name.clone().unwrap_or_default(),
                ],
            )
            .map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))?;

        Self::record_daily_stat(&guard, item.now_ms, true, false)?;
        drop(guard);

        self.get_item_summary(&item.id)?
            .ok_or_else(|| AppError::new(ErrorCode::InternalError))
    }

    fn save_image_and_thumbnail(
        &self,
        png_bytes: &[u8],
    ) -> AppResult<(Option<String>, Option<String>)> {
        let mut hasher = Sha256::new();
        hasher.update(png_bytes);
        let hex: String = hasher
            .finalize()
            .iter()
            .map(|b| format!("{b:02x}"))
            .collect();

        let img_rel = format!("images/{hex}.png");
        let thumb_rel = format!("thumbs/{hex}.png");
        let img_abs = self.data_dir.join(&img_rel);
        let thumb_abs = self.data_dir.join(&thumb_rel);

        if !img_abs.exists() {
            fs::write(&img_abs, png_bytes)
                .map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))?;
        }
        if !thumb_abs.exists() {
            let thumb_bytes =
                make_png_thumbnail(png_bytes, 240).unwrap_or_else(|| png_bytes.to_vec());
            fs::write(&thumb_abs, thumb_bytes)
                .map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))?;
        }
        Ok((Some(img_rel), Some(thumb_rel)))
    }

    pub fn list_items(&self, query: &ClipboardListQuery) -> AppResult<ClipboardListResponse> {
        let scope = query.scope.as_deref().unwrap_or("all");
        let search_trimmed = query
            .search
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty());
        let date_cutoff = date_range_cutoff_ms(query.date_range.as_deref());
        let limit = query.limit.unwrap_or(200).clamp(1, 500);
        let offset = query.offset.unwrap_or(0);

        let mut results: Vec<ClipboardItemSummaryDto> = Vec::new();
        if matches!(scope, "all" | "favorites" | "pinned" | "images" | "files")
            && query.collection_id.is_none()
        {
            if let Ok(ram) = self.session_only.lock() {
                for detail in ram.values() {
                    let s = &detail.summary;
                    let scope_match = match scope {
                        "all" => true,
                        "favorites" => s.is_favorite,
                        "pinned" => s.is_pinned,
                        "images" => s.has_image,
                        "files" => s.has_files,
                        _ => false,
                    };
                    if !scope_match {
                        continue;
                    }
                    if let Some(kind) = query.content_kind {
                        if s.content_kind != kind {
                            continue;
                        }
                    }
                    if let Some(ref app) = query.source_app {
                        let trimmed = app.trim();
                        if !trimmed.is_empty()
                            && !s
                                .source_app_name
                                .as_deref()
                                .map(|a| a.eq_ignore_ascii_case(trimmed))
                                .unwrap_or(false)
                        {
                            continue;
                        }
                    }
                    if let Some(ref tag) = query.tag {
                        let trimmed = tag.trim();
                        if !trimmed.is_empty()
                            && !s.tags.iter().any(|t| t.eq_ignore_ascii_case(trimmed))
                        {
                            continue;
                        }
                    }
                    if let Some(cutoff) = date_cutoff {
                        if s.updated_at_ms < cutoff {
                            continue;
                        }
                    }
                    if let Some(q) = search_trimmed {
                        let ql = q.to_lowercase();
                        let app_match = s
                            .source_app_name
                            .as_deref()
                            .map(|a| a.to_lowercase().contains(&ql))
                            .unwrap_or(false);
                        if !s.preview_text.to_lowercase().contains(&ql) && !app_match {
                            continue;
                        }
                    }
                    results.push(s.clone());
                }
            }
        }

        let guard = self
            .conn
            .lock()
            .map_err(|_| AppError::new(ErrorCode::InternalError))?;

        let mut where_sql = String::from(" WHERE 1=1");
        let mut sql_values: Vec<rusqlite::types::Value> = Vec::new();
        let mut next_idx = 1usize;

        match scope {
            "trash" => where_sql.push_str(" AND ci.is_deleted = 1"),
            "favorites" => where_sql.push_str(" AND ci.is_deleted = 0 AND ci.is_favorite = 1"),
            "pinned" => where_sql.push_str(" AND ci.is_deleted = 0 AND ci.is_pinned = 1"),
            "images" => where_sql.push_str(" AND ci.is_deleted = 0 AND ci.has_image = 1"),
            "files" => where_sql.push_str(" AND ci.is_deleted = 0 AND ci.has_files = 1"),
            _ => where_sql.push_str(" AND ci.is_deleted = 0"),
        }

        if let Some(ref cid) = query.collection_id {
            where_sql.push_str(&format!(" AND ci.collection_id = ?{next_idx}"));
            sql_values.push(rusqlite::types::Value::Text(cid.clone()));
            next_idx += 1;
        }
        if let Some(kind) = query.content_kind {
            where_sql.push_str(&format!(" AND ci.content_kind = ?{next_idx}"));
            sql_values.push(rusqlite::types::Value::Text(kind_to_str(kind).to_string()));
            next_idx += 1;
        }
        if let Some(ref app) = query.source_app {
            let trimmed = app.trim();
            if !trimmed.is_empty() {
                where_sql.push_str(&format!(
                    " AND LOWER(COALESCE(ci.source_app_name, '')) = LOWER(?{next_idx})"
                ));
                sql_values.push(rusqlite::types::Value::Text(trimmed.to_string()));
                next_idx += 1;
            }
        }
        if let Some(ref tag) = query.tag {
            let trimmed = tag.trim();
            if !trimmed.is_empty() {
                where_sql.push_str(&format!(
                    " AND EXISTS (SELECT 1 FROM clipboard_item_tags t WHERE t.item_id = ci.id AND LOWER(t.tag_name) = LOWER(?{next_idx}))"
                ));
                sql_values.push(rusqlite::types::Value::Text(trimmed.to_string()));
                next_idx += 1;
            }
        }

        if let Some(cutoff) = date_cutoff {
            where_sql.push_str(&format!(" AND ci.updated_at_ms >= ?{next_idx}"));
            sql_values.push(rusqlite::types::Value::Integer(cutoff));
            next_idx += 1;
        }

        if let Some(q) = search_trimmed {
            // Hybrid FTS5 + LIKE substring search ensures single/double CJK characters & symbols always match accurately.
            let fts_tokens = build_fts_query(q);
            let like_pat = format!("%{}%", escape_like(q));
            if let Some(fts) = fts_tokens {
                let p_like = next_idx;
                let p_fts = next_idx + 1;
                where_sql.push_str(&format!(
                    " AND (
                        ci.preview_text LIKE ?{p_like} ESCAPE '\\'
                        OR COALESCE(ci.search_hint, '') LIKE ?{p_like} ESCAPE '\\'
                        OR (ci.is_sensitive = 0 AND ci.is_encrypted = 0 AND COALESCE(ci.plain_text, '') LIKE ?{p_like} ESCAPE '\\')
                        OR ci.file_names_json LIKE ?{p_like} ESCAPE '\\'
                        OR COALESCE(ci.source_app_name, '') LIKE ?{p_like} ESCAPE '\\'
                        OR ci.id IN (SELECT item_id FROM clipboard_items_fts WHERE clipboard_items_fts MATCH ?{p_fts})
                    )"
                ));
                sql_values.push(rusqlite::types::Value::Text(like_pat));
                sql_values.push(rusqlite::types::Value::Text(fts));
                next_idx += 2;
            } else {
                let p_like = next_idx;
                where_sql.push_str(&format!(
                    " AND (
                        ci.preview_text LIKE ?{p_like} ESCAPE '\\'
                        OR COALESCE(ci.search_hint, '') LIKE ?{p_like} ESCAPE '\\'
                        OR (ci.is_sensitive = 0 AND ci.is_encrypted = 0 AND COALESCE(ci.plain_text, '') LIKE ?{p_like} ESCAPE '\\')
                        OR ci.file_names_json LIKE ?{p_like} ESCAPE '\\'
                        OR COALESCE(ci.source_app_name, '') LIKE ?{p_like} ESCAPE '\\'
                    )"
                ));
                sql_values.push(rusqlite::types::Value::Text(like_pat));
                next_idx += 1;
            }
        }

        let count_sql = format!("SELECT COUNT(*) FROM clipboard_items ci{where_sql}");
        let db_total: usize = guard
            .query_row(
                &count_sql,
                rusqlite::params_from_iter(sql_values.iter()),
                |r| r.get::<_, i64>(0),
            )
            .map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))?
            .max(0) as usize;

        let order_sql = if query.pinned_first.unwrap_or(true) {
            " ORDER BY ci.is_pinned DESC, ci.updated_at_ms DESC"
        } else {
            " ORDER BY ci.updated_at_ms DESC"
        };

        let fetch_limit = offset.saturating_add(limit).min(5000);
        let limit_param_idx = next_idx;
        let sql = format!(
            "SELECT
                ci.id, ci.created_at_ms, ci.updated_at_ms, ci.last_used_at_ms,
                ci.copy_count, ci.paste_count, ci.content_kind, ci.preview_text,
                ci.search_hint, ci.byte_len, ci.char_count, ci.line_count,
                ci.has_plain_text, ci.has_html, ci.has_rtf, ci.has_image, ci.has_files,
                ci.image_width, ci.image_height, ci.thumb_rel_path,
                ci.file_count, ci.file_names_json, ci.source_app_name,
                ci.is_favorite, ci.is_pinned, ci.is_deleted, ci.deleted_at_ms,
                ci.is_sensitive, ci.sensitive_kind, ci.is_encrypted, ci.expires_at_ms,
                ci.collection_id, ci.content_hash
            FROM clipboard_items ci{where_sql}{order_sql} LIMIT ?{limit_param_idx}"
        );
        sql_values.push(rusqlite::types::Value::Integer(fetch_limit as i64));

        let mut stmt = guard
            .prepare(&sql)
            .map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))?;

        let mut db_rows = Vec::new();
        let rows = stmt
            .query_map(rusqlite::params_from_iter(sql_values.iter()), |row| {
                let id: String = row.get(0)?;
                let created_at_ms: i64 = row.get(1)?;
                let updated_at_ms: i64 = row.get(2)?;
                let last_used_at_ms: i64 = row.get(3)?;
                let copy_count: u32 = row.get::<_, i64>(4)?.max(0) as u32;
                let paste_count: u32 = row.get::<_, i64>(5)?.max(0) as u32;
                let kind_str: String = row.get(6)?;
                let preview_text: String = row.get(7)?;
                let search_hint: Option<String> = row.get(8)?;
                let byte_len: usize = row.get::<_, i64>(9)?.max(0) as usize;
                let char_count: usize = row.get::<_, i64>(10)?.max(0) as usize;
                let line_count: usize = row.get::<_, i64>(11)?.max(0) as usize;
                let has_plain_text: bool = row.get::<_, i32>(12)? != 0;
                let has_html: bool = row.get::<_, i32>(13)? != 0;
                let has_rtf: bool = row.get::<_, i32>(14)? != 0;
                let has_image: bool = row.get::<_, i32>(15)? != 0;
                let has_files: bool = row.get::<_, i32>(16)? != 0;
                let image_width: Option<u32> = row.get::<_, Option<i64>>(17)?.map(|v| v as u32);
                let image_height: Option<u32> = row.get::<_, Option<i64>>(18)?.map(|v| v as u32);
                let thumb_rel_path: Option<String> = row.get(19)?;
                let file_count: usize = row.get::<_, i64>(20)?.max(0) as usize;
                let file_names_json: String = row.get(21)?;
                let source_app_name: Option<String> = row.get(22)?;
                let is_favorite: bool = row.get::<_, i32>(23)? != 0;
                let is_pinned: bool = row.get::<_, i32>(24)? != 0;
                let is_deleted: bool = row.get::<_, i32>(25)? != 0;
                let deleted_at_ms: Option<i64> = row.get(26)?;
                let is_sensitive: bool = row.get::<_, i32>(27)? != 0;
                let sens_str: Option<String> = row.get(28)?;
                let is_encrypted: bool = row.get::<_, i32>(29)? != 0;
                let expires_at_ms: Option<i64> = row.get(30)?;
                let collection_id: Option<String> = row.get(31)?;
                let content_hash: String = row.get(32)?;

                let file_names_preview: Vec<String> =
                    serde_json::from_str::<Vec<String>>(&file_names_json)
                        .unwrap_or_default()
                        .into_iter()
                        .take(3)
                        .collect();

                Ok((
                    ClipboardItemSummaryDto {
                        id,
                        created_at_ms,
                        updated_at_ms,
                        last_used_at_ms,
                        copy_count,
                        paste_count,
                        content_kind: str_to_kind(&kind_str),
                        preview_text,
                        search_hint,
                        byte_len,
                        char_count,
                        line_count,
                        has_plain_text,
                        has_html,
                        has_rtf,
                        has_image,
                        has_files,
                        image_width,
                        image_height,
                        thumbnail_data_url: None,
                        file_count,
                        file_names_preview,
                        source_app_name,
                        source_app_icon_data_url: None,
                        is_favorite,
                        is_pinned,
                        is_deleted,
                        deleted_at_ms,
                        is_sensitive,
                        sensitive_kind: sens_str.as_deref().and_then(str_to_sensitive),
                        is_encrypted,
                        is_session_only: false,
                        expires_at_ms,
                        collection_id,
                        tags: Vec::new(),
                        content_hash,
                    },
                    thumb_rel_path,
                ))
            })
            .map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))?;

        for item in rows.flatten() {
            db_rows.push(item);
        }
        drop(stmt);

        let total_matched = results.len() + db_total;

        let mut combined: Vec<(ClipboardItemSummaryDto, Option<String>)> = results
            .into_iter()
            .map(|s| (s, None))
            .chain(db_rows)
            .collect();

        if query.pinned_first.unwrap_or(true) {
            combined.sort_by(|a, b| {
                b.0.is_pinned
                    .cmp(&a.0.is_pinned)
                    .then_with(|| b.0.updated_at_ms.cmp(&a.0.updated_at_ms))
            });
        } else {
            combined.sort_by_key(|b| std::cmp::Reverse(b.0.updated_at_ms));
        }

        let sliced: Vec<(ClipboardItemSummaryDto, Option<String>)> =
            combined.into_iter().skip(offset).take(limit).collect();
        let has_more = offset + sliced.len() < total_matched;

        let db_ids: Vec<String> = sliced
            .iter()
            .filter(|(dto, _)| !dto.is_session_only)
            .map(|(dto, _)| dto.id.clone())
            .collect();
        let mut tags_map = Self::load_tags_for_items(&guard, &db_ids);

        let mut items = Vec::with_capacity(sliced.len());
        for (mut dto, thumb_rel) in sliced {
            if !dto.is_session_only {
                if let Some(tags) = tags_map.remove(&dto.id) {
                    dto.tags = tags;
                }
            }
            if let Some(ref rel) = thumb_rel {
                dto.thumbnail_data_url = self.load_png_data_url(rel);
            }
            items.push(dto);
        }

        Ok(ClipboardListResponse {
            items,
            total_matched,
            has_more,
        })
    }

    pub fn get_item_summary(&self, id: &str) -> AppResult<Option<ClipboardItemSummaryDto>> {
        if let Ok(ram) = self.session_only.lock() {
            if let Some(d) = ram.get(id) {
                return Ok(Some(d.summary.clone()));
            }
        }
        Ok(self.get_item_detail(id, false)?.map(|d| d.summary))
    }

    pub fn get_item_detail(
        &self,
        id: &str,
        reveal_sensitive: bool,
    ) -> AppResult<Option<ClipboardItemDetailDto>> {
        if let Ok(ram) = self.session_only.lock() {
            if let Some(d) = ram.get(id) {
                return Ok(Some(d.clone()));
            }
        }

        let guard = self
            .conn
            .lock()
            .map_err(|_| AppError::new(ErrorCode::InternalError))?;

        let row_opt = guard
            .query_row(
                "SELECT
                    id, created_at_ms, updated_at_ms, last_used_at_ms,
                    copy_count, paste_count, content_kind, preview_text,
                    search_hint, byte_len, char_count, line_count,
                    has_plain_text, has_html, has_rtf, has_image, has_files,
                    image_width, image_height, image_rel_path, thumb_rel_path,
                    file_count, file_names_json, source_app_name,
                    is_favorite, is_pinned, is_deleted, deleted_at_ms,
                    is_sensitive, sensitive_kind, is_encrypted, expires_at_ms,
                    collection_id, content_hash, plain_text, html_fragment,
                    html_raw, html_source_url, rtf_raw, rtf_plain_text,
                    files_json, formats_json, notes, extra_metadata_json
                FROM clipboard_items WHERE id = ?1",
                params![id],
                |row| {
                    let item_id: String = row.get(0)?;
                    let kind_str: String = row.get(6)?;
                    let file_names_json: String = row.get(22)?;
                    let sens_str: Option<String> = row.get(29)?;
                    let image_rel_path: Option<String> = row.get(19)?;
                    let thumb_rel_path: Option<String> = row.get(20)?;
                    let plain_text: Option<String> = row.get(34)?;
                    let html_fragment: Option<String> = row.get(35)?;
                    let html_raw: Option<String> = row.get(36)?;
                    let html_source_url: Option<String> = row.get(37)?;
                    let rtf_raw: Option<String> = row.get(38)?;
                    let rtf_plain_text: Option<String> = row.get(39)?;
                    let files_json: String = row.get(40)?;
                    let formats_json: String = row.get(41)?;
                    let notes: Option<String> = row.get(42)?;
                    let extra_json: String = row.get(43)?;

                    let file_names_preview: Vec<String> =
                        serde_json::from_str::<Vec<String>>(&file_names_json)
                            .unwrap_or_default()
                            .into_iter()
                            .take(3)
                            .collect();

                    let summary = ClipboardItemSummaryDto {
                        id: item_id,
                        created_at_ms: row.get(1)?,
                        updated_at_ms: row.get(2)?,
                        last_used_at_ms: row.get(3)?,
                        copy_count: row.get::<_, i64>(4)?.max(0) as u32,
                        paste_count: row.get::<_, i64>(5)?.max(0) as u32,
                        content_kind: str_to_kind(&kind_str),
                        preview_text: row.get(7)?,
                        search_hint: row.get(8)?,
                        byte_len: row.get::<_, i64>(9)?.max(0) as usize,
                        char_count: row.get::<_, i64>(10)?.max(0) as usize,
                        line_count: row.get::<_, i64>(11)?.max(0) as usize,
                        has_plain_text: row.get::<_, i32>(12)? != 0,
                        has_html: row.get::<_, i32>(13)? != 0,
                        has_rtf: row.get::<_, i32>(14)? != 0,
                        has_image: row.get::<_, i32>(15)? != 0,
                        has_files: row.get::<_, i32>(16)? != 0,
                        image_width: row.get::<_, Option<i64>>(17)?.map(|v| v as u32),
                        image_height: row.get::<_, Option<i64>>(18)?.map(|v| v as u32),
                        thumbnail_data_url: None,
                        file_count: row.get::<_, i64>(21)?.max(0) as usize,
                        file_names_preview,
                        source_app_name: row.get(23)?,
                        source_app_icon_data_url: None,
                        is_favorite: row.get::<_, i32>(24)? != 0,
                        is_pinned: row.get::<_, i32>(25)? != 0,
                        is_deleted: row.get::<_, i32>(26)? != 0,
                        deleted_at_ms: row.get(27)?,
                        is_sensitive: row.get::<_, i32>(28)? != 0,
                        sensitive_kind: sens_str.as_deref().and_then(str_to_sensitive),
                        is_encrypted: row.get::<_, i32>(30)? != 0,
                        is_session_only: false,
                        expires_at_ms: row.get(31)?,
                        collection_id: row.get(32)?,
                        tags: Vec::new(),
                        content_hash: row.get(33)?,
                    };

                    Ok((
                        summary,
                        image_rel_path,
                        thumb_rel_path,
                        plain_text,
                        html_fragment,
                        html_raw,
                        html_source_url,
                        rtf_raw,
                        rtf_plain_text,
                        files_json,
                        formats_json,
                        notes,
                        extra_json,
                    ))
                },
            )
            .optional()
            .map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))?;

        let Some((
            mut summary,
            image_rel_path,
            thumb_rel_path,
            raw_plain,
            raw_html_frag,
            raw_html,
            html_source_url,
            raw_rtf,
            raw_rtf_plain,
            files_json,
            formats_json,
            notes,
            extra_json,
        )) = row_opt
        else {
            return Ok(None);
        };

        summary.tags = Self::load_tags_for_item(&guard, &summary.id);
        drop(guard);

        if let Some(ref rel) = thumb_rel_path {
            summary.thumbnail_data_url = self.load_png_data_url(rel);
        }

        let decrypt_if_needed = |val: Option<String>| -> Option<String> {
            let v = val?;
            if summary.is_encrypted {
                if reveal_sensitive {
                    self.vault.decrypt_text(&v).ok()
                } else {
                    None
                }
            } else if summary.is_sensitive && !reveal_sensitive {
                None
            } else {
                Some(v)
            }
        };

        let plain_text = decrypt_if_needed(raw_plain);
        let html_fragment = decrypt_if_needed(raw_html_frag);
        let html_raw = decrypt_if_needed(raw_html);
        let rtf_raw = decrypt_if_needed(raw_rtf);
        let rtf_plain_text = decrypt_if_needed(raw_rtf_plain);

        let file_paths: Vec<String> = serde_json::from_str(&files_json).unwrap_or_default();
        let files: Vec<FileEntryStateDto> =
            file_paths.iter().map(|p| inspect_file_entry(p)).collect();

        let image_data_url = image_rel_path
            .as_deref()
            .and_then(|rel| self.load_png_data_url(rel))
            .or_else(|| {
                // Best-effort live preview when a single local image file is copied (e.g., PixPin screenshot).
                if files.len() == 1 {
                    load_local_image_file_data_url(&files[0])
                } else {
                    None
                }
            });
        let image_path = image_rel_path
            .as_deref()
            .map(|rel| self.data_dir.join(rel).to_string_lossy().to_string());
        let formats: Vec<ClipboardFormatMetaDto> =
            serde_json::from_str(&formats_json).unwrap_or_default();
        let extra_metadata =
            serde_json::from_str(&extra_json).unwrap_or_else(|_| serde_json::json!({}));

        Ok(Some(ClipboardItemDetailDto {
            summary,
            plain_text,
            html_fragment,
            html_raw,
            html_source_url,
            rtf_raw,
            rtf_plain_text,
            image_data_url,
            image_path,
            files,
            formats,
            notes,
            extra_metadata,
        }))
    }

    pub fn load_item_raw_image_bytes(&self, id: &str) -> AppResult<Option<Vec<u8>>> {
        let guard = self
            .conn
            .lock()
            .map_err(|_| AppError::new(ErrorCode::InternalError))?;
        let rel: Option<String> = guard
            .query_row(
                "SELECT image_rel_path FROM clipboard_items WHERE id = ?1",
                params![id],
                |row| row.get(0),
            )
            .optional()
            .map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))?
            .flatten();
        drop(guard);

        let Some(rel_path) = rel else {
            return Ok(None);
        };
        let bytes = fs::read(self.data_dir.join(rel_path))
            .map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))?;
        Ok(Some(bytes))
    }

    pub fn update_item_flags(
        &self,
        ids: &[String],
        is_favorite: Option<bool>,
        is_pinned: Option<bool>,
        update_collection: bool,
        collection_id: Option<&str>,
    ) -> AppResult<()> {
        if ids.is_empty() {
            return Ok(());
        }
        if let Ok(mut ram) = self.session_only.lock() {
            for id in ids {
                if let Some(d) = ram.get_mut(id) {
                    if let Some(fav) = is_favorite {
                        d.summary.is_favorite = fav;
                    }
                    if let Some(pin) = is_pinned {
                        d.summary.is_pinned = pin;
                    }
                }
            }
        }

        let mut guard = self
            .conn
            .lock()
            .map_err(|_| AppError::new(ErrorCode::InternalError))?;
        let tx = guard
            .transaction()
            .map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))?;
        for id in ids {
            if let Some(fav) = is_favorite {
                tx.execute(
                    "UPDATE clipboard_items SET is_favorite = ?1 WHERE id = ?2",
                    params![i32::from(fav), id],
                )
                .map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))?;
            }
            if let Some(pin) = is_pinned {
                tx.execute(
                    "UPDATE clipboard_items SET is_pinned = ?1 WHERE id = ?2",
                    params![i32::from(pin), id],
                )
                .map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))?;
            }
            if update_collection {
                tx.execute(
                    "UPDATE clipboard_items SET collection_id = ?1 WHERE id = ?2",
                    params![collection_id, id],
                )
                .map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))?;
            }
        }
        tx.commit()
            .map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))?;
        Ok(())
    }

    pub fn update_item_tags_and_notes(
        &self,
        id: &str,
        tags: Option<Vec<String>>,
        notes: Option<String>,
    ) -> AppResult<()> {
        let guard = self
            .conn
            .lock()
            .map_err(|_| AppError::new(ErrorCode::InternalError))?;
        if let Some(ref tags_list) = tags {
            guard
                .execute(
                    "DELETE FROM clipboard_item_tags WHERE item_id = ?1",
                    params![id],
                )
                .map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))?;
            let mut normalized = Vec::new();
            for raw in tags_list {
                let t = raw.trim();
                if !t.is_empty() && t.len() <= 40 && !normalized.contains(&t.to_string()) {
                    normalized.push(t.to_string());
                    guard
                        .execute(
                            "INSERT OR IGNORE INTO clipboard_item_tags (item_id, tag_name) VALUES (?1, ?2)",
                            params![id, t],
                        )
                        .map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))?;
                }
            }
            let joined = normalized.join(" ");
            let _ = guard.execute(
                "UPDATE clipboard_items_fts SET tags = ?1 WHERE item_id = ?2",
                params![joined, id],
            );
        }
        if let Some(notes_text) = notes {
            let trimmed = notes_text.trim();
            let val = if trimmed.is_empty() {
                None
            } else {
                Some(trimmed.to_string())
            };
            guard
                .execute(
                    "UPDATE clipboard_items SET notes = ?1 WHERE id = ?2",
                    params![val, id],
                )
                .map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))?;
        }
        Ok(())
    }

    pub fn update_item_text_content(
        &self,
        id: &str,
        new_text: &str,
        content_kind: ContentKind,
        preview_text: &str,
        now_ms: i64,
    ) -> AppResult<()> {
        if let Ok(mut ram) = self.session_only.lock() {
            if let Some(d) = ram.get_mut(id) {
                d.plain_text = Some(new_text.to_string());
                d.summary.preview_text = preview_text.to_string();
                d.summary.updated_at_ms = now_ms;
                d.summary.byte_len = new_text.len();
                d.summary.char_count = new_text.chars().count();
                d.summary.line_count = new_text.lines().count().max(1);
                return Ok(());
            }
        }

        let mut hasher = Sha256::new();
        hasher.update(new_text.as_bytes());
        let new_hash: String = hasher
            .finalize()
            .iter()
            .map(|b| format!("{b:02x}"))
            .collect();

        let guard = self
            .conn
            .lock()
            .map_err(|_| AppError::new(ErrorCode::InternalError))?;
        let is_enc: bool = guard
            .query_row(
                "SELECT is_encrypted FROM clipboard_items WHERE id = ?1",
                params![id],
                |r| Ok(r.get::<_, i32>(0)? != 0),
            )
            .optional()
            .map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))?
            .unwrap_or(false);

        let stored_text = if is_enc {
            self.vault.encrypt_text(new_text)?
        } else {
            new_text.to_string()
        };

        guard
            .execute(
                "UPDATE clipboard_items
                 SET plain_text = ?1,
                     content_kind = ?2,
                     preview_text = ?3,
                     byte_len = ?4,
                     char_count = ?5,
                     line_count = ?6,
                     content_hash = ?7,
                     updated_at_ms = ?8,
                     has_plain_text = 1
                 WHERE id = ?9",
                params![
                    stored_text,
                    kind_to_str(content_kind),
                    preview_text,
                    new_text.len() as i64,
                    new_text.chars().count() as i64,
                    new_text.lines().count().max(1) as i64,
                    new_hash,
                    now_ms,
                    id,
                ],
            )
            .map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))?;

        if !is_enc {
            let fts_plain: String = new_text.chars().take(16_384).collect();
            let _ = guard.execute(
                "UPDATE clipboard_items_fts SET preview_text = ?1, plain_text = ?2 WHERE item_id = ?3",
                params![preview_text, fts_plain, id],
            );
        }
        Ok(())
    }

    pub fn record_item_paste(&self, id: &str, now_ms: i64) -> AppResult<()> {
        if let Ok(mut ram) = self.session_only.lock() {
            if let Some(d) = ram.get_mut(id) {
                d.summary.paste_count = d.summary.paste_count.saturating_add(1);
                d.summary.last_used_at_ms = now_ms;
                return Ok(());
            }
        }
        let guard = self
            .conn
            .lock()
            .map_err(|_| AppError::new(ErrorCode::InternalError))?;
        guard
            .execute(
                "UPDATE clipboard_items SET paste_count = paste_count + 1, last_used_at_ms = ?1 WHERE id = ?2",
                params![now_ms, id],
            )
            .map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))?;
        Self::record_daily_stat(&guard, now_ms, false, true)?;
        Ok(())
    }

    pub fn soft_delete_items(&self, ids: &[String], now_ms: i64) -> AppResult<()> {
        if ids.is_empty() {
            return Ok(());
        }
        if let Ok(mut ram) = self.session_only.lock() {
            for id in ids {
                ram.remove(id);
            }
        }
        let guard = self
            .conn
            .lock()
            .map_err(|_| AppError::new(ErrorCode::InternalError))?;
        for id in ids {
            let is_sensitive: Option<bool> = guard
                .query_row(
                    "SELECT is_sensitive FROM clipboard_items WHERE id = ?1",
                    params![id],
                    |r| Ok(r.get::<_, i32>(0)? != 0),
                )
                .optional()
                .map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))?;

            if is_sensitive == Some(true) {
                // Sensitive items bypass trash and get permanently wiped immediately.
                self.permanent_delete_single(&guard, id)?;
            } else {
                guard
                    .execute(
                        "UPDATE clipboard_items SET is_deleted = 1, deleted_at_ms = ?1, is_pinned = 0 WHERE id = ?2",
                        params![now_ms, id],
                    )
                    .map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))?;
            }
        }
        Ok(())
    }

    pub fn restore_items(&self, ids: &[String], now_ms: i64) -> AppResult<()> {
        let guard = self
            .conn
            .lock()
            .map_err(|_| AppError::new(ErrorCode::InternalError))?;
        for id in ids {
            guard
                .execute(
                    "UPDATE clipboard_items SET is_deleted = 0, deleted_at_ms = NULL, updated_at_ms = ?1 WHERE id = ?2",
                    params![now_ms, id],
                )
                .map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))?;
        }
        Ok(())
    }

    pub fn permanent_delete_items(&self, ids: &[String]) -> AppResult<()> {
        if let Ok(mut ram) = self.session_only.lock() {
            for id in ids {
                ram.remove(id);
            }
        }
        let guard = self
            .conn
            .lock()
            .map_err(|_| AppError::new(ErrorCode::InternalError))?;
        for id in ids {
            self.permanent_delete_single(&guard, id)?;
        }
        Ok(())
    }

    pub fn empty_trash(&self) -> AppResult<usize> {
        let guard = self
            .conn
            .lock()
            .map_err(|_| AppError::new(ErrorCode::InternalError))?;
        let mut stmt = guard
            .prepare("SELECT id FROM clipboard_items WHERE is_deleted = 1")
            .map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))?;
        let ids: Vec<String> = stmt
            .query_map([], |r| r.get::<_, String>(0))
            .map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))?
            .filter_map(Result::ok)
            .collect();
        drop(stmt);
        let count = ids.len();
        for id in ids {
            self.permanent_delete_single(&guard, &id)?;
        }
        Ok(count)
    }

    pub fn clear_session_only(&self) -> usize {
        self.session_only
            .lock()
            .map(|mut g| {
                let c = g.len();
                g.clear();
                c
            })
            .unwrap_or(0)
    }

    pub fn clear_all_history(&self, keep_favorites_and_collections: bool) -> AppResult<usize> {
        self.clear_session_only();
        let guard = self
            .conn
            .lock()
            .map_err(|_| AppError::new(ErrorCode::InternalError))?;
        let sql = if keep_favorites_and_collections {
            "SELECT id FROM clipboard_items WHERE is_favorite = 0 AND is_pinned = 0 AND collection_id IS NULL"
        } else {
            "SELECT id FROM clipboard_items"
        };
        let mut stmt = guard
            .prepare(sql)
            .map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))?;
        let ids: Vec<String> = stmt
            .query_map([], |r| r.get::<_, String>(0))
            .map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))?
            .filter_map(Result::ok)
            .collect();
        drop(stmt);
        let count = ids.len();
        for id in ids {
            self.permanent_delete_single(&guard, &id)?;
        }
        Ok(count)
    }

    /// Lightweight expiry sweep suitable for frequent background ticks (no full table/disk scan).
    pub fn delete_expired_only(&self, now_ms: i64) -> AppResult<usize> {
        let mut removed = 0usize;

        if let Ok(mut ram) = self.session_only.lock() {
            let before = ram.len();
            ram.retain(|_, v| v.summary.expires_at_ms.map(|e| e > now_ms).unwrap_or(true));
            removed += before.saturating_sub(ram.len());
        }

        let guard = self
            .conn
            .lock()
            .map_err(|_| AppError::new(ErrorCode::InternalError))?;
        let mut exp_stmt = guard
            .prepare("SELECT id FROM clipboard_items WHERE expires_at_ms IS NOT NULL AND expires_at_ms <= ?1")
            .map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))?;
        let expired_ids: Vec<String> = exp_stmt
            .query_map(params![now_ms], |r| r.get::<_, String>(0))
            .map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))?
            .filter_map(Result::ok)
            .collect();
        drop(exp_stmt);
        for id in expired_ids {
            self.permanent_delete_single(&guard, &id)?;
            removed += 1;
        }
        Ok(removed)
    }

    pub fn run_retention_and_capacity_cleanup(
        &self,
        now_ms: i64,
        max_items: usize,
        retention_days: u32,
        trash_retention_days: u32,
        max_total_mb: usize,
        auto_cleanup_enabled: bool,
    ) -> AppResult<usize> {
        let mut removed = 0usize;

        if let Ok(mut ram) = self.session_only.lock() {
            let before = ram.len();
            ram.retain(|_, v| v.summary.expires_at_ms.map(|e| e > now_ms).unwrap_or(true));
            removed += before.saturating_sub(ram.len());
        }

        let guard = self
            .conn
            .lock()
            .map_err(|_| AppError::new(ErrorCode::InternalError))?;

        // 1. Delete expired sensitive items immediately.
        let mut exp_stmt = guard
            .prepare("SELECT id FROM clipboard_items WHERE expires_at_ms IS NOT NULL AND expires_at_ms <= ?1")
            .map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))?;
        let expired_ids: Vec<String> = exp_stmt
            .query_map(params![now_ms], |r| r.get::<_, String>(0))
            .map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))?
            .filter_map(Result::ok)
            .collect();
        drop(exp_stmt);
        for id in expired_ids {
            self.permanent_delete_single(&guard, &id)?;
            removed += 1;
        }

        // 2. Purge expired trash items.
        if trash_retention_days > 0 {
            let trash_cutoff = now_ms - i64::from(trash_retention_days) * 86_400_000;
            let mut tr_stmt = guard
                .prepare("SELECT id FROM clipboard_items WHERE is_deleted = 1 AND deleted_at_ms IS NOT NULL AND deleted_at_ms < ?1")
                .map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))?;
            let old_trash: Vec<String> = tr_stmt
                .query_map(params![trash_cutoff], |r| r.get::<_, String>(0))
                .map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))?
                .filter_map(Result::ok)
                .collect();
            drop(tr_stmt);
            for id in old_trash {
                self.permanent_delete_single(&guard, &id)?;
                removed += 1;
            }
        }

        if !auto_cleanup_enabled {
            return Ok(removed);
        }

        // 3. Age-based cleanup preserving favorites, pinned, and collection items.
        if retention_days > 0 {
            let age_cutoff = now_ms - i64::from(retention_days) * 86_400_000;
            let mut age_stmt = guard
                .prepare(
                    "SELECT id FROM clipboard_items
                     WHERE is_deleted = 0 AND is_favorite = 0 AND is_pinned = 0 AND collection_id IS NULL
                       AND updated_at_ms < ?1",
                )
                .map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))?;
            let stale_ids: Vec<String> = age_stmt
                .query_map(params![age_cutoff], |r| r.get::<_, String>(0))
                .map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))?
                .filter_map(Result::ok)
                .collect();
            drop(age_stmt);
            for id in stale_ids {
                self.permanent_delete_single(&guard, &id)?;
                removed += 1;
            }
        }

        // 4. Item count limit preserving favorites, pinned, and collections.
        let unpinned_count: i64 = guard
            .query_row(
                "SELECT COUNT(*) FROM clipboard_items WHERE is_deleted = 0 AND is_favorite = 0 AND is_pinned = 0 AND collection_id IS NULL",
                [],
                |r| r.get(0),
            )
            .unwrap_or(0);
        if max_items > 0 && unpinned_count as usize > max_items {
            let excess = (unpinned_count as usize) - max_items;
            let mut cap_stmt = guard
                .prepare(
                    "SELECT id FROM clipboard_items
                     WHERE is_deleted = 0 AND is_favorite = 0 AND is_pinned = 0 AND collection_id IS NULL
                     ORDER BY updated_at_ms ASC LIMIT ?1",
                )
                .map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))?;
            let old_ids: Vec<String> = cap_stmt
                .query_map(params![excess as i64], |r| r.get::<_, String>(0))
                .map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))?
                .filter_map(Result::ok)
                .collect();
            drop(cap_stmt);
            for id in old_ids {
                self.permanent_delete_single(&guard, &id)?;
                removed += 1;
            }
        }

        // 5. Image storage cap cleanup if configured (decrement freed bytes incrementally).
        let max_bytes = (max_total_mb as u64).saturating_mul(1024 * 1024);
        if max_bytes > 0 {
            let mut used = dir_size_bytes(&self.images_dir) + dir_size_bytes(&self.thumbs_dir);
            if used > max_bytes {
                let mut img_stmt = guard
                    .prepare(
                        "SELECT id FROM clipboard_items
                         WHERE has_image = 1 AND is_favorite = 0 AND is_pinned = 0 AND collection_id IS NULL
                         ORDER BY updated_at_ms ASC LIMIT 128",
                    )
                    .map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))?;
                let img_ids: Vec<String> = img_stmt
                    .query_map([], |r| r.get::<_, String>(0))
                    .map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))?
                    .filter_map(Result::ok)
                    .collect();
                drop(img_stmt);
                for id in img_ids {
                    if used <= max_bytes {
                        break;
                    }
                    let freed = self.permanent_delete_single(&guard, &id)?;
                    removed += 1;
                    used = used.saturating_sub(freed);
                }
            }
        }

        Ok(removed)
    }

    fn permanent_delete_single(&self, conn: &Connection, id: &str) -> AppResult<u64> {
        let paths: Option<(Option<String>, Option<String>)> = conn
            .query_row(
                "SELECT image_rel_path, thumb_rel_path FROM clipboard_items WHERE id = ?1",
                params![id],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .optional()
            .map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))?;

        conn.execute("DELETE FROM clipboard_items WHERE id = ?1", params![id])
            .map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))?;
        let _ = conn.execute(
            "DELETE FROM clipboard_items_fts WHERE item_id = ?1",
            params![id],
        );

        let mut freed_bytes = 0u64;
        if let Some((img_rel, thumb_rel)) = paths {
            for rel in [img_rel, thumb_rel].into_iter().flatten() {
                let ref_count: i64 = conn
                    .query_row(
                        "SELECT COUNT(*) FROM clipboard_items WHERE image_rel_path = ?1 OR thumb_rel_path = ?1",
                        params![rel],
                        |r| r.get(0),
                    )
                    .unwrap_or(0);
                if ref_count == 0 {
                    let full_path = self.data_dir.join(&rel);
                    if let Ok(meta) = fs::metadata(&full_path) {
                        freed_bytes = freed_bytes.saturating_add(meta.len());
                    }
                    let _ = fs::remove_file(full_path);
                    if let Ok(mut cache) = self.thumb_cache.lock() {
                        cache.remove(&rel);
                    }
                }
            }
        }
        Ok(freed_bytes)
    }

    // Collections CRUD
    pub fn list_collections(&self) -> AppResult<Vec<CollectionDto>> {
        let guard = self
            .conn
            .lock()
            .map_err(|_| AppError::new(ErrorCode::InternalError))?;
        let mut stmt = guard
            .prepare(
                "SELECT c.id, c.name, c.description, c.color, c.icon, c.created_at_ms, c.updated_at_ms,
                        (SELECT COUNT(*) FROM clipboard_items i WHERE i.collection_id = c.id AND i.is_deleted = 0)
                 FROM clipboard_collections c
                 ORDER BY c.updated_at_ms DESC",
            )
            .map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))?;
        let rows = stmt
            .query_map([], |r| {
                Ok(CollectionDto {
                    id: r.get(0)?,
                    name: r.get(1)?,
                    description: r.get(2)?,
                    color: r.get(3)?,
                    icon: r.get(4)?,
                    created_at_ms: r.get(5)?,
                    updated_at_ms: r.get(6)?,
                    item_count: r.get::<_, i64>(7)?.max(0) as usize,
                })
            })
            .map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))?;
        Ok(rows.filter_map(Result::ok).collect())
    }

    pub fn save_collection(
        &self,
        req: SaveCollectionRequest,
        now_ms: i64,
    ) -> AppResult<CollectionDto> {
        let name = req.name.trim();
        if name.is_empty() || name.len() > 80 {
            return Err(AppError::new(ErrorCode::InvalidArgument));
        }
        let id = req
            .id
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(generate_uuid_v4);
        let guard = self
            .conn
            .lock()
            .map_err(|_| AppError::new(ErrorCode::InternalError))?;
        let existing_created: Option<i64> = guard
            .query_row(
                "SELECT created_at_ms FROM clipboard_collections WHERE id = ?1",
                params![id],
                |r| r.get(0),
            )
            .optional()
            .map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))?;
        let created_at = existing_created.unwrap_or(now_ms);
        guard
            .execute(
                "INSERT INTO clipboard_collections (id, name, description, color, icon, created_at_ms, updated_at_ms)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
                 ON CONFLICT(id) DO UPDATE SET
                   name = excluded.name,
                   description = excluded.description,
                   color = excluded.color,
                   icon = excluded.icon,
                   updated_at_ms = excluded.updated_at_ms",
                params![id, name, req.description, req.color, req.icon, created_at, now_ms],
            )
            .map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))?;
        let count: i64 = guard
            .query_row(
                "SELECT COUNT(*) FROM clipboard_items WHERE collection_id = ?1 AND is_deleted = 0",
                params![id],
                |r| r.get(0),
            )
            .unwrap_or(0);
        Ok(CollectionDto {
            id,
            name: name.to_string(),
            description: req.description,
            color: req.color,
            icon: req.icon,
            item_count: count.max(0) as usize,
            created_at_ms: created_at,
            updated_at_ms: now_ms,
        })
    }

    pub fn delete_collection(&self, id: &str, delete_items: bool, now_ms: i64) -> AppResult<()> {
        let guard = self
            .conn
            .lock()
            .map_err(|_| AppError::new(ErrorCode::InternalError))?;
        if delete_items {
            guard
                .execute(
                    "UPDATE clipboard_items SET is_deleted = 1, deleted_at_ms = ?1, collection_id = NULL WHERE collection_id = ?2",
                    params![now_ms, id],
                )
                .map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))?;
        } else {
            guard
                .execute(
                    "UPDATE clipboard_items SET collection_id = NULL WHERE collection_id = ?1",
                    params![id],
                )
                .map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))?;
        }
        guard
            .execute(
                "DELETE FROM clipboard_collections WHERE id = ?1",
                params![id],
            )
            .map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))?;
        Ok(())
    }

    // Tags
    pub fn list_tags(&self) -> AppResult<Vec<TagDto>> {
        let guard = self
            .conn
            .lock()
            .map_err(|_| AppError::new(ErrorCode::InternalError))?;
        let mut stmt = guard
            .prepare(
                "SELECT t.tag_name, COUNT(*) as cnt
                 FROM clipboard_item_tags t
                 JOIN clipboard_items i ON i.id = t.item_id
                 WHERE i.is_deleted = 0
                 GROUP BY t.tag_name
                 ORDER BY cnt DESC, t.tag_name ASC",
            )
            .map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))?;
        let rows = stmt
            .query_map([], |r| {
                Ok(TagDto {
                    name: r.get(0)?,
                    item_count: r.get::<_, i64>(1)?.max(0) as usize,
                })
            })
            .map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))?;
        Ok(rows.filter_map(Result::ok).collect())
    }

    // Snippets CRUD
    pub fn list_snippets(&self) -> AppResult<Vec<SnippetDto>> {
        let guard = self
            .conn
            .lock()
            .map_err(|_| AppError::new(ErrorCode::InternalError))?;
        let mut stmt = guard
            .prepare(
                "SELECT id, title, description, group_name, language, content, tags_json, variables_json, use_count, is_pinned, created_at_ms, updated_at_ms
                 FROM clipboard_snippets
                 ORDER BY is_pinned DESC, updated_at_ms DESC",
            )
            .map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))?;
        let rows = stmt
            .query_map([], |r| {
                let tags_json: String = r.get(6)?;
                let vars_json: String = r.get(7)?;
                Ok(SnippetDto {
                    id: r.get(0)?,
                    title: r.get(1)?,
                    description: r.get(2)?,
                    group_name: r.get(3)?,
                    language: r.get(4)?,
                    content: r.get(5)?,
                    tags: serde_json::from_str(&tags_json).unwrap_or_default(),
                    variables: serde_json::from_str(&vars_json).unwrap_or_default(),
                    use_count: r.get::<_, i64>(8)?.max(0) as u32,
                    is_pinned: r.get::<_, i32>(9)? != 0,
                    created_at_ms: r.get(10)?,
                    updated_at_ms: r.get(11)?,
                })
            })
            .map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))?;
        Ok(rows.filter_map(Result::ok).collect())
    }

    pub fn save_snippet(&self, req: SaveSnippetRequest, now_ms: i64) -> AppResult<SnippetDto> {
        let title = req.title.trim();
        if title.is_empty() || req.content.is_empty() {
            return Err(AppError::new(ErrorCode::InvalidArgument));
        }
        let id = req
            .id
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(generate_uuid_v4);
        let group_name = if req.group_name.trim().is_empty() {
            "General".to_string()
        } else {
            req.group_name.trim().to_string()
        };
        let language = if req.language.trim().is_empty() {
            "text".to_string()
        } else {
            req.language.trim().to_string()
        };
        let variables = extract_template_variables(&req.content);
        let tags_json = serde_json::to_string(&req.tags).unwrap_or_else(|_| "[]".into());
        let vars_json = serde_json::to_string(&variables).unwrap_or_else(|_| "[]".into());

        let guard = self
            .conn
            .lock()
            .map_err(|_| AppError::new(ErrorCode::InternalError))?;
        let existing: Option<(i64, i64)> = guard
            .query_row(
                "SELECT use_count, created_at_ms FROM clipboard_snippets WHERE id = ?1",
                params![id],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .optional()
            .map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))?;
        let (use_count, created_at) = existing.unwrap_or((0, now_ms));

        guard
            .execute(
                "INSERT INTO clipboard_snippets (id, title, description, group_name, language, content, tags_json, variables_json, use_count, is_pinned, created_at_ms, updated_at_ms)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)
                 ON CONFLICT(id) DO UPDATE SET
                   title = excluded.title,
                   description = excluded.description,
                   group_name = excluded.group_name,
                   language = excluded.language,
                   content = excluded.content,
                   tags_json = excluded.tags_json,
                   variables_json = excluded.variables_json,
                   is_pinned = excluded.is_pinned,
                   updated_at_ms = excluded.updated_at_ms",
                params![
                    id,
                    title,
                    req.description,
                    group_name,
                    language,
                    req.content,
                    tags_json,
                    vars_json,
                    use_count,
                    i32::from(req.is_pinned),
                    created_at,
                    now_ms,
                ],
            )
            .map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))?;

        Ok(SnippetDto {
            id,
            title: title.to_string(),
            description: req.description,
            group_name,
            language,
            content: req.content,
            tags: req.tags,
            variables,
            use_count: use_count.max(0) as u32,
            is_pinned: req.is_pinned,
            created_at_ms: created_at,
            updated_at_ms: now_ms,
        })
    }

    pub fn delete_snippet(&self, id: &str) -> AppResult<()> {
        let guard = self
            .conn
            .lock()
            .map_err(|_| AppError::new(ErrorCode::InternalError))?;
        guard
            .execute("DELETE FROM clipboard_snippets WHERE id = ?1", params![id])
            .map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))?;
        Ok(())
    }

    pub fn get_snippet_and_bump(&self, id: &str, now_ms: i64) -> AppResult<Option<SnippetDto>> {
        let guard = self
            .conn
            .lock()
            .map_err(|_| AppError::new(ErrorCode::InternalError))?;
        guard
            .execute(
                "UPDATE clipboard_snippets SET use_count = use_count + 1, updated_at_ms = ?1 WHERE id = ?2",
                params![now_ms, id],
            )
            .map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))?;
        let snippet = guard
            .query_row(
                "SELECT id, title, description, group_name, language, content, tags_json, variables_json, use_count, is_pinned, created_at_ms, updated_at_ms
                 FROM clipboard_snippets WHERE id = ?1",
                params![id],
                |r| {
                    let tags_json: String = r.get(6)?;
                    let vars_json: String = r.get(7)?;
                    Ok(SnippetDto {
                        id: r.get(0)?,
                        title: r.get(1)?,
                        description: r.get(2)?,
                        group_name: r.get(3)?,
                        language: r.get(4)?,
                        content: r.get(5)?,
                        tags: serde_json::from_str(&tags_json).unwrap_or_default(),
                        variables: serde_json::from_str(&vars_json).unwrap_or_default(),
                        use_count: r.get::<_, i64>(8)?.max(0) as u32,
                        is_pinned: r.get::<_, i32>(9)? != 0,
                        created_at_ms: r.get(10)?,
                        updated_at_ms: r.get(11)?,
                    })
                },
            )
            .optional()
            .map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))?;
        Ok(snippet)
    }

    /// Lightweight aggregate counts for status snapshots and tray refreshes (zero disk scanning).
    pub fn stats_counts(&self) -> AppResult<ClipboardStatusCounts> {
        let ram_count = self.session_only.lock().map(|g| g.len()).unwrap_or(0);
        let guard = self
            .conn
            .lock()
            .map_err(|_| AppError::new(ErrorCode::InternalError))?;
        let (total_db, active_db, favorite_items, pinned_items, trash_items): (
            i64,
            i64,
            i64,
            i64,
            i64,
        ) = guard
            .query_row(
                "SELECT
                    COUNT(*),
                    COALESCE(SUM(CASE WHEN is_deleted = 0 THEN 1 ELSE 0 END), 0),
                    COALESCE(SUM(CASE WHEN is_deleted = 0 AND is_favorite = 1 THEN 1 ELSE 0 END), 0),
                    COALESCE(SUM(CASE WHEN is_deleted = 0 AND is_pinned = 1 THEN 1 ELSE 0 END), 0),
                    COALESCE(SUM(CASE WHEN is_deleted = 1 THEN 1 ELSE 0 END), 0)
                 FROM clipboard_items",
                [],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?)),
            )
            .unwrap_or((0, 0, 0, 0, 0));
        let snippet_count: i64 = guard
            .query_row("SELECT COUNT(*) FROM clipboard_snippets", [], |r| r.get(0))
            .unwrap_or(0);
        Ok(ClipboardStatusCounts {
            total_items: (total_db.max(0) as usize) + ram_count,
            active_items: (active_db.max(0) as usize) + ram_count,
            favorite_items: favorite_items.max(0) as usize,
            pinned_items: pinned_items.max(0) as usize,
            trash_items: trash_items.max(0) as usize,
            snippet_count: snippet_count.max(0) as usize,
        })
    }

    pub fn stats_summary(&self) -> AppResult<ClipboardStatsDto> {
        let ram_count = self.session_only.lock().map(|g| g.len()).unwrap_or(0);
        let guard = self
            .conn
            .lock()
            .map_err(|_| AppError::new(ErrorCode::InternalError))?;

        let (
            total_db,
            active_db,
            favorite_items,
            pinned_items,
            trash_items,
            image_count,
            total_copies,
            total_pastes,
        ): (i64, i64, i64, i64, i64, i64, i64, i64) = guard
            .query_row(
                "SELECT
                    COUNT(*),
                    COALESCE(SUM(CASE WHEN is_deleted = 0 THEN 1 ELSE 0 END), 0),
                    COALESCE(SUM(CASE WHEN is_deleted = 0 AND is_favorite = 1 THEN 1 ELSE 0 END), 0),
                    COALESCE(SUM(CASE WHEN is_deleted = 0 AND is_pinned = 1 THEN 1 ELSE 0 END), 0),
                    COALESCE(SUM(CASE WHEN is_deleted = 1 THEN 1 ELSE 0 END), 0),
                    COALESCE(SUM(CASE WHEN is_deleted = 0 AND has_image = 1 THEN 1 ELSE 0 END), 0),
                    COALESCE(SUM(copy_count), 0),
                    COALESCE(SUM(paste_count), 0)
                 FROM clipboard_items",
                [],
                |r| {
                    Ok((
                        r.get(0)?,
                        r.get(1)?,
                        r.get(2)?,
                        r.get(3)?,
                        r.get(4)?,
                        r.get(5)?,
                        r.get(6)?,
                        r.get(7)?,
                    ))
                },
            )
            .unwrap_or((0, 0, 0, 0, 0, 0, 0, 0));
        let snippet_count: i64 = guard
            .query_row("SELECT COUNT(*) FROM clipboard_snippets", [], |r| r.get(0))
            .unwrap_or(0);
        let collection_count: i64 = guard
            .query_row("SELECT COUNT(*) FROM clipboard_collections", [], |r| {
                r.get(0)
            })
            .unwrap_or(0);

        let mut daily_stmt = guard
            .prepare(
                "SELECT day, copies, pastes FROM clipboard_daily_stats ORDER BY day DESC LIMIT 14",
            )
            .map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))?;
        let mut daily_activity: Vec<ClipboardDailyCountDto> = daily_stmt
            .query_map([], |r| {
                Ok(ClipboardDailyCountDto {
                    day: r.get(0)?,
                    copies: r.get::<_, i64>(1)?.max(0) as u32,
                    pastes: r.get::<_, i64>(2)?.max(0) as u32,
                })
            })
            .map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))?
            .filter_map(Result::ok)
            .collect();
        daily_activity.reverse();

        let mut kind_stmt = guard
            .prepare(
                "SELECT content_kind, COUNT(*) as cnt
                 FROM clipboard_items WHERE is_deleted = 0
                 GROUP BY content_kind ORDER BY cnt DESC",
            )
            .map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))?;
        let by_kind: Vec<ClipboardKindCountDto> = kind_stmt
            .query_map([], |r| {
                let k: String = r.get(0)?;
                Ok(ClipboardKindCountDto {
                    content_kind: str_to_kind(&k),
                    count: r.get::<_, i64>(1)?.max(0) as usize,
                })
            })
            .map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))?
            .filter_map(Result::ok)
            .collect();

        let mut app_stmt = guard
            .prepare(
                "SELECT COALESCE(source_app_name, 'Unknown') as app, COUNT(*) as cnt
                 FROM clipboard_items WHERE is_deleted = 0
                 GROUP BY app ORDER BY cnt DESC LIMIT 10",
            )
            .map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))?;
        let top_source_apps: Vec<ClipboardAppCountDto> = app_stmt
            .query_map([], |r| {
                Ok(ClipboardAppCountDto {
                    app_name: r.get(0)?,
                    count: r.get::<_, i64>(1)?.max(0) as usize,
                })
            })
            .map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))?
            .filter_map(Result::ok)
            .collect();

        let db_size_bytes = fs::metadata(&self.db_path).map(|m| m.len()).unwrap_or(0);
        let image_storage_bytes =
            dir_size_bytes(&self.images_dir) + dir_size_bytes(&self.thumbs_dir);

        Ok(ClipboardStatsDto {
            total_items: (total_db.max(0) as usize) + ram_count,
            active_items: (active_db.max(0) as usize) + ram_count,
            favorite_items: favorite_items.max(0) as usize,
            pinned_items: pinned_items.max(0) as usize,
            trash_items: trash_items.max(0) as usize,
            image_count: image_count.max(0) as usize,
            snippet_count: snippet_count.max(0) as usize,
            collection_count: collection_count.max(0) as usize,
            db_size_bytes,
            image_storage_bytes,
            total_copies_recorded: total_copies.max(0) as u64,
            total_pastes_recorded: total_pastes.max(0) as u64,
            daily_activity,
            by_kind,
            top_source_apps,
        })
    }

    pub fn export_to_path(
        &self,
        dest_path: &Path,
        req: &ExportClipboardRequest,
        now_ms: i64,
    ) -> AppResult<usize> {
        let format = req.format.as_str();
        let item_ids = req.item_ids.as_deref();
        let include_sensitive = req.include_sensitive;
        let sanitize_csv = req.sanitize_csv_formulas;
        let passphrase = req.passphrase.as_deref();
        let collections = self.list_collections()?;
        let snippets = self.list_snippets()?;
        let mut list = self.list_items(&ClipboardListQuery {
            scope: Some("all".to_string()),
            limit: Some(500),
            ..Default::default()
        })?;
        if let Some(filter_ids) = item_ids {
            list.items.retain(|it| filter_ids.contains(&it.id));
        }

        let mut records = Vec::new();
        for summary in &list.items {
            if summary.is_sensitive && !include_sensitive {
                continue;
            }
            let Some(detail) = self.get_item_detail(&summary.id, include_sensitive)? else {
                continue;
            };
            records.push(ExportItemRecord {
                id: summary.id.clone(),
                created_at_ms: summary.created_at_ms,
                updated_at_ms: summary.updated_at_ms,
                last_used_at_ms: summary.last_used_at_ms,
                copy_count: summary.copy_count,
                paste_count: summary.paste_count,
                content_kind: summary.content_kind,
                preview_text: summary.preview_text.clone(),
                search_hint: summary.search_hint.clone(),
                plain_text: detail.plain_text,
                html_fragment: detail.html_fragment,
                html_raw: detail.html_raw,
                html_source_url: detail.html_source_url,
                rtf_raw: detail.rtf_raw,
                rtf_plain_text: detail.rtf_plain_text,
                file_paths: detail.files.into_iter().map(|f| f.path).collect(),
                formats: detail.formats,
                source_app_name: summary.source_app_name.clone(),
                is_favorite: summary.is_favorite,
                is_pinned: summary.is_pinned,
                collection_id: summary.collection_id.clone(),
                tags: summary.tags.clone(),
                notes: detail.notes,
                content_hash: summary.content_hash.clone(),
            });
        }

        let exported_count = records.len();
        let bundle = ExportBundle {
            schema_version: 1,
            exported_at_ms: now_ms,
            items: records,
            collections,
            snippets,
        };

        if let Some(parent) = dest_path.parent() {
            fs::create_dir_all(parent).map_err(|e| AppError::internal().with_source(e))?;
        }

        match format {
            "json" => {
                let json = serde_json::to_string_pretty(&bundle)
                    .map_err(|_| AppError::new(ErrorCode::InternalError))?;
                fs::write(dest_path, json)
                    .map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))?;
            }
            "txt" => {
                let mut text = String::new();
                for rec in &bundle.items {
                    text.push_str(&format!(
                        "--- [{}] ({:?}) ---\n{}\n\n",
                        rec.id,
                        rec.content_kind,
                        rec.plain_text.as_deref().unwrap_or(&rec.preview_text)
                    ));
                }
                fs::write(dest_path, text)
                    .map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))?;
            }
            "csv" => {
                let mut csv = String::from("id,kind,sourceApp,createdAtMs,isFavorite,content\n");
                for rec in &bundle.items {
                    let body = rec.plain_text.as_deref().unwrap_or(&rec.preview_text);
                    let safe_body = if sanitize_csv {
                        sanitize_csv_cell(body)
                    } else {
                        body.to_string()
                    };
                    csv.push_str(&format!(
                        "{},{:?},{},{},{},{}\n",
                        csv_escape(&rec.id),
                        rec.content_kind,
                        csv_escape(rec.source_app_name.as_deref().unwrap_or("")),
                        rec.created_at_ms,
                        rec.is_favorite,
                        csv_escape(&safe_body),
                    ));
                }
                fs::write(dest_path, csv)
                    .map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))?;
            }
            "zip" => {
                let json = serde_json::to_vec_pretty(&bundle)
                    .map_err(|_| AppError::new(ErrorCode::InternalError))?;
                let file = fs::File::create(dest_path)
                    .map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))?;
                let mut writer = zip::ZipWriter::new(file);
                let opts = zip::write::SimpleFileOptions::default()
                    .compression_method(zip::CompressionMethod::Deflated);
                writer
                    .start_file("clipboard-backup.json", opts)
                    .map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))?;
                writer
                    .write_all(&json)
                    .map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))?;
                writer
                    .finish()
                    .map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))?;
            }
            "encrypted" => {
                let pass = passphrase
                    .map(str::trim)
                    .filter(|s| s.len() >= 4)
                    .ok_or_else(|| {
                        AppError::new(ErrorCode::InvalidArgument)
                            .with_message_key("clipboard:errors.passphraseRequired")
                    })?;
                let json = serde_json::to_vec(&bundle)
                    .map_err(|_| AppError::new(ErrorCode::InternalError))?;
                let mut salt = [0u8; 16];
                let mut nonce_bytes = [0u8; 12];
                rand::thread_rng().fill_bytes(&mut salt);
                rand::thread_rng().fill_bytes(&mut nonce_bytes);
                let key = derive_key_argon2(pass, &salt)?;
                let cipher = Aes256Gcm::new_from_slice(&key)
                    .map_err(|_| AppError::new(ErrorCode::InternalError))?;
                let ciphertext = cipher
                    .encrypt(Nonce::from_slice(&nonce_bytes), json.as_slice())
                    .map_err(|_| AppError::new(ErrorCode::InternalError))?;
                let mut out = Vec::with_capacity(8 + 16 + 12 + ciphertext.len());
                out.extend_from_slice(ENCRYPTED_BUNDLE_MAGIC);
                out.extend_from_slice(&salt);
                out.extend_from_slice(&nonce_bytes);
                out.extend_from_slice(&ciphertext);
                fs::write(dest_path, out)
                    .map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))?;
            }
            _ => return Err(AppError::new(ErrorCode::InvalidArgument)),
        }

        Ok(exported_count)
    }

    pub fn preview_import(
        &self,
        path: &Path,
        passphrase: Option<&str>,
    ) -> AppResult<ImportPreviewResponse> {
        let meta =
            fs::metadata(path).map_err(|e| AppError::new(ErrorCode::NotFound).with_source(e))?;
        if meta.len() > MAX_IMPORT_FILE_BYTES {
            return Err(AppError::new(ErrorCode::InvalidArgument)
                .with_message_key("clipboard:errors.inputTooLarge"));
        }
        let (fmt, encrypted, bundle) = Self::read_import_bundle(path, passphrase)?;
        Ok(ImportPreviewResponse {
            format: fmt,
            encrypted,
            item_count: bundle.items.len(),
            collection_count: bundle.collections.len(),
            snippet_count: bundle.snippets.len(),
            valid: true,
            warnings: Vec::new(),
        })
    }

    pub fn commit_import(
        &self,
        req: &ImportCommitRequest,
        now_ms: i64,
    ) -> AppResult<ImportCommitResponse> {
        let path = Path::new(&req.path);
        let (_fmt, _encrypted, bundle) = Self::read_import_bundle(path, req.passphrase.as_deref())?;

        let mut imported_collections = 0usize;
        for col in bundle.collections {
            let _ = self.save_collection(
                SaveCollectionRequest {
                    id: Some(col.id),
                    name: col.name,
                    description: col.description,
                    color: col.color,
                    icon: col.icon,
                },
                now_ms,
            )?;
            imported_collections += 1;
        }

        let mut imported_snippets = 0usize;
        for snip in bundle.snippets {
            let _ = self.save_snippet(
                SaveSnippetRequest {
                    id: Some(snip.id),
                    title: snip.title,
                    description: snip.description,
                    group_name: snip.group_name,
                    language: snip.language,
                    content: snip.content,
                    tags: snip.tags,
                    is_pinned: snip.is_pinned,
                },
                now_ms,
            )?;
            imported_snippets += 1;
        }

        let mut imported_items = 0usize;
        let mut skipped_items = 0usize;

        for rec in bundle.items {
            let existing = self.find_active_by_hash(&rec.content_hash);
            if let Some(ref existing_id) = existing {
                match req.conflict_strategy.as_str() {
                    "skip" => {
                        skipped_items += 1;
                        continue;
                    }
                    "overwrite" => {
                        self.permanent_delete_items(std::slice::from_ref(existing_id))?;
                    }
                    _ => {} // keep_both -> allocate fresh id below
                }
            }

            let new_id = if req.conflict_strategy == "keep_both" && existing.is_some() {
                generate_uuid_v4()
            } else {
                rec.id.clone()
            };

            let (plain_byte_len, plain_char_count, plain_line_count) = {
                let plain_ref = rec.plain_text.as_deref().unwrap_or(&rec.preview_text);
                (
                    plain_ref.len(),
                    plain_ref.chars().count(),
                    plain_ref.lines().count().max(1),
                )
            };
            let inserted = self.insert_captured_item(NewCapturedItem {
                id: new_id.clone(),
                now_ms: rec.updated_at_ms.max(1),
                content_kind: rec.content_kind,
                preview_text: rec.preview_text,
                search_hint: rec.search_hint,
                byte_len: plain_byte_len,
                char_count: plain_char_count,
                line_count: plain_line_count,
                has_plain_text: rec.plain_text.is_some(),
                has_html: rec.html_raw.is_some(),
                has_rtf: rec.rtf_raw.is_some(),
                has_image: false,
                has_files: !rec.file_paths.is_empty(),
                image_width: None,
                image_height: None,
                image_png_bytes: None,
                file_paths: rec.file_paths,
                formats: rec.formats,
                source_app_name: rec.source_app_name,
                source_app_exe: None,
                is_sensitive: false,
                sensitive_kind: None,
                is_encrypted: false,
                is_session_only: false,
                expires_at_ms: None,
                content_hash: rec.content_hash,
                plain_text: rec.plain_text,
                html_fragment: rec.html_fragment,
                html_raw: rec.html_raw,
                html_source_url: rec.html_source_url,
                rtf_raw: rec.rtf_raw,
                rtf_plain_text: rec.rtf_plain_text,
                extra_metadata: serde_json::json!({ "importedAtMs": now_ms }),
            })?;

            self.update_item_flags(
                std::slice::from_ref(&inserted.id),
                Some(rec.is_favorite),
                Some(rec.is_pinned),
                rec.collection_id.is_some(),
                rec.collection_id.as_deref(),
            )?;
            self.update_item_tags_and_notes(&inserted.id, Some(rec.tags), rec.notes)?;
            imported_items += 1;
        }

        Ok(ImportCommitResponse {
            imported_items,
            skipped_items,
            imported_collections,
            imported_snippets,
        })
    }

    fn read_import_bundle(
        path: &Path,
        passphrase: Option<&str>,
    ) -> AppResult<(String, bool, ExportBundle)> {
        let bytes =
            fs::read(path).map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))?;
        if bytes.starts_with(ENCRYPTED_BUNDLE_MAGIC) {
            if bytes.len() <= 36 {
                return Err(AppError::new(ErrorCode::InvalidArgument));
            }
            let pass = passphrase
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .ok_or_else(|| {
                    AppError::new(ErrorCode::InvalidArgument)
                        .with_message_key("clipboard:errors.passphraseRequired")
                })?;
            let salt = &bytes[8..24];
            let nonce = &bytes[24..36];
            let cipher_bytes = &bytes[36..];
            let key = derive_key_argon2(pass, salt)?;
            let cipher = Aes256Gcm::new_from_slice(&key)
                .map_err(|_| AppError::new(ErrorCode::InternalError))?;
            let plain = cipher
                .decrypt(Nonce::from_slice(nonce), cipher_bytes)
                .map_err(|_| {
                    AppError::new(ErrorCode::PermissionDenied)
                        .with_message_key("clipboard:errors.invalidPassphrase")
                })?;
            let bundle: ExportBundle = serde_json::from_slice(&plain)
                .map_err(|_| AppError::new(ErrorCode::InvalidArgument))?;
            return Ok(("encrypted".to_string(), true, bundle));
        }

        if path
            .extension()
            .and_then(|e| e.to_str())
            .map(|e| e.eq_ignore_ascii_case("zip"))
            .unwrap_or(false)
        {
            let file = fs::File::open(path)
                .map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))?;
            let mut archive = zip::ZipArchive::new(file)
                .map_err(|_| AppError::new(ErrorCode::InvalidArgument))?;
            let mut entry = archive
                .by_name("clipboard-backup.json")
                .map_err(|_| AppError::new(ErrorCode::InvalidArgument))?;
            if entry.size() > MAX_IMPORT_FILE_BYTES {
                return Err(AppError::new(ErrorCode::InvalidArgument));
            }
            let mut json_buf = Vec::new();
            entry
                .read_to_end(&mut json_buf)
                .map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))?;
            let bundle: ExportBundle = serde_json::from_slice(&json_buf)
                .map_err(|_| AppError::new(ErrorCode::InvalidArgument))?;
            return Ok(("zip".to_string(), false, bundle));
        }

        let bundle: ExportBundle = serde_json::from_slice(&bytes)
            .map_err(|_| AppError::new(ErrorCode::InvalidArgument))?;
        Ok(("json".to_string(), false, bundle))
    }

    fn load_tags_for_item(conn: &Connection, item_id: &str) -> Vec<String> {
        let Ok(mut stmt) = conn.prepare(
            "SELECT tag_name FROM clipboard_item_tags WHERE item_id = ?1 ORDER BY tag_name ASC",
        ) else {
            return Vec::new();
        };
        let Ok(rows) = stmt.query_map(params![item_id], |r| r.get::<_, String>(0)) else {
            return Vec::new();
        };
        rows.filter_map(Result::ok).collect()
    }

    fn load_tags_for_items(conn: &Connection, item_ids: &[String]) -> HashMap<String, Vec<String>> {
        let mut map: HashMap<String, Vec<String>> = HashMap::new();
        if item_ids.is_empty() {
            return map;
        }
        // Chunk by 400 to stay comfortably under SQLite's bind parameter limit.
        for chunk in item_ids.chunks(400) {
            let placeholders = (1..=chunk.len())
                .map(|i| format!("?{i}"))
                .collect::<Vec<_>>()
                .join(", ");
            let sql = format!(
                "SELECT item_id, tag_name FROM clipboard_item_tags
                 WHERE item_id IN ({placeholders})
                 ORDER BY tag_name ASC"
            );
            let Ok(mut stmt) = conn.prepare(&sql) else {
                continue;
            };
            let params_vec: Vec<rusqlite::types::Value> = chunk
                .iter()
                .map(|id| rusqlite::types::Value::Text(id.clone()))
                .collect();
            let Ok(rows) = stmt.query_map(rusqlite::params_from_iter(params_vec.iter()), |r| {
                Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?))
            }) else {
                continue;
            };
            for row in rows.flatten() {
                map.entry(row.0).or_default().push(row.1);
            }
        }
        map
    }

    fn load_png_data_url(&self, rel_path: &str) -> Option<String> {
        if let Ok(cache) = self.thumb_cache.lock() {
            if let Some(cached) = cache.get(rel_path) {
                return Some(cached.clone());
            }
        }
        let bytes = fs::read(self.data_dir.join(rel_path)).ok()?;
        let data_url = format!("data:image/png;base64,{}", BASE64.encode(bytes));
        if let Ok(mut cache) = self.thumb_cache.lock() {
            if cache.len() >= MAX_THUMB_CACHE_ENTRIES {
                cache.clear();
            }
            cache.insert(rel_path.to_string(), data_url.clone());
        }
        Some(data_url)
    }

    fn record_daily_stat(
        conn: &Connection,
        now_ms: i64,
        is_copy: bool,
        is_paste: bool,
    ) -> AppResult<()> {
        let (y, m, d, _, _, _) = unix_secs_to_utc_ymd_hms(now_ms / 1000);
        let day = format!("{y:04}-{m:02}-{d:02}");
        conn.execute(
            "INSERT INTO clipboard_daily_stats (day, copies, pastes)
             VALUES (?1, ?2, ?3)
             ON CONFLICT(day) DO UPDATE SET
               copies = copies + excluded.copies,
               pastes = pastes + excluded.pastes",
            params![day, i64::from(is_copy), i64::from(is_paste)],
        )
        .map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))?;
        Ok(())
    }
}

fn derive_key_argon2(passphrase: &str, salt: &[u8]) -> AppResult<[u8; 32]> {
    let mut out = [0u8; 32];
    Argon2::default()
        .hash_password_into(passphrase.as_bytes(), salt, &mut out)
        .map_err(|_| AppError::new(ErrorCode::InternalError))?;
    Ok(out)
}

fn file_basename(path: &str) -> String {
    Path::new(path)
        .file_name()
        .and_then(|n| n.to_str())
        .filter(|s| !s.is_empty())
        .map(ToString::to_string)
        .unwrap_or_else(|| path.to_string())
}

pub fn inspect_file_entry(path: &str) -> FileEntryStateDto {
    let p = Path::new(path);
    let name = file_basename(path);
    match fs::metadata(p) {
        Ok(meta) => FileEntryStateDto {
            path: path.to_string(),
            name,
            exists: true,
            is_dir: meta.is_dir(),
            size_bytes: if meta.is_file() {
                Some(meta.len())
            } else {
                None
            },
        },
        Err(_) => FileEntryStateDto {
            path: path.to_string(),
            name,
            exists: false,
            is_dir: false,
            size_bytes: None,
        },
    }
}

fn make_png_thumbnail(png_bytes: &[u8], max_edge: u32) -> Option<Vec<u8>> {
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
    if src_w <= max_edge && src_h <= max_edge {
        return None;
    }

    let (dst_w, dst_h) = if src_w >= src_h {
        let h = ((u64::from(src_h) * u64::from(max_edge)) / u64::from(src_w)).max(1) as u32;
        (max_edge, h)
    } else {
        let w = ((u64::from(src_w) * u64::from(max_edge)) / u64::from(src_h)).max(1) as u32;
        (w, max_edge)
    };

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
                    rgba[d_idx] = g;
                    rgba[d_idx + 1] = g;
                    rgba[d_idx + 2] = g;
                    rgba[d_idx + 3] = a;
                }
                ColorType::Grayscale => {
                    let g = raw[s_idx];
                    rgba[d_idx] = g;
                    rgba[d_idx + 1] = g;
                    rgba[d_idx + 2] = g;
                    rgba[d_idx + 3] = 255;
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

fn load_local_image_file_data_url(entry: &FileEntryStateDto) -> Option<String> {
    const MAX_PREVIEW_BYTES: u64 = 6 * 1024 * 1024;
    if !entry.exists || entry.is_dir {
        return None;
    }
    let size = entry.size_bytes?;
    if size == 0 || size > MAX_PREVIEW_BYTES {
        return None;
    }
    let ext = Path::new(&entry.path)
        .extension()
        .and_then(|e| e.to_str())?
        .to_ascii_lowercase();
    let mime = match ext.as_str() {
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "webp" => "image/webp",
        "gif" => "image/gif",
        "bmp" => "image/bmp",
        _ => return None,
    };
    let bytes = fs::read(&entry.path).ok()?;
    Some(format!("data:{mime};base64,{}", BASE64.encode(bytes)))
}

fn dir_size_bytes(dir: &Path) -> u64 {
    let Ok(entries) = fs::read_dir(dir) else {
        return 0;
    };
    entries
        .filter_map(Result::ok)
        .filter_map(|e| e.metadata().ok())
        .filter(|m| m.is_file())
        .map(|m| m.len())
        .sum()
}

fn date_range_cutoff_ms(range: Option<&str>) -> Option<i64> {
    let now_ms = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0);
    match range {
        Some("today") => Some(now_ms - 86_400_000),
        Some("week") => Some(now_ms - 7 * 86_400_000),
        Some("month") => Some(now_ms - 30 * 86_400_000),
        _ => None,
    }
}

fn escape_like(input: &str) -> String {
    input
        .replace('\\', "\\\\")
        .replace('%', "\\%")
        .replace('_', "\\_")
}

fn build_fts_query(raw: &str) -> Option<String> {
    let tokens: Vec<String> = raw
        .split_whitespace()
        .map(|tok| {
            tok.chars()
                .filter(|c| c.is_alphanumeric() || *c == '_' || *c == '-')
                .collect::<String>()
        })
        .filter(|t| t.chars().count() >= 2 && t.is_ascii())
        .map(|t| format!("{t}*"))
        .collect();
    if tokens.is_empty() {
        None
    } else {
        Some(tokens.join(" AND "))
    }
}

fn sanitize_csv_cell(raw: &str) -> String {
    let trimmed = raw.trim_start();
    if trimmed.starts_with('=')
        || trimmed.starts_with('+')
        || trimmed.starts_with('-')
        || trimmed.starts_with('@')
    {
        format!("'{raw}")
    } else {
        raw.to_string()
    }
}

fn csv_escape(raw: &str) -> String {
    if raw.contains(',') || raw.contains('"') || raw.contains('\n') || raw.contains('\r') {
        format!("\"{}\"", raw.replace('"', "\"\""))
    } else {
        raw.to_string()
    }
}

pub fn extract_template_variables(content: &str) -> Vec<String> {
    let mut vars = Vec::new();
    let mut rest = content;
    while let Some(start) = rest.find("{{") {
        let after = &rest[start + 2..];
        let Some(end) = after.find("}}") else {
            break;
        };
        let key = after[..end].trim();
        if !key.is_empty() && key.len() <= 48 && !vars.contains(&key.to_string()) {
            vars.push(key.to_string());
        }
        rest = &after[end + 2..];
    }
    vars
}

fn kind_to_str(kind: ContentKind) -> &'static str {
    match kind {
        ContentKind::Text => "text",
        ContentKind::LongText => "longText",
        ContentKind::Url => "url",
        ContentKind::Email => "email",
        ContentKind::Phone => "phone",
        ContentKind::FilePath => "filePath",
        ContentKind::Ipv4 => "ipv4",
        ContentKind::Ipv6 => "ipv6",
        ContentKind::Json => "json",
        ContentKind::Xml => "xml",
        ContentKind::Yaml => "yaml",
        ContentKind::Toml => "toml",
        ContentKind::Sql => "sql",
        ContentKind::Html => "html",
        ContentKind::Css => "css",
        ContentKind::Javascript => "javascript",
        ContentKind::Typescript => "typescript",
        ContentKind::Python => "python",
        ContentKind::Java => "java",
        ContentKind::Shell => "shell",
        ContentKind::Markdown => "markdown",
        ContentKind::Color => "color",
        ContentKind::Uuid => "uuid",
        ContentKind::Base64 => "base64",
        ContentKind::Timestamp => "timestamp",
        ContentKind::Number => "number",
        ContentKind::Image => "image",
        ContentKind::Files => "files",
        ContentKind::RichText => "richText",
    }
}

fn str_to_kind(s: &str) -> ContentKind {
    match s {
        "longText" => ContentKind::LongText,
        "url" => ContentKind::Url,
        "email" => ContentKind::Email,
        "phone" => ContentKind::Phone,
        "filePath" => ContentKind::FilePath,
        "ipv4" => ContentKind::Ipv4,
        "ipv6" => ContentKind::Ipv6,
        "json" => ContentKind::Json,
        "xml" => ContentKind::Xml,
        "yaml" => ContentKind::Yaml,
        "toml" => ContentKind::Toml,
        "sql" => ContentKind::Sql,
        "html" => ContentKind::Html,
        "css" => ContentKind::Css,
        "javascript" => ContentKind::Javascript,
        "typescript" => ContentKind::Typescript,
        "python" => ContentKind::Python,
        "java" => ContentKind::Java,
        "shell" => ContentKind::Shell,
        "markdown" => ContentKind::Markdown,
        "color" => ContentKind::Color,
        "uuid" => ContentKind::Uuid,
        "base64" => ContentKind::Base64,
        "timestamp" => ContentKind::Timestamp,
        "number" => ContentKind::Number,
        "image" => ContentKind::Image,
        "files" => ContentKind::Files,
        "richText" => ContentKind::RichText,
        _ => ContentKind::Text,
    }
}

fn sensitive_to_str(s: SensitiveKind) -> &'static str {
    match s {
        SensitiveKind::Password => "password",
        SensitiveKind::ApiKey => "apiKey",
        SensitiveKind::JwtOrBearer => "jwtOrBearer",
        SensitiveKind::PrivateKey => "privateKey",
        SensitiveKind::BankCard => "bankCard",
        SensitiveKind::IdCard => "idCard",
        SensitiveKind::OtpCode => "otpCode",
        SensitiveKind::ConnectionString => "connectionString",
        SensitiveKind::UrlCredential => "urlCredential",
    }
}

fn str_to_sensitive(s: &str) -> Option<SensitiveKind> {
    match s {
        "password" => Some(SensitiveKind::Password),
        "apiKey" => Some(SensitiveKind::ApiKey),
        "jwtOrBearer" => Some(SensitiveKind::JwtOrBearer),
        "privateKey" => Some(SensitiveKind::PrivateKey),
        "bankCard" => Some(SensitiveKind::BankCard),
        "idCard" => Some(SensitiveKind::IdCard),
        "otpCode" => Some(SensitiveKind::OtpCode),
        "connectionString" => Some(SensitiveKind::ConnectionString),
        "urlCredential" => Some(SensitiveKind::UrlCredential),
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn stores_searches_and_soft_deletes_items_with_cjk_fallback() {
        let dir = std::env::temp_dir().join(format!("dt_clip_test_{}", generate_uuid_v4()));
        let storage = ClipboardStorage::open_for_test(dir.clone()).ok();
        assert!(storage.is_some());
        if let Some(st) = storage {
            let inserted = st.insert_captured_item(NewCapturedItem {
                id: "item-1".to_string(),
                now_ms: 1_704_067_200_000,
                content_kind: ContentKind::Text,
                preview_text: "测试剪贴板中文检索 HelloWorld".to_string(),
                search_hint: None,
                byte_len: 36,
                char_count: 20,
                line_count: 1,
                has_plain_text: true,
                has_html: false,
                has_rtf: false,
                has_image: false,
                has_files: false,
                image_width: None,
                image_height: None,
                image_png_bytes: None,
                file_paths: Vec::new(),
                formats: Vec::new(),
                source_app_name: Some("Code.exe".to_string()),
                source_app_exe: None,
                is_sensitive: false,
                sensitive_kind: None,
                is_encrypted: false,
                is_session_only: false,
                expires_at_ms: None,
                content_hash: "hash-1".to_string(),
                plain_text: Some("测试剪贴板中文检索 HelloWorld".to_string()),
                html_fragment: None,
                html_raw: None,
                html_source_url: None,
                rtf_raw: None,
                rtf_plain_text: None,
                extra_metadata: serde_json::json!({}),
            });
            assert!(inserted.is_ok());

            let cjk = st.list_items(&ClipboardListQuery {
                search: Some("中文".to_string()),
                ..Default::default()
            });
            assert_eq!(cjk.ok().map(|r| r.items.len()), Some(1));

            assert!(st
                .soft_delete_items(&["item-1".to_string()], 1_704_067_300_000)
                .is_ok());
            let active = st.list_items(&ClipboardListQuery::default());
            assert_eq!(active.ok().map(|r| r.items.len()), Some(0));
        }
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn paginates_batch_loads_tags_and_computes_stats_counts() {
        let dir = std::env::temp_dir().join(format!("dt_clip_opt_{}", generate_uuid_v4()));
        let storage = ClipboardStorage::open_for_test(dir.clone()).ok();
        assert!(storage.is_some());
        if let Some(storage) = storage {
            for i in 0..5 {
                let res = storage.insert_captured_item(NewCapturedItem {
                    id: format!("item-{i}"),
                    now_ms: 1_704_067_200_000 + (i as i64) * 1000,
                    content_kind: ContentKind::Text,
                    preview_text: format!("entry {i}"),
                    search_hint: None,
                    byte_len: 8,
                    char_count: 7,
                    line_count: 1,
                    has_plain_text: true,
                    has_html: false,
                    has_rtf: false,
                    has_image: false,
                    has_files: false,
                    image_width: None,
                    image_height: None,
                    image_png_bytes: None,
                    file_paths: Vec::new(),
                    formats: Vec::new(),
                    source_app_name: Some("Code.exe".to_string()),
                    source_app_exe: None,
                    is_sensitive: false,
                    sensitive_kind: None,
                    is_encrypted: false,
                    is_session_only: false,
                    expires_at_ms: if i == 0 {
                        Some(1_704_067_201_000)
                    } else {
                        None
                    },
                    content_hash: format!("hash-{i}"),
                    plain_text: Some(format!("entry {i}")),
                    html_fragment: None,
                    html_raw: None,
                    html_source_url: None,
                    rtf_raw: None,
                    rtf_plain_text: None,
                    extra_metadata: serde_json::json!({}),
                });
                assert!(res.is_ok());
            }

            assert!(storage
                .update_item_tags_and_notes("item-4", Some(vec!["rust".to_string()]), None)
                .is_ok());
            assert!(storage
                .update_item_flags(&["item-3".to_string()], Some(true), Some(true), false, None)
                .is_ok());

            let page1 = storage
                .list_items(&ClipboardListQuery {
                    limit: Some(2),
                    offset: Some(0),
                    ..Default::default()
                })
                .ok();
            assert!(page1.is_some());
            if let Some(page1) = page1 {
                assert_eq!(page1.total_matched, 5);
                assert!(page1.has_more);
                assert_eq!(page1.items.len(), 2);
                assert_eq!(page1.items[0].id, "item-3"); // pinned first
                assert_eq!(page1.items[1].id, "item-4");
                assert_eq!(page1.items[1].tags, vec!["rust".to_string()]);
            }

            let counts = storage.stats_counts().ok();
            assert_eq!(counts.as_ref().map(|c| c.active_items), Some(5));
            assert_eq!(counts.as_ref().map(|c| c.favorite_items), Some(1));
            assert_eq!(counts.as_ref().map(|c| c.pinned_items), Some(1));

            let expired_removed = storage.delete_expired_only(1_704_067_205_000).ok();
            assert_eq!(expired_removed, Some(1));
            assert_eq!(storage.stats_counts().ok().map(|c| c.active_items), Some(4));
        }

        let _ = fs::remove_dir_all(dir);
    }
}
