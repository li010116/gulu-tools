use std::fs::{self, File, OpenOptions};
use std::io::{Read, Write};
use std::path::{Component, Path, PathBuf};
use std::sync::atomic::Ordering;
use std::time::{Instant, SystemTime, UNIX_EPOCH};

use serde::Serialize;
use sha2::{Digest, Sha256};
use tauri::{AppHandle, Emitter, Manager};

use crate::core::error::{AppError, AppResult, ErrorCode};
use crate::core::tasks::{TaskManagerState, TaskStatus};
use crate::storage::frp_db::FrpDatabase;

use super::models::InstalledVersionRecord;
use super::versions::{list_installed_versions, probe_frpc_binary_version};

#[derive(Debug, Clone)]
pub struct FrpNetworkOptions {
    pub proxy_mode: String, // "system" | "direct" | "custom"
    pub custom_proxy_url: Option<String>,
    pub mirror_url: Option<String>,
}

impl Default for FrpNetworkOptions {
    fn default() -> Self {
        Self {
            proxy_mode: "system".to_string(),
            custom_proxy_url: None,
            mirror_url: None,
        }
    }
}

/// Validates user-supplied HTTP/HTTPS/SOCKS5 proxy URL.
pub fn validate_proxy_url(raw_url: &str) -> AppResult<reqwest::Url> {
    let trimmed = raw_url.trim();
    if trimmed.is_empty() || trimmed.chars().any(char::is_whitespace) {
        return Err(AppError::new(ErrorCode::InvalidArgument)
            .with_message_key("frp:errors.invalidProxyUrl"));
    }
    let url = reqwest::Url::parse(trimmed).map_err(|_| {
        AppError::new(ErrorCode::InvalidArgument).with_message_key("frp:errors.invalidProxyUrl")
    })?;
    match url.scheme() {
        "http" | "https" | "socks5" | "socks5h" => {}
        _ => {
            return Err(AppError::new(ErrorCode::InvalidArgument)
                .with_message_key("frp:errors.invalidProxyUrl"));
        }
    }
    if url.host_str().is_none() {
        return Err(AppError::new(ErrorCode::InvalidArgument)
            .with_message_key("frp:errors.invalidProxyUrl"));
    }
    Ok(url)
}

/// Builds a `reqwest::Client` honoring explicit system / direct / custom proxy policy.
pub fn build_frp_http_client(
    network: &FrpNetworkOptions,
    timeout_secs: u64,
) -> AppResult<reqwest::Client> {
    let mut builder = reqwest::Client::builder()
        .connect_timeout(std::time::Duration::from_secs(15))
        .timeout(std::time::Duration::from_secs(timeout_secs))
        .user_agent("DesktopTools-FRP-Manager/0.1.0");

    match network.proxy_mode.trim().to_ascii_lowercase().as_str() {
        "direct" => {
            builder = builder.no_proxy();
        }
        "custom" => {
            let raw_proxy = network.custom_proxy_url.as_deref().unwrap_or("");
            let valid_proxy = validate_proxy_url(raw_proxy)?;
            let proxy = reqwest::Proxy::all(valid_proxy).map_err(|_| {
                AppError::new(ErrorCode::InvalidArgument)
                    .with_message_key("frp:errors.invalidProxyUrl")
            })?;
            builder = builder.proxy(proxy);
        }
        _ => {}
    }

    builder
        .build()
        .map_err(|e| AppError::internal().with_source(e))
}

/// Validates a GitHub acceleration prefix (must be HTTPS, valid host, no embedded credentials).
pub fn validate_mirror_prefix(raw_prefix: &str) -> AppResult<String> {
    let trimmed = raw_prefix.trim();
    let url = reqwest::Url::parse(trimmed).map_err(|_| {
        AppError::new(ErrorCode::InvalidArgument).with_message_key("frp:errors.invalidDownloadUrl")
    })?;
    if url.scheme() != "https" {
        return Err(
            AppError::new(ErrorCode::InvalidArgument).with_message_key("frp:errors.httpsRequired")
        );
    }
    if url.host_str().is_none() || !url.username().is_empty() || url.password().is_some() {
        return Err(AppError::new(ErrorCode::InvalidArgument)
            .with_message_key("frp:errors.invalidDownloadUrl"));
    }
    Ok(trimmed.trim_end_matches('/').to_string())
}

