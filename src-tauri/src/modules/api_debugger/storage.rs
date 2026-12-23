use std::path::Path;
use std::time::{SystemTime, UNIX_EPOCH};

use rusqlite::{params, Connection, OptionalExtension};

use super::models::{Field, HistoryItem, HistoryQuery, Preferences, Request, Workspace};
use super::variables::{is_reference, sensitive_key, valid_id};
use crate::core::error::{AppError, AppResult, ErrorCode};

const WORKSPACE_LIMIT: usize = 12 * 1024 * 1024;
pub const PAGE_SIZE: u32 = 50;

pub fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |time| time.as_millis() as i64)
}

pub fn open(path: &Path) -> AppResult<Connection> {
    let conn = Connection::open(path).map_err(storage)?;
    conn.busy_timeout(std::time::Duration::from_secs(3))
        .map_err(storage)?;
    conn.execute_batch(
        "PRAGMA journal_mode=WAL;
         PRAGMA foreign_keys=ON;
         CREATE TABLE IF NOT EXISTS api_workspace (
           id INTEGER PRIMARY KEY CHECK(id=1), data TEXT NOT NULL
         );
         CREATE TABLE IF NOT EXISTS api_history (
           id TEXT PRIMARY KEY, method TEXT NOT NULL, url TEXT NOT NULL,
           environment TEXT NOT NULL, status INTEGER NOT NULL, total_ms REAL NOT NULL,
           received_at INTEGER NOT NULL, favorite INTEGER NOT NULL DEFAULT 0
         );
         CREATE TABLE IF NOT EXISTS api_history_payload (
           id TEXT PRIMARY KEY REFERENCES api_history(id) ON DELETE CASCADE,
           request TEXT, response BLOB, content_type TEXT
         );
         CREATE INDEX IF NOT EXISTS api_history_time ON api_history(received_at DESC);",
    )
    .map_err(storage)?;
    Ok(conn)
}

fn storage(err: impl std::error::Error + Send + Sync + 'static) -> AppError {
    AppError::new(ErrorCode::StorageError).with_source(err)
}

pub fn get_workspace(conn: &Connection) -> AppResult<Workspace> {
    let mut stmt = conn
        .prepare("SELECT data FROM api_workspace WHERE id=1")
        .map_err(storage)?;
    let mut rows = stmt.query([]).map_err(storage)?;
    match rows.next().map_err(storage)? {
        Some(row) => {
            let data: String = row.get(0).map_err(storage)?;
            serde_json::from_str(&data).map_err(storage)
        }
        None => Ok(Workspace::default()),
    }
}

pub fn scrub_fields(fields: &mut [Field]) {
    for row in fields {
        if (row.sensitive || sensitive_key(&row.key)) && !is_reference(&row.value) {
            row.value.clear();
        }
    }
}

pub fn scrub_variables(fields: &mut [Field], export: bool) {
    for row in fields {
        if row.sensitive && (export || !valid_id(&row.value))
            || !row.sensitive && sensitive_key(&row.key) && !is_reference(&row.value)
        {
            row.value.clear();
        }
    }
}

pub fn scrub_url(url: &str) -> String {
    // Userinfo is never retained, even when the URL contains template variables.
    let (scheme, rest) = url
        .split_once("://")
        .map_or(("", url), |(scheme, rest)| (&url[..scheme.len() + 3], rest));
    let end = rest.find(['/', '?', '#']).unwrap_or(rest.len());
    let host = rest[..end].rsplit('@').next().unwrap_or_default();
    let (base, query) = rest[end..].split_once('?').unwrap_or((&rest[end..], ""));
    let mut output = format!("{scheme}{host}{base}");
    for (key, value) in reqwest::Url::parse(&format!("http://localhost/?{query}"))
        .ok()
        .into_iter()
        .flat_map(|u| u.query_pairs().into_owned().collect::<Vec<_>>())
    {
        if sensitive_key(&key) && !is_reference(&value) {
            continue;
        }
        output.push(if output.contains('?') { '&' } else { '?' });
        output.push_str(&urlencode(&key));
        output.push('=');
        if is_reference(&value) {
            output.push_str(&value);
        } else {
            output.push_str(&urlencode(&value));
        }
    }
    output
}

fn urlencode(value: &str) -> String {
    let mut output = String::new();
    for byte in value.bytes() {
        if byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'_' | b'.' | b'~') {
            output.push(char::from(byte));
        } else {
            use std::fmt::Write;
            let _ = write!(output, "%{byte:02X}");
        }
    }
    output
}