/// Applies either a prefix mirror (`https://gh-proxy.com/`) or a direct archive URL override to a GitHub URL.
pub fn resolve_accelerated_url(
    original_github_url: &str,
    mirror_input: Option<&str>,
    allow_direct_file_override: bool,
) -> AppResult<(reqwest::Url, String)> {
    let orig = validate_download_url(original_github_url, false)?;
    let Some(raw_mirror) = mirror_input.map(str::trim).filter(|s| !s.is_empty()) else {
        return Ok((orig, "github-release".to_string()));
    };

    if allow_direct_file_override && raw_mirror.to_ascii_lowercase().ends_with(".zip") {
        let direct = validate_download_url(raw_mirror, true)?;
        return Ok((direct, "custom-mirror".to_string()));
    }

    let prefix = validate_mirror_prefix(raw_mirror)?;
    let combined = format!("{prefix}/{orig}");
    let url = validate_download_url(&combined, true)?;
    Ok((url, "custom-mirror".to_string()))
}

pub const EVENT_FRP_DOWNLOAD_PROGRESS: &str = "frp:download-progress";

const MAX_ARCHIVE_BYTES: u64 = 128 * 1024 * 1024; // 128 MiB cap against zip bombs
const MAX_UNCOMPRESSED_FRPC_BYTES: u64 = 128 * 1024 * 1024;
const MAX_ARCHIVE_ENTRIES: usize = 256;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FrpDownloadProgressDto {
    pub task_id: String,
    pub version: String,
    pub arch: String,
    pub stage: String, // "downloading" | "verifying" | "extracting" | "completed" | "failed" | "cancelled"
    pub downloaded_bytes: u64,
    pub total_bytes: Option<u64>,
    pub speed_bps: f64,
    pub source_url: String,
}

fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

/// Validates download URL strictly: must be HTTPS (and GitHub by default unless mirror explicitly provided by user).
pub fn validate_download_url(raw_url: &str, allow_custom_mirror: bool) -> AppResult<reqwest::Url> {
    let url = reqwest::Url::parse(raw_url.trim()).map_err(|_| {
        AppError::new(ErrorCode::InvalidArgument).with_message_key("frp:errors.invalidDownloadUrl")
    })?;
    if url.scheme() != "https" {
        return Err(
            AppError::new(ErrorCode::InvalidArgument).with_message_key("frp:errors.httpsRequired")
        );
    }
    let host = url.host_str().unwrap_or("");
    let is_github = host == "github.com"
        || host.ends_with(".github.com")
        || host == "objects.githubusercontent.com"
        || host.ends_with(".githubusercontent.com");
    if !is_github && !allow_custom_mirror {
        return Err(AppError::new(ErrorCode::PermissionDenied)
            .with_message_key("frp:errors.untrustedDownloadHost"));
    }
    Ok(url)
}

/// Parses `frp_sha256_checksums.txt` lines (`<64-hex>  <filename>`) to locate official SHA256 digest.
pub fn parse_sha256_for_asset(checksums_text: &str, asset_filename: &str) -> Option<String> {
    for line in checksums_text.lines() {
        let mut parts = line.split_whitespace();
        let hash = parts.next()?;
        let name = parts.next()?;
        let clean_name = name.trim_start_matches("./").trim_start_matches('*');
        if hash.len() == 64
            && hash.bytes().all(|b| b.is_ascii_hexdigit())
            && clean_name.eq_ignore_ascii_case(asset_filename)
        {
            return Some(hash.to_ascii_lowercase());
        }
    }
    None
}

/// Checks if an archive member path is strictly safe (prevents Zip Slip / directory traversal / drive letters).
pub fn is_safe_archive_entry_path(raw_name: &str) -> bool {
    if raw_name.is_empty() || raw_name.contains('\0') {
        return false;
    }
    let path = Path::new(raw_name);
    for comp in path.components() {
        match comp {
            Component::Normal(_) => {}
            Component::CurDir => {}
            Component::ParentDir | Component::RootDir | Component::Prefix(_) => return false,
        }
    }
    true
}

/// Extracts ONLY `frpc.exe` (and optional `LICENSE`) safely from the downloaded official ZIP archive.
pub fn extract_frpc_from_zip_safe(zip_path: &Path, dest_dir: &Path) -> AppResult<PathBuf> {
    let file = File::open(zip_path).map_err(|e| AppError::internal().with_source(e))?;
    let mut archive = zip::ZipArchive::new(file).map_err(|_| {
        AppError::new(ErrorCode::InvalidArgument).with_message_key("frp:errors.archiveCorrupt")
    })?;

    if archive.len() > MAX_ARCHIVE_ENTRIES {
        return Err(AppError::new(ErrorCode::InvalidArgument)
            .with_message_key("frp:errors.archiveTooLarge"));
    }

    fs::create_dir_all(dest_dir).map_err(|e| AppError::internal().with_source(e))?;
    let mut extracted_frpc: Option<PathBuf> = None;

    for idx in 0..archive.len() {
        let mut entry = archive.by_index(idx).map_err(|_| {
            AppError::new(ErrorCode::InvalidArgument).with_message_key("frp:errors.archiveCorrupt")
        })?;
        let raw_name = entry.name().to_string();
        if !is_safe_archive_entry_path(&raw_name) || entry.is_symlink() || entry.is_dir() {
            continue;
        }
        let file_name = Path::new(&raw_name)
            .file_name()
            .and_then(|s| s.to_str())
            .unwrap_or("");
        if !file_name.eq_ignore_ascii_case("frpc.exe") && !file_name.eq_ignore_ascii_case("LICENSE")
        {
            continue;
        }
        if entry.size() > MAX_UNCOMPRESSED_FRPC_BYTES {
            return Err(AppError::new(ErrorCode::InvalidArgument)
                .with_message_key("frp:errors.archiveTooLarge"));
        }

        let target_path = dest_dir.join(file_name);
        let mut out_file =
            File::create(&target_path).map_err(|e| AppError::internal().with_source(e))?;

        let mut total_written = 0u64;
        let mut buf = [0u8; 64 * 1024];
        loop {
            let n = entry
                .read(&mut buf)
                .map_err(|e| AppError::internal().with_source(e))?;
            if n == 0 {
                break;
            }
            total_written = total_written.saturating_add(n as u64);
            if total_written > MAX_UNCOMPRESSED_FRPC_BYTES {
                return Err(AppError::new(ErrorCode::InvalidArgument)
                    .with_message_key("frp:errors.archiveTooLarge"));
            }
            out_file
                .write_all(&buf[..n])
                .map_err(|e| AppError::internal().with_source(e))?;
        }

        if file_name.eq_ignore_ascii_case("frpc.exe") {
            extracted_frpc = Some(target_path);
        }
    }

    extracted_frpc.ok_or_else(|| {
        AppError::new(ErrorCode::NotFound).with_message_key("frp:errors.frpcMissingInArchive")
    })
}

pub struct DownloadInstallParams {
    pub tag_name: String,
    pub version: String,
    pub arch: String,
    pub asset_name: String,
    pub download_url: String,
    pub mirror_url: Option<String>,
    pub checksums_url: Option<String>,
    pub official_digest: Option<String>,
    pub prerelease: bool,
    pub set_as_default: bool,
    pub frp_root: PathBuf,
    pub binaries_root: PathBuf,
    pub network: FrpNetworkOptions,
}

fn emit_download_failed(
    app: &AppHandle,
    task_id: &str,
    version: &str,
    arch: &str,
    source_url: &str,
) {
    let _ = app.emit(
        EVENT_FRP_DOWNLOAD_PROGRESS,
        FrpDownloadProgressDto {
            task_id: task_id.to_string(),
            version: version.to_string(),
            arch: arch.to_string(),
            stage: "failed".to_string(),
            downloaded_bytes: 0,
            total_bytes: None,
            speed_bps: 0.0,
            source_url: source_url.to_string(),
        },
    );
}