pub fn scrub_request(request: &mut Request, export: bool) {
    request.url = scrub_url(&request.url);
    scrub_fields(&mut request.query);
    scrub_fields(&mut request.headers);
    scrub_fields(&mut request.body.fields);
    scrub_variables(&mut request.variables, export);
    if !is_reference(&request.auth.reference) {
        request.auth.reference.clear();
    }
    request.auth.oauth.authorization_url =
        super::oauth::public_endpoint(&request.auth.oauth.authorization_url);
    request.auth.oauth.token_url = super::oauth::public_endpoint(&request.auth.oauth.token_url);
    request.network.proxy_url = scrub_url(&request.network.proxy_url);
    if !is_reference(&request.network.proxy_secret) {
        request.network.proxy_secret.clear();
    }
    if !is_reference(&request.network.identity_secret) {
        request.network.identity_secret.clear();
    }
    if export {
        request.body.files.clear();
        request.network.ca = None;
        request.network.identity = None;
        request.grpc_schema = None;
    }
}

pub fn put_workspace(conn: &Connection, mut data: Workspace) -> AppResult<()> {
    if data.tabs.len() > 40
        || data.closed.len() > 20
        || data.saved.len() > 4000
        || data.collections.len() > 200
        || data.environments.len() > 200
    {
        return Err(AppError::invalid_argument("api:errors.limit"));
    }
    for tab in data.tabs.iter_mut().chain(data.closed.iter_mut()) {
        scrub_request(&mut tab.request, false);
    }
    for item in &mut data.saved {
        scrub_request(&mut item.request, false);
    }
    for collection in &mut data.collections {
        scrub_fields(&mut collection.headers);
        scrub_variables(&mut collection.variables, false);
        if !is_reference(&collection.auth.reference) {
            collection.auth.reference.clear();
        }
    }
    for env in &mut data.environments {
        scrub_variables(&mut env.variables, false);
    }
    scrub_variables(&mut data.global, false);
    scrub_variables(&mut data.variables, false);
    let data = serde_json::to_string(&data).map_err(storage)?;
    if data.len() > WORKSPACE_LIMIT {
        return Err(AppError::invalid_argument("api:errors.limit"));
    }
    conn.execute(
        "INSERT INTO api_workspace VALUES(1,?1) ON CONFLICT(id) DO UPDATE SET data=excluded.data",
        [data],
    )
    .map_err(storage)?;
    Ok(())
}

pub fn prune(conn: &Connection, policy: &Preferences) -> AppResult<()> {
    let cutoff = now_ms() - i64::from(policy.history_days.clamp(1, 365)) * 86_400_000;
    conn.execute("DELETE FROM api_history WHERE received_at < ?1", [cutoff])
        .map_err(storage)?;
    conn.execute(
        "DELETE FROM api_history WHERE id IN (
           SELECT id FROM (SELECT id, ROW_NUMBER() OVER ordered AS n,
             SUM(length(CAST(url AS BLOB)) + length(CAST(environment AS BLOB)) +
                 COALESCE(length(CAST(p.request AS BLOB)),0) + COALESCE(length(p.response),0) + 160)
              OVER ordered AS bytes
             FROM api_history h LEFT JOIN api_history_payload p USING(id)
             WINDOW ordered AS (ORDER BY received_at DESC, h.id DESC))
           WHERE n > ?1 OR bytes > ?2
         )",
        params![
            policy.history_limit.clamp(1, 10_000),
            policy.history_megabytes.clamp(1, 64) * 1024 * 1024
        ],
    )
    .map_err(storage)?;
    Ok(())
}

pub struct HistoryPayload<'a> {
    pub request: &'a Request,
    pub response: Option<&'a [u8]>,
    pub content_type: &'a str,
}

pub fn record(
    conn: &mut Connection,
    item: &HistoryItem,
    policy: &Preferences,
    payload: HistoryPayload<'_>,
) -> AppResult<()> {
    if policy.private_history {
        return Ok(());
    }
    let tx = conn.transaction().map_err(storage)?;
    // Existing databases have a NOT NULL column. Zero denotes no HTTP response only on disk.
    tx.execute(
        "INSERT OR IGNORE INTO api_history (id,method,url,environment,status,total_ms,received_at) VALUES (?1,?2,?3,?4,?5,?6,?7)",
        params![item.id,item.method,item.url,item.environment,item.status.unwrap_or_default(),item.total_ms,item.received_at],
    ).map_err(storage)?;
    let mut request = payload.request.clone();
    scrub_request(&mut request, true);
    request.auth = super::models::Auth::default();
    request.variables.clear();
    request.assertions.clear();
    request.extractions.clear();
    request.body.text = filter_text(&request.body.text);
    request.body.variables = filter_text(&request.body.variables);
    let data = serde_json::to_string(&request).map_err(storage)?;
    tx.execute(
        "INSERT OR IGNORE INTO api_history_payload(id,request,response,content_type) VALUES (?1,?2,?3,?4)",
        params![item.id, (data.len() <= 64 * 1024).then_some(data), payload.response, payload.content_type],
    ).map_err(storage)?;
    prune(&tx, policy)?;
    tx.commit().map_err(storage)
}