pub async fn download_and_install_frpc(
    app: AppHandle,
    db: &FrpDatabase,
    params: DownloadInstallParams,
) -> AppResult<InstalledVersionRecord> {
    let active_mirror = params
        .mirror_url
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .or_else(|| {
            params
                .network
                .mirror_url
                .as_deref()
                .map(str::trim)
                .filter(|s| !s.is_empty())
        });
    let (effective_url, source_kind) =
        resolve_accelerated_url(&params.download_url, active_mirror, true)?;

    let task_state = app.try_state::<TaskManagerState>();
    let (task_id, cancel_flag) = if let Some(ref ts) = task_state {
        ts.register_managed_task(
            &app,
            "frp",
            format!("Download FRPC {} ({})", params.version, params.arch),
            effective_url.to_string(),
            "frp.downloadVersion",
            None,
            true,
        )?
    } else {
        (
            String::new(),
            std::sync::Arc::new(std::sync::atomic::AtomicBool::new(false)),
        )
    };

    let cache_dir = params.frp_root.join("cache");
    fs::create_dir_all(&cache_dir).map_err(|e| AppError::internal().with_source(e))?;
    let part_path = cache_dir.join(format!("{}.{}.part", params.version, params.arch));
    let zip_path = cache_dir.join(format!("{}.{}.zip", params.version, params.arch));

    let existing_len = part_path.metadata().map(|m| m.len()).unwrap_or(0);

    let client = build_frp_http_client(&params.network, 300)?;

    let mut req = client.get(effective_url.clone());
    if existing_len > 0 {
        req = req.header(reqwest::header::RANGE, format!("bytes={existing_len}-"));
    }

    let mut resp = match req.send().await {
        Ok(r) => r,
        Err(e) => {
            if let Some(ref ts) = task_state {
                ts.update_managed_task(
                    &app,
                    &task_id,
                    TaskStatus::Failed,
                    0,
                    None,
                    Some("frp:errors.downloadFailed".to_string()),
                );
            }
            return Err(AppError::new(ErrorCode::NetworkError)
                .with_message_key("frp:errors.downloadFailed")
                .with_params(serde_json::json!({ "detail": e.to_string() })));
        }
    };

    if !resp.status().is_success() {
        // Retry from scratch if Range was rejected (416)
        if resp.status() == reqwest::StatusCode::RANGE_NOT_SATISFIABLE {
            let _ = fs::remove_file(&part_path);
            resp = client
                .get(effective_url.clone())
                .send()
                .await
                .map_err(|e| AppError::new(ErrorCode::NetworkError).with_source(e))?;
        }
        if !resp.status().is_success() {
            if let Some(ref ts) = task_state {
                ts.update_managed_task(
                    &app,
                    &task_id,
                    TaskStatus::Failed,
                    0,
                    None,
                    Some("frp:errors.downloadFailed".to_string()),
                );
            }
            return Err(AppError::new(ErrorCode::NetworkError)
                .with_message_key("frp:errors.downloadFailed"));
        }
    }

    let is_partial = resp.status() == reqwest::StatusCode::PARTIAL_CONTENT;
    let content_len = resp.content_length();
    let total_bytes = content_len.map(|c| if is_partial { c + existing_len } else { c });

    if total_bytes.is_some_and(|t| t > MAX_ARCHIVE_BYTES) {
        let _ = fs::remove_file(&part_path);
        return Err(AppError::new(ErrorCode::InvalidArgument)
            .with_message_key("frp:errors.archiveTooLarge"));
    }

    let mut out_file = if is_partial {
        OpenOptions::new()
            .append(true)
            .open(&part_path)
            .map_err(|e| AppError::internal().with_source(e))?
    } else {
        File::create(&part_path).map_err(|e| AppError::internal().with_source(e))?
    };

    let mut downloaded = if is_partial { existing_len } else { 0 };
    let started = Instant::now();
    let mut last_emit = Instant::now();

    while let Some(chunk) = resp
        .chunk()
        .await
        .map_err(|e| AppError::new(ErrorCode::NetworkError).with_source(e))?
    {
        if cancel_flag.load(Ordering::SeqCst) {
            if let Some(ref ts) = task_state {
                ts.update_managed_task(
                    &app,
                    &task_id,
                    TaskStatus::Cancelled,
                    downloaded,
                    total_bytes,
                    None,
                );
            }
            let _ = fs::remove_file(&part_path);
            return Err(AppError::new(ErrorCode::Cancelled));
        }

        downloaded = downloaded.saturating_add(chunk.len() as u64);
        if downloaded > MAX_ARCHIVE_BYTES {
            let _ = fs::remove_file(&part_path);
            return Err(AppError::new(ErrorCode::InvalidArgument)
                .with_message_key("frp:errors.archiveTooLarge"));
        }
        out_file
            .write_all(&chunk)
            .map_err(|e| AppError::internal().with_source(e))?;

        if last_emit.elapsed().as_millis() >= 120 {
            let secs = started.elapsed().as_secs_f64().max(0.05);
            let speed_bps = downloaded as f64 / secs;
            if let Some(ref ts) = task_state {
                ts.update_managed_task(
                    &app,
                    &task_id,
                    TaskStatus::Running,
                    downloaded,
                    total_bytes,
                    None,
                );
            }
            let _ = app.emit(
                EVENT_FRP_DOWNLOAD_PROGRESS,
                FrpDownloadProgressDto {
                    task_id: task_id.clone(),
                    version: params.version.clone(),
                    arch: params.arch.clone(),
                    stage: "downloading".to_string(),
                    downloaded_bytes: downloaded,
                    total_bytes,
                    speed_bps,
                    source_url: effective_url.to_string(),
                },
            );
            last_emit = Instant::now();
        }
    }
    drop(out_file);
    let _ = fs::rename(&part_path, &zip_path);

    // Stage 2: Official integrity verification (Asset Digest or frp_sha256_checksums.txt)
    let _ = app.emit(
        EVENT_FRP_DOWNLOAD_PROGRESS,
        FrpDownloadProgressDto {
            task_id: task_id.clone(),
            version: params.version.clone(),
            arch: params.arch.clone(),
            stage: "verifying".to_string(),
            downloaded_bytes: downloaded,
            total_bytes,
            speed_bps: 0.0,
            source_url: effective_url.to_string(),
        },
    );

    let zip_bytes = fs::read(&zip_path).map_err(|e| AppError::internal().with_source(e))?;
    let mut hasher = Sha256::new();
    hasher.update(&zip_bytes);
    let actual_zip_sha256 = format!("{:x}", hasher.finalize());

    let mut expected_zip_sha = params
        .official_digest
        .as_deref()
        .and_then(|d| d.strip_prefix("sha256:"))
        .map(|s| s.to_ascii_lowercase());

    if expected_zip_sha.is_none() {
        if let Some(ref csum_url) = params.checksums_url {
            let prefix_only = active_mirror.filter(|m| !m.to_ascii_lowercase().ends_with(".zip"));
            if let Ok((valid_csum_url, _)) = resolve_accelerated_url(csum_url, prefix_only, false) {
                if let Ok(resp_txt) = client.get(valid_csum_url).send().await {
                    if resp_txt.status().is_success() {
                        if let Ok(body) = resp_txt.text().await {
                            expected_zip_sha = parse_sha256_for_asset(&body, &params.asset_name);
                        }
                    }
                }
            }
        }
    }

    let (official_verified, verification_note) = match expected_zip_sha {
        Some(ref exp) => {
            if !exp.eq_ignore_ascii_case(&actual_zip_sha256) {
                let _ = fs::remove_file(&zip_path);
                if let Some(ref ts) = task_state {
                    ts.update_managed_task(
                        &app,
                        &task_id,
                        TaskStatus::Failed,
                        downloaded,
                        total_bytes,
                        Some("frp:errors.hashMismatch".to_string()),
                    );
                }
                return Err(AppError::new(ErrorCode::InvalidArgument)
                    .with_message_key("frp:errors.hashMismatch"));
            }
            (
                true,
                format!("Official SHA256 verified ({})", exp),
            )
        }
        None => (
            false,
            "No official SHA256 digest published for this release; local SHA256 computed for tamper tracking only."
                .to_string(),
        ),
    };

    // Stage 3: Safe archive extraction into staging dir, probe binary, atomic rename into version dir
    let _ = app.emit(
        EVENT_FRP_DOWNLOAD_PROGRESS,
        FrpDownloadProgressDto {
            task_id: task_id.clone(),
            version: params.version.clone(),
            arch: params.arch.clone(),
            stage: "extracting".to_string(),
            downloaded_bytes: downloaded,
            total_bytes,
            speed_bps: 0.0,
            source_url: effective_url.to_string(),
        },
    );

    let version_id = format!("v{}-{}", params.version, params.arch);
    let staging_dir = cache_dir.join(format!("extract-{version_id}"));
    let _ = fs::remove_dir_all(&staging_dir);
    let staged_bin = match extract_frpc_from_zip_safe(&zip_path, &staging_dir) {
        Ok(p) => p,
        Err(e) => {
            let _ = fs::remove_dir_all(&staging_dir);
            let _ = fs::remove_file(&zip_path);
            if let Some(ref ts) = task_state {
                ts.update_managed_task(
                    &app,
                    &task_id,
                    TaskStatus::Failed,
                    downloaded,
                    total_bytes,
                    Some(e.message_key.clone()),
                );
            }
            emit_download_failed(
                &app,
                &task_id,
                &params.version,
                &params.arch,
                effective_url.as_str(),
            );
            return Err(e);
        }
    };
    let _ = fs::remove_file(&zip_path);

    let probed_ver = match probe_frpc_binary_version(&staged_bin).await {
        Ok(v) => v,
        Err(e) => {
            let _ = fs::remove_dir_all(&staging_dir);
            if let Some(ref ts) = task_state {
                ts.update_managed_task(
                    &app,
                    &task_id,
                    TaskStatus::Failed,
                    downloaded,
                    total_bytes,
                    Some(e.message_key.clone()),
                );
            }
            emit_download_failed(
                &app,
                &task_id,
                &params.version,
                &params.arch,
                effective_url.as_str(),
            );
            return Err(e);
        }
    };

    let bin_bytes = fs::read(&staged_bin).map_err(|e| AppError::internal().with_source(e))?;
    let mut bin_hasher = Sha256::new();
    bin_hasher.update(&bin_bytes);
    let bin_sha256 = format!("{:x}", bin_hasher.finalize());

    let target_dir = params
        .binaries_root
        .join(format!("v{}", params.version))
        .join(&params.arch);
    if target_dir.exists() {
        let _ = fs::remove_dir_all(&target_dir);
    }
    if let Some(parent) = target_dir.parent() {
        fs::create_dir_all(parent).map_err(|e| AppError::internal().with_source(e))?;
    }
    if fs::rename(&staging_dir, &target_dir).is_err() {
        fs::create_dir_all(&target_dir).map_err(|e| AppError::internal().with_source(e))?;
        fs::copy(&staged_bin, target_dir.join("frpc.exe"))
            .map_err(|e| AppError::internal().with_source(e))?;
        let staged_license = staging_dir.join("LICENSE");
        if staged_license.is_file() {
            let _ = fs::copy(&staged_license, target_dir.join("LICENSE"));
        }
        let _ = fs::remove_dir_all(&staging_dir);
    }

    let final_bin = target_dir.join("frpc.exe");
    let existing = list_installed_versions(db)?;
    let should_default = params.set_as_default || existing.is_empty();
    let now = now_ms();
    if should_default {
        for mut item in existing {
            if item.is_default {
                item.is_default = false;
                if let Ok(json) = serde_json::to_string(&item) {
                    let _ = db.upsert_version(&item.id, &json, now);
                }
            }
        }
    }

    let record = InstalledVersionRecord {
        id: version_id,
        version: probed_ver,
        tag_name: params.tag_name,
        arch: params.arch.clone(),
        binary_path: final_bin.to_string_lossy().into_owned(),
        source_kind,
        source_url: Some(effective_url.to_string()),
        sha256: bin_sha256,
        official_digest: Some(actual_zip_sha256),
        official_verified,
        verification_note,
        is_prerelease: params.prerelease,
        is_default: should_default,
        installed_at_ms: now,
    };
    let json = serde_json::to_string(&record).map_err(|e| AppError::internal().with_source(e))?;
    db.upsert_version(&record.id, &json, now)?;

    if let Some(ref ts) = task_state {
        ts.update_managed_task(
            &app,
            &task_id,
            TaskStatus::Completed,
            downloaded,
            total_bytes.or(Some(downloaded)),
            None,
        );
    }
    let _ = app.emit(
        EVENT_FRP_DOWNLOAD_PROGRESS,
        FrpDownloadProgressDto {
            task_id,
            version: record.version.clone(),
            arch: record.arch.clone(),
            stage: "completed".to_string(),
            downloaded_bytes: downloaded,
            total_bytes: total_bytes.or(Some(downloaded)),
            speed_bps: 0.0,
            source_url: effective_url.to_string(),
        },
    );

    Ok(record)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn guards_against_zip_slip_paths() {
        assert!(is_safe_archive_entry_path(
            "frp_0.61.1_windows_amd64/frpc.exe"
        ));
        assert!(!is_safe_archive_entry_path(
            "../../Windows/System32/evil.exe"
        ));
        assert!(!is_safe_archive_entry_path("/etc/passwd"));
        assert!(!is_safe_archive_entry_path(r"C:\evil.exe"));
    }

    #[test]
    fn parses_official_sha256_checksums_file() {
        let txt = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef  frp_0.61.1_windows_amd64.zip\nfedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210  frp_0.61.1_windows_arm64.zip\n";
        assert_eq!(
            parse_sha256_for_asset(txt, "frp_0.61.1_windows_amd64.zip").as_deref(),
            Some("0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef")
        );
    }

    #[test]
    fn validates_https_and_github_host_policy() {
        assert!(validate_download_url(
            "https://github.com/fatedier/frp/releases/download/v0.61.1/frp_0.61.1_windows_amd64.zip",
            false
        )
        .is_ok());
        assert!(validate_download_url("http://github.com/file.zip", false).is_err());
        assert!(validate_download_url("https://mirror.example.com/file.zip", false).is_err());
        assert!(validate_download_url("https://mirror.example.com/file.zip", true).is_ok());
    }

    #[test]
    fn validates_proxy_urls_and_acceleration_prefixes() {
        assert!(validate_proxy_url("http://127.0.0.1:7890").is_ok());
        assert!(validate_proxy_url("socks5h://127.0.0.1:10808").is_ok());
        assert!(validate_proxy_url("ftp://127.0.0.1:21").is_err());
        assert!(validate_proxy_url("http://bad host:7890").is_err());

        let Ok((prefixed, kind)) = resolve_accelerated_url(
            "https://github.com/fatedier/frp/releases/download/v0.72.1/frp_0.72.1_windows_amd64.zip",
            Some("https://gh-proxy.com/"),
            true,
        ) else {
            panic!("expected valid accelerated URL");
        };
        assert_eq!(kind, "custom-mirror");
        assert_eq!(
            prefixed.as_str(),
            "https://gh-proxy.com/https://github.com/fatedier/frp/releases/download/v0.72.1/frp_0.72.1_windows_amd64.zip"
        );

        let Ok((csum, _)) = resolve_accelerated_url(
            "https://github.com/fatedier/frp/releases/download/v0.72.1/frp_sha256_checksums.txt",
            Some("https://ghfast.top"),
            false,
        ) else {
            panic!("expected valid checksum mirror URL");
        };
        assert_eq!(
            csum.as_str(),
            "https://ghfast.top/https://github.com/fatedier/frp/releases/download/v0.72.1/frp_sha256_checksums.txt"
        );
    }
}