fn filter_text(value: &str) -> String {
    if value.len() > 64 * 1024
        || crate::modules::clipboard::privacy::detect_sensitive_content(value).is_sensitive
    {
        return String::new();
    }
    // Keep the original JSON source when it contains no recognized credential keys.
    let has_sensitive_key = serde_json::from_str::<serde_json::Value>(value)
        .ok()
        .is_some_and(|json| json_sensitive(&json));
    if has_sensitive_key {
        String::new()
    } else {
        value.to_owned()
    }
}

fn json_sensitive(value: &serde_json::Value) -> bool {
    match value {
        serde_json::Value::Object(entries) => entries.iter().any(|(key, value)| {
            (sensitive_key(key) && !value.as_str().is_some_and(is_reference))
                || json_sensitive(value)
        }),
        serde_json::Value::Array(entries) => entries.iter().any(json_sensitive),
        _ => false,
    }
}

pub fn allowed_recorded_response(bytes: &[u8]) -> bool {
    std::str::from_utf8(bytes).map_or(true, |text| {
        !crate::modules::clipboard::privacy::detect_sensitive_content(text).is_sensitive
            && !serde_json::from_str::<serde_json::Value>(text)
                .is_ok_and(|value| json_sensitive(&value))
    })
}

pub fn restore(conn: &Connection, id: &str) -> AppResult<Option<Request>> {
    let raw: Option<String> = conn
        .query_row(
            "SELECT request FROM api_history_payload WHERE id=?1 AND request IS NOT NULL",
            [id],
            |row| row.get(0),
        )
        .optional()
        .map_err(storage)?;
    raw.map(|text| serde_json::from_str(&text).map_err(storage))
        .transpose()
}

pub fn recorded_body(
    conn: &Connection,
    id: &str,
    offset: u32,
) -> AppResult<Option<(String, Vec<u8>, u32)>> {
    conn.query_row(
        "SELECT content_type,substr(response,?2+1,262144),length(response) FROM api_history_payload WHERE id=?1 AND response IS NOT NULL",
        params![id, offset], |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
    ).optional().map_err(storage)
}

pub fn history(conn: &Connection, query: HistoryQuery) -> AppResult<Vec<HistoryItem>> {
    if query.url.len() > 8192
        || query.method.len() > 128
        || query.status.len() > 16
        || query.environment.len() > 512
    {
        return Err(AppError::new(ErrorCode::InvalidArgument));
    }
    let status = query.status.trim().to_ascii_lowercase();
    let status = status.strip_suffix("xx").unwrap_or(&status);
    let mut stmt = conn
        .prepare(
            "SELECT id,method,url,environment,NULLIF(status,0),total_ms,received_at,favorite,
               EXISTS(SELECT 1 FROM api_history_payload p WHERE p.id=api_history.id AND p.response IS NOT NULL)
             FROM api_history
         WHERE instr(lower(url),lower(?1)) > 0 AND (?2='' OR method=?2 COLLATE NOCASE)
           AND (?3='' OR (status>0 AND instr(CAST(status AS TEXT),?3)=1))
           AND (?4='' OR environment=?4 COLLATE NOCASE)
           AND (NOT ?5 OR favorite=1) AND (NOT ?6 OR status=0 OR status>=400)
         ORDER BY received_at DESC,id DESC LIMIT ?7 OFFSET ?8",
        )
        .map_err(storage)?;
    let rows = stmt
        .query_map(
            params![
                query.url.trim(),
                query.method.trim(),
                status,
                query.environment.trim(),
                query.favorites_only,
                query.failures_only,
                PAGE_SIZE + 1,
                query.offset.min(10_000)
            ],
            |row| {
                Ok(HistoryItem {
                    id: row.get(0)?,
                    method: row.get(1)?,
                    url: row.get(2)?,
                    environment: row.get(3)?,
                    status: row.get(4)?,
                    total_ms: row.get(5)?,
                    received_at: row.get(6)?,
                    favorite: row.get(7)?,
                    has_body: row.get(8)?,
                })
            },
        )
        .map_err(storage)?;
    rows.collect::<Result<Vec<_>, _>>().map_err(storage)
}

pub fn change_history(
    conn: &mut Connection,
    ids: &[String],
    favorite: Option<bool>,
    clear: bool,
) -> AppResult<()> {
    if ids.len() > 500 || ids.iter().any(|id| !valid_id(id)) {
        return Err(AppError::new(ErrorCode::InvalidArgument));
    }
    let tx = conn.transaction().map_err(storage)?;
    if clear {
        tx.execute("DELETE FROM api_history", []).map_err(storage)?;
    } else {
        for id in ids {
            if let Some(favorite) = favorite {
                tx.execute(
                    "UPDATE api_history SET favorite=?1 WHERE id=?2",
                    params![favorite, id],
                )
                .map_err(storage)?;
            } else {
                tx.execute("DELETE FROM api_history WHERE id=?1", [id])
                    .map_err(storage)?;
            }
        }
    }
    tx.commit().map_err(storage)
}
