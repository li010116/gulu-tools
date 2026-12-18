use std::path::{Component, Path, PathBuf};
use std::process::Stdio;
use std::time::{SystemTime, UNIX_EPOCH};

use sha2::{Digest, Sha256};

use crate::core::error::{AppError, AppResult, ErrorCode};
use crate::storage::frp_db::FrpDatabase;

use super::downloads::{
    build_frp_http_client, validate_download_url, validate_mirror_prefix, FrpNetworkOptions,
};
use super::dto::{
    BinaryHealthDto, FrpMirrorProbeResultDto, FrpMirrorProbeTargetDto, MigrateBinariesResultDto,
    ReleaseAssetDto, ReleaseInfoDto,
};
use super::models::InstalledVersionRecord;

const GITHUB_RELEASES_ATOM: &str = "https://github.com/fatedier/frp/releases.atom";

pub fn host_windows_arch() -> &'static str {
    if cfg!(target_arch = "aarch64") {
        "windows-arm64"
    } else {
        "windows-amd64"
    }
}

pub struct DirectVersionSpec {
    pub tag_name: String,
    pub version: String,
    pub arch: String,
    pub asset_name: String,
    pub download_url: String,
    pub checksums_url: String,
}

/// Validates and constructs official GitHub release URLs directly from a version string (no API query needed).
pub fn build_direct_version_specs(
    raw_version: &str,
    raw_arch: Option<&str>,
) -> AppResult<DirectVersionSpec> {
    let trimmed = raw_version.trim();
    let ver = trimmed
        .strip_prefix('v')
        .or_else(|| trimmed.strip_prefix('V'))
        .unwrap_or(trimmed);
    let valid_ver = !ver.is_empty()
        && ver.len() <= 32
        && ver
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '.' || c == '-')
        && ver.contains('.')
        && ver.chars().next().is_some_and(|c| c.is_ascii_digit());
    if !valid_ver {
        return Err(
            AppError::new(ErrorCode::InvalidArgument).with_message_key("frp:errors.invalidVersion")
        );
    }

    let arch = match raw_arch.map(str::trim).filter(|s| !s.is_empty()) {
        None => host_windows_arch().to_string(),
        Some("windows-amd64") => "windows-amd64".to_string(),
        Some("windows-arm64") => "windows-arm64".to_string(),
        Some("windows-386") => "windows-386".to_string(),
        _ => {
            return Err(AppError::new(ErrorCode::InvalidArgument)
                .with_message_key("frp:errors.unsupportedArch"));
        }
    };
    let arch_underscore = arch.replace('-', "_");
    let tag_name = format!("v{ver}");
    let asset_name = format!("frp_{ver}_{arch_underscore}.zip");
    let download_url =
        format!("https://github.com/fatedier/frp/releases/download/{tag_name}/{asset_name}");
    let checksums_url = format!(
        "https://github.com/fatedier/frp/releases/download/{tag_name}/frp_sha256_checksums.txt"
    );

    Ok(DirectVersionSpec {
        tag_name,
        version: ver.to_string(),
        arch,
        asset_name,
        download_url,
        checksums_url,
    })
}

/// Resolves and validates the storage directory for `frpc.exe` binaries (default or user-specified).
pub fn resolve_binaries_root(
    frp_root: &Path,
    custom_dir: Option<&str>,
    ensure_writable: bool,
) -> AppResult<PathBuf> {
    let default_dir = frp_root.join("binaries");
    let trimmed = custom_dir.map(str::trim).unwrap_or("");
    let target = if trimmed.is_empty() {
        default_dir
    } else {
        let candidate = PathBuf::from(trimmed);
        if !candidate.is_absolute()
            || candidate
                .components()
                .any(|c| matches!(c, Component::ParentDir))
        {
            return Err(AppError::new(ErrorCode::InvalidArgument)
                .with_message_key("frp:errors.unsafeBinariesDir"));
        }

        let norm = trimmed
            .replace('/', "\\")
            .trim_end_matches('\\')
            .to_ascii_lowercase();
        let is_drive_root = norm.len() == 2 && norm.ends_with(':');
        let is_protected_windows_dir = is_drive_root
            || norm == r"c:\windows"
            || norm.starts_with(r"c:\windows\")
            || norm == r"c:\program files"
            || norm.starts_with(r"c:\program files\")
            || norm == r"c:\program files (x86)"
            || norm.starts_with(r"c:\program files (x86)\")
            || norm == r"c:\programdata"
            || norm.starts_with(r"c:\programdata\");
        if is_protected_windows_dir {
            return Err(AppError::new(ErrorCode::PermissionDenied)
                .with_message_key("frp:errors.unsafeBinariesDir"));
        }
        candidate
    };

    if ensure_writable {
        std::fs::create_dir_all(&target).map_err(|e| {
            AppError::new(ErrorCode::PermissionDenied)
                .with_message_key("frp:errors.binariesDirNotWritable")
                .with_source(e)
        })?;
        let probe_path = target.join(format!(".dt_write_probe_{}", std::process::id()));
        std::fs::write(&probe_path, b"ok").map_err(|e| {
            AppError::new(ErrorCode::PermissionDenied)
                .with_message_key("frp:errors.binariesDirNotWritable")
                .with_source(e)
        })?;
        let _ = std::fs::remove_file(&probe_path);
    }

    Ok(target)
}

fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

pub fn detect_windows_asset_arch(asset_name: &str) -> Option<&'static str> {
    let lower = asset_name.to_ascii_lowercase();
    if !lower.ends_with(".zip") {
        return None;
    }
    if lower.contains("windows_amd64") || lower.contains("windows-amd64") {
        Some("windows-amd64")
    } else if lower.contains("windows_arm64") || lower.contains("windows-arm64") {
        Some("windows-arm64")
    } else if lower.contains("windows_386") || lower.contains("windows-386") {
        Some("windows-386")
    } else {
        None
    }
}

pub fn compute_file_sha256(path: &Path) -> AppResult<String> {
    let mut file =
        std::fs::File::open(path).map_err(|e| AppError::new(ErrorCode::NotFound).with_source(e))?;
    let mut hasher = Sha256::new();
    std::io::copy(&mut file, &mut hasher).map_err(|e| AppError::internal().with_source(e))?;
    Ok(format!("{:x}", hasher.finalize()))
}

pub async fn probe_frpc_binary_version(bin_path: &Path) -> AppResult<String> {
    if !bin_path.is_file() {
        return Err(AppError::new(ErrorCode::NotFound).with_message_key("frp:errors.binaryMissing"));
    }
    let mut cmd = tokio::process::Command::new(bin_path);
    cmd.arg("--version")
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    #[cfg(target_os = "windows")]
    {
        cmd.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
    }

    let output = tokio::time::timeout(std::time::Duration::from_secs(15), cmd.output())
        .await
        .map_err(|_| AppError::new(ErrorCode::Timeout))?
        .map_err(|e| AppError::new(ErrorCode::PermissionDenied).with_source(e))?;

    if !output.status.success() {
        return Err(AppError::new(ErrorCode::InvalidArgument)
            .with_message_key("frp:errors.invalidFrpcBinary"));
    }

    let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
    let line = stdout.lines().next().unwrap_or("").trim().to_string();
    if line.is_empty() || line.len() > 64 {
        return Err(AppError::new(ErrorCode::InvalidArgument)
            .with_message_key("frp:errors.invalidFrpcBinary"));
    }
    Ok(line)
}

fn unescape_xml_entities(input: &str) -> String {
    input
        .replace("&amp;", "&")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&#39;", "'")
        .replace("&apos;", "'")
}

fn extract_xml_tag_text(block: &str, tag: &str) -> Option<String> {
    let open_prefix = format!("<{tag}");
    let start_tag = block.find(&open_prefix)?;
    let after_open = &block[start_tag + open_prefix.len()..];
    let gt_pos = after_open.find('>')?;
    let content_start = start_tag + open_prefix.len() + gt_pos + 1;
    let close_tag = format!("</{tag}>");
    let end_rel = block[content_start..].find(&close_tag)?;
    let raw = block[content_start..content_start + end_rel].trim();
    Some(unescape_xml_entities(raw))
}

fn extract_atom_link_href(block: &str) -> Option<String> {
    let mut rest = block;
    while let Some(pos) = rest.find("<link") {
        let after = &rest[pos + 5..];
        let end = after.find('>')?;
        let attrs = &after[..end];
        if let Some(href_pos) = attrs.find("href=\"") {
            let val_start = href_pos + 6;
            if let Some(val_end) = attrs[val_start..].find('"') {
                return Some(unescape_xml_entities(
                    &attrs[val_start..val_start + val_end],
                ));
            }
        }
        rest = &after[end + 1..];
    }
    None
}

fn is_prerelease_tag(tag_name: &str) -> bool {
    let lower = tag_name.to_ascii_lowercase();
    lower.contains("-alpha")
        || lower.contains("-beta")
        || lower.contains("-rc")
        || lower.contains("-pre")
}

/// Parses GitHub's `releases.atom` feed into `ReleaseInfoDto` without calling `api.github.com`.
pub fn parse_frp_releases_atom(
    xml: &str,
    include_prereleases: bool,
) -> AppResult<Vec<ReleaseInfoDto>> {
    let mut results = Vec::new();
    let mut rest = xml;
    let mut saw_entry = false;

    while let Some(start) = rest.find("<entry>") {
        let after_start = &rest[start + 7..];
        let Some(end) = after_start.find("</entry>") else {
            break;
        };
        saw_entry = true;
        let entry = &after_start[..end];
        rest = &after_start[end + 8..];

        let html_url = extract_atom_link_href(entry).unwrap_or_default();
        let id_text = extract_xml_tag_text(entry, "id").unwrap_or_default();
        let title = extract_xml_tag_text(entry, "title").unwrap_or_default();
        let published_at = extract_xml_tag_text(entry, "updated").unwrap_or_default();
        let body = extract_xml_tag_text(entry, "content").unwrap_or_default();

        let tag_from_link = html_url
            .rsplit("/releases/tag/")
            .next()
            .filter(|s| !s.is_empty() && *s != html_url)
            .map(str::trim);
        let tag_from_id = id_text
            .rsplit('/')
            .next()
            .filter(|s| !s.is_empty())
            .map(str::trim);

        let raw_tag = tag_from_link
            .or(tag_from_id)
            .or_else(|| {
                let t = title.trim();
                if t.is_empty() {
                    None
                } else {
                    Some(t)
                }
            })
            .unwrap_or("");
        if raw_tag.is_empty() {
            continue;
        }

        let tag_name = if raw_tag.starts_with('v') || raw_tag.starts_with('V') {
            raw_tag.to_string()
        } else {
            format!("v{raw_tag}")
        };
        let prerelease = is_prerelease_tag(&tag_name);
        if !include_prereleases && prerelease {
            continue;
        }

        let version = tag_name
            .trim_start_matches('v')
            .trim_start_matches('V')
            .to_string();

        let mut assets = Vec::new();
        let mut checksums_url = None;
        for arch in ["windows-amd64", "windows-arm64"] {
            if let Ok(spec) = build_direct_version_specs(&version, Some(arch)) {
                if checksums_url.is_none() {
                    checksums_url = Some(spec.checksums_url);
                }
                assets.push(ReleaseAssetDto {
                    name: spec.asset_name,
                    arch: spec.arch,
                    download_url: spec.download_url,
                    size_bytes: 0,
                    official_digest: None,
                });
            }
        }
        if assets.is_empty() {
            continue;
        }

        let resolved_html_url = if html_url.is_empty() {
            format!("https://github.com/fatedier/frp/releases/tag/{tag_name}")
        } else {
            html_url
        };

        results.push(ReleaseInfoDto {
            tag_name: tag_name.clone(),
            version,
            name: if title.is_empty() { tag_name } else { title },
            prerelease,
            published_at,
            html_url: resolved_html_url,
            body,
            checksums_url,
            assets,
        });
    }

    if !saw_entry {
        return Err(AppError::new(ErrorCode::NetworkError)
            .with_message_key("frp:errors.releaseFetchFailed")
            .with_params(serde_json::json!({ "detail": "empty or invalid Atom feed" })));
    }

    Ok(results)
}

fn mirror_supports_github_web(prefix: &str) -> bool {
    reqwest::Url::parse(prefix)
        .ok()
        .and_then(|u| u.host_str().map(|h| h.to_ascii_lowercase()))
        .is_some_and(|host| {
            !matches!(host.as_str(), "ghfast.top" | "gh.ddlc.top" | "git.yylx.win")
                && !host.ends_with(".ghfast.top")
        })
}

const PROBE_DOWNLOAD_TEST_URL: &str =
    "https://github.com/fatedier/frp/releases/download/v0.72.1/frp_sha256_checksums.txt";

/// Probes candidate GitHub mirrors (or direct GitHub) concurrently for both release list and file download reachability.
pub async fn probe_frp_mirrors(
    targets: Vec<FrpMirrorProbeTargetDto>,
    network: &FrpNetworkOptions,
) -> AppResult<Vec<FrpMirrorProbeResultDto>> {
    let client = build_frp_http_client(network, 8)?;
    let mut join_set = tokio::task::JoinSet::new();

    for (idx, target) in targets.iter().cloned().enumerate() {
        let client = client.clone();
        join_set.spawn(async move {
            let trimmed_mirror = target
                .mirror_url
                .as_deref()
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .map(ToOwned::to_owned);

            let prefix = match trimmed_mirror.as_deref() {
                Some(raw) => match validate_mirror_prefix(raw) {
                    Ok(p) => Some(p),
                    Err(e) => {
                        return (
                            idx,
                            FrpMirrorProbeResultDto {
                                id: target.id,
                                label: target.label,
                                mirror_url: target.mirror_url,
                                list_reachable: false,
                                list_status: None,
                                download_reachable: false,
                                download_status: None,
                                latency_ms: None,
                                error_detail: Some(e.message_key),
                            },
                        );
                    }
                },
                None => None,
            };

            let dl_url = match prefix.as_deref() {
                Some(p) => format!("{p}/{PROBE_DOWNLOAD_TEST_URL}"),
                None => PROBE_DOWNLOAD_TEST_URL.to_string(),
            };
            let list_url = match prefix.as_deref() {
                Some(p) if mirror_supports_github_web(p) => {
                    Some(format!("{p}/{GITHUB_RELEASES_ATOM}"))
                }
                Some(_) => None,
                None => Some(GITHUB_RELEASES_ATOM.to_string()),
            };

            let started = std::time::Instant::now();
            let dl_fut = client.get(&dl_url).send();
            let list_fut = async {
                match list_url {
                    Some(ref u) => Some(client.get(u).send().await),
                    None => None,
                }
            };

            let (dl_res, list_res) = tokio::join!(dl_fut, list_fut);
            let elapsed_ms = started.elapsed().as_millis() as u64;

            let (download_reachable, download_status, dl_err) = match dl_res {
                Ok(resp) => {
                    let code = resp.status().as_u16();
                    let ok = resp.status().is_success();
                    (
                        ok,
                        Some(code),
                        if ok {
                            None
                        } else {
                            Some(format!("HTTP {code}"))
                        },
                    )
                }
                Err(e) => (false, None, Some(e.to_string())),
            };

            let (list_reachable, list_status) = match list_res {
                Some(Ok(resp)) => {
                    let code = resp.status().as_u16();
                    (resp.status().is_success(), Some(code))
                }
                Some(Err(_)) | None => (false, None),
            };

            (
                idx,
                FrpMirrorProbeResultDto {
                    id: target.id,
                    label: target.label,
                    mirror_url: target.mirror_url,
                    list_reachable,
                    list_status,
                    download_reachable,
                    download_status,
                    latency_ms: if download_reachable || list_reachable {
                        Some(elapsed_ms)
                    } else {
                        None
                    },
                    error_detail: dl_err,
                },
            )
        });
    }

    let mut ordered: Vec<Option<FrpMirrorProbeResultDto>> = vec![None; targets.len()];
    while let Some(joined) = join_set.join_next().await {
        if let Ok((idx, res)) = joined {
            if idx < ordered.len() {
                ordered[idx] = Some(res);
            }
        }
    }

    Ok(ordered.into_iter().flatten().collect())
}

pub async fn fetch_official_frp_releases(
    cache_file: Option<&Path>,
    include_prereleases: bool,
    network: &FrpNetworkOptions,
) -> AppResult<Vec<ReleaseInfoDto>> {
    let client = build_frp_http_client(network, 15)?;

    let mut candidate_urls: Vec<String> = Vec::new();
    if let Some(raw) = network.mirror_url.as_deref().map(str::trim) {
        if !raw.is_empty() && !raw.to_ascii_lowercase().ends_with(".zip") {
            let prefix = validate_mirror_prefix(raw)?;
            if mirror_supports_github_web(&prefix) {
                let combined = format!("{prefix}/{GITHUB_RELEASES_ATOM}");
                candidate_urls.push(validate_download_url(&combined, true)?.to_string());
            }
        }
    }
    candidate_urls.push(GITHUB_RELEASES_ATOM.to_string());

    let mut last_err: Option<AppError> = None;
    let mut mapped: Option<Vec<ReleaseInfoDto>> = None;

    for url in &candidate_urls {
        let resp = match client.get(url).send().await {
            Ok(r) => r,
            Err(e) => {
                last_err = Some(
                    AppError::new(ErrorCode::NetworkError)
                        .with_message_key("frp:errors.releaseFetchFailed")
                        .with_params(serde_json::json!({ "detail": e.to_string() })),
                );
                continue;
            }
        };

        if !resp.status().is_success() {
            last_err = Some(
                AppError::new(ErrorCode::NetworkError)
                    .with_message_key("frp:errors.releaseFetchFailed")
                    .with_params(serde_json::json!({ "status": resp.status().as_u16() })),
            );
            continue;
        }

        let body = match resp.text().await {
            Ok(t) => t,
            Err(e) => {
                last_err = Some(
                    AppError::new(ErrorCode::NetworkError)
                        .with_message_key("frp:errors.releaseFetchFailed")
                        .with_params(serde_json::json!({ "detail": e.to_string() })),
                );
                continue;
            }
        };

        match parse_frp_releases_atom(&body, include_prereleases) {
            Ok(list) => {
                mapped = Some(list);
                break;
            }
            Err(e) => {
                last_err = Some(e);
            }
        }
    }

    let mapped = match mapped {
        Some(list) => list,
        None => {
            return Err(last_err.unwrap_or_else(|| {
                AppError::new(ErrorCode::NetworkError)
                    .with_message_key("frp:errors.releaseFetchFailed")
            }));
        }
    };

    if let Some(cf) = cache_file {
        if let Some(parent) = cf.parent() {
            let _ = std::fs::create_dir_all(parent);
        }
        if let Ok(json) = serde_json::to_string_pretty(&mapped) {
            let _ = std::fs::write(cf, json);
        }
    }

    Ok(mapped)
}

pub fn load_cached_releases(cache_file: &Path) -> Vec<ReleaseInfoDto> {
    std::fs::read_to_string(cache_file)
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default()
}

pub fn list_installed_versions(db: &FrpDatabase) -> AppResult<Vec<InstalledVersionRecord>> {
    let rows = db.list_versions()?;
    let mut versions = Vec::new();
    for row in rows {
        if let Ok(v) = serde_json::from_str::<InstalledVersionRecord>(&row.payload_json) {
            versions.push(v);
        }
    }
    versions.sort_by_key(|b| std::cmp::Reverse(b.installed_at_ms));
    Ok(versions)
}

pub fn check_binary_health(record: &InstalledVersionRecord) -> BinaryHealthDto {
    let path = Path::new(&record.binary_path);
    if !path.is_file() {
        return BinaryHealthDto {
            version_id: record.id.clone(),
            exists: false,
            detected_version: None,
            actual_sha256: None,
            hash_matches_record: false,
            possibly_quarantined: true,
            message_key: "frp:versions.binaryMissingQuarantineHint".to_string(),
        };
    }

    match compute_file_sha256(path) {
        Ok(actual) => {
            let matches = actual.eq_ignore_ascii_case(&record.sha256);
            BinaryHealthDto {
                version_id: record.id.clone(),
                exists: true,
                detected_version: Some(record.version.clone()),
                actual_sha256: Some(actual),
                hash_matches_record: matches,
                possibly_quarantined: false,
                message_key: if matches {
                    "frp:versions.binaryHealthy".to_string()
                } else {
                    "frp:versions.binaryModifiedMismatch".to_string()
                },
            }
        }
        Err(_) => BinaryHealthDto {
            version_id: record.id.clone(),
            exists: true,
            detected_version: None,
            actual_sha256: None,
            hash_matches_record: false,
            possibly_quarantined: true,
            message_key: "frp:versions.binaryAccessBlockedHint".to_string(),
        },
    }
}

pub async fn import_local_frpc_binary(
    db: &FrpDatabase,
    binaries_root: &Path,
    source_path: &Path,
    set_as_default: bool,
) -> AppResult<InstalledVersionRecord> {
    if !source_path.is_file() {
        return Err(AppError::new(ErrorCode::NotFound).with_message_key("frp:errors.binaryMissing"));
    }
    let version = probe_frpc_binary_version(source_path).await?;
    let sha256 = compute_file_sha256(source_path)?;
    let arch = host_windows_arch().to_string();
    let short_hash: String = sha256.chars().take(8).collect();
    let id = format!("local-{version}-{short_hash}");
    let dest_dir = binaries_root.join(&id).join(&arch);
    std::fs::create_dir_all(&dest_dir).map_err(|e| AppError::internal().with_source(e))?;
    let dest_bin = dest_dir.join("frpc.exe");
    std::fs::copy(source_path, &dest_bin).map_err(|e| AppError::internal().with_source(e))?;

    let existing = list_installed_versions(db)?;
    let should_default = set_as_default || existing.is_empty();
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
        id: id.clone(),
        version,
        tag_name: "local".to_string(),
        arch,
        binary_path: dest_bin.to_string_lossy().into_owned(),
        source_kind: "local-import".to_string(),
        source_url: Some(source_path.to_string_lossy().into_owned()),
        sha256,
        official_digest: None,
        official_verified: false,
        verification_note: "Imported locally; official release provenance not verifiable."
            .to_string(),
        is_prerelease: false,
        is_default: should_default,
        installed_at_ms: now,
    };
    let json = serde_json::to_string(&record).map_err(|e| AppError::internal().with_source(e))?;
    db.upsert_version(&record.id, &json, now)?;
    Ok(record)
}

pub fn set_default_version(db: &FrpDatabase, version_id: &str) -> AppResult<()> {
    let existing = list_installed_versions(db)?;
    if !existing.iter().any(|v| v.id == version_id) {
        return Err(AppError::new(ErrorCode::NotFound));
    }
    let now = now_ms();
    for mut v in existing {
        let next = v.id == version_id;
        if v.is_default != next {
            v.is_default = next;
            let json =
                serde_json::to_string(&v).map_err(|e| AppError::internal().with_source(e))?;
            db.upsert_version(&v.id, &json, now)?;
        }
    }
    Ok(())
}

pub fn version_binary_dir(binaries_root: &Path, version_id: &str, arch: &str) -> PathBuf {
    binaries_root.join(version_id).join(arch)
}

/// Migrates all installed FRPC binaries into `target_binaries_root` using copy -> SHA256 verify -> DB update -> cleanup old.
pub fn migrate_installed_binaries(
    db: &FrpDatabase,
    target_binaries_root: &Path,
) -> AppResult<MigrateBinariesResultDto> {
    let versions = list_installed_versions(db)?;
    let now = now_ms();
    let mut migrated_count = 0usize;
    let mut skipped_count = 0usize;
    let mut failed_items = Vec::new();

    for mut rec in versions {
        let src_bin = PathBuf::from(&rec.binary_path);
        if !src_bin.is_file() {
            failed_items.push(format!(
                "{}: source binary missing ({})",
                rec.id, rec.binary_path
            ));
            continue;
        }

        let target_subdir = if rec.id.starts_with("local-") {
            target_binaries_root.join(&rec.id).join(&rec.arch)
        } else {
            target_binaries_root
                .join(format!("v{}", rec.version))
                .join(&rec.arch)
        };
        let target_bin = target_subdir.join("frpc.exe");

        let same_location = std::fs::canonicalize(&src_bin).ok()
            == std::fs::canonicalize(&target_bin).ok()
            || src_bin == target_bin;
        if same_location {
            skipped_count += 1;
            continue;
        }

        if let Err(err) = std::fs::create_dir_all(&target_subdir) {
            failed_items.push(format!("{}: failed to create target dir ({err})", rec.id));
            continue;
        }

        if let Err(err) = std::fs::copy(&src_bin, &target_bin) {
            failed_items.push(format!("{}: copy failed ({err})", rec.id));
            continue;
        }

        let copied_sha = match compute_file_sha256(&target_bin) {
            Ok(h) => h,
            Err(err) => {
                let _ = std::fs::remove_file(&target_bin);
                failed_items.push(format!("{}: hash verification failed ({err})", rec.id));
                continue;
            }
        };

        if !rec.sha256.is_empty() && !copied_sha.eq_ignore_ascii_case(&rec.sha256) {
            let _ = std::fs::remove_file(&target_bin);
            failed_items.push(format!("{}: SHA256 mismatch after copy", rec.id));
            continue;
        }

        if let Some(old_parent) = src_bin.parent() {
            let old_license = old_parent.join("LICENSE");
            if old_license.is_file() {
                let _ = std::fs::copy(&old_license, target_subdir.join("LICENSE"));
            }
        }

        rec.binary_path = target_bin.to_string_lossy().into_owned();
        let json = match serde_json::to_string(&rec) {
            Ok(j) => j,
            Err(err) => {
                failed_items.push(format!("{}: serialize failed ({err})", rec.id));
                continue;
            }
        };
        if let Err(err) = db.upsert_version(&rec.id, &json, now) {
            failed_items.push(format!("{}: database update failed ({err})", rec.id));
            continue;
        }

        // Remove old binary only after DB record safely points to the verified copy
        let _ = std::fs::remove_file(&src_bin);
        if let Some(old_parent) = src_bin.parent() {
            let _ = std::fs::remove_file(old_parent.join("LICENSE"));
            let _ = std::fs::remove_dir(old_parent);
            if let Some(grand_parent) = old_parent.parent() {
                let _ = std::fs::remove_dir(grand_parent);
            }
        }

        migrated_count += 1;
    }

    Ok(MigrateBinariesResultDto {
        target_dir: target_binaries_root.to_string_lossy().into_owned(),
        migrated_count,
        skipped_count,
        failed_items,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn detects_windows_architectures_from_release_asset_names() {
        assert_eq!(
            detect_windows_asset_arch("frp_0.61.1_windows_amd64.zip"),
            Some("windows-amd64")
        );
        assert_eq!(
            detect_windows_asset_arch("frp_0.61.1_windows_arm64.zip"),
            Some("windows-arm64")
        );
        assert_eq!(
            detect_windows_asset_arch("frp_0.61.1_linux_amd64.tar.gz"),
            None
        );
    }

    #[test]
    fn validates_binaries_dir_and_migrates_installed_versions() {
        let base = PathBuf::from(r"C:\Temp\frp");
        assert!(resolve_binaries_root(&base, Some(r"relative\dir"), false).is_err());
        assert!(resolve_binaries_root(&base, Some(r"C:\Windows\System32"), false).is_err());
        assert!(resolve_binaries_root(&base, Some(r"C:\"), false).is_err());

        let root_tmp = std::env::temp_dir().join(format!("dt_frp_mig_{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root_tmp);
        let old_dir = root_tmp.join("old").join("v0.72.1").join("windows-amd64");
        let new_root = root_tmp.join("new_binaries");
        assert!(std::fs::create_dir_all(&old_dir).is_ok());
        let old_bin = old_dir.join("frpc.exe");
        assert!(std::fs::write(&old_bin, b"dummy-frpc-binary").is_ok());
        let Ok(sha) = compute_file_sha256(&old_bin) else {
            panic!("failed to compute sha256");
        };

        let Ok(db) = FrpDatabase::open(root_tmp.join("frp.db")) else {
            panic!("failed to open test db");
        };
        let rec = InstalledVersionRecord {
            id: "v0.72.1-windows-amd64".to_string(),
            version: "0.72.1".to_string(),
            tag_name: "v0.72.1".to_string(),
            arch: "windows-amd64".to_string(),
            binary_path: old_bin.to_string_lossy().into_owned(),
            source_kind: "github-release".to_string(),
            source_url: None,
            sha256: sha.clone(),
            official_digest: None,
            official_verified: false,
            verification_note: "test".to_string(),
            is_prerelease: false,
            is_default: true,
            installed_at_ms: 1,
        };
        let Ok(rec_json) = serde_json::to_string(&rec) else {
            panic!("failed to serialize record");
        };
        assert!(db.upsert_version(&rec.id, &rec_json, 1).is_ok());

        let Ok(resolved) = resolve_binaries_root(&base, Some(&new_root.to_string_lossy()), true)
        else {
            panic!("expected valid binaries root");
        };
        assert_eq!(resolved, new_root);

        let Ok(res) = migrate_installed_binaries(&db, &resolved) else {
            panic!("expected migration success");
        };
        assert_eq!(res.migrated_count, 1);
        assert_eq!(res.skipped_count, 0);
        assert!(res.failed_items.is_empty());
        assert!(!old_bin.exists());

        let Ok(updated) = list_installed_versions(&db) else {
            panic!("expected version list");
        };
        assert_eq!(
            PathBuf::from(&updated[0].binary_path),
            new_root
                .join("v0.72.1")
                .join("windows-amd64")
                .join("frpc.exe")
        );
        assert!(PathBuf::from(&updated[0].binary_path).is_file());

        let Ok(spec) = build_direct_version_specs("v0.72.1", Some("windows-amd64")) else {
            panic!("expected valid version spec");
        };
        assert_eq!(spec.version, "0.72.1");
        assert_eq!(spec.asset_name, "frp_0.72.1_windows_amd64.zip");
        assert!(build_direct_version_specs("../evil", None).is_err());

        drop(db);
        let _ = std::fs::remove_dir_all(&root_tmp);
    }

    #[test]
    fn parses_github_releases_atom_without_api() {
        let sample_atom = r#"<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <entry>
    <id>tag:github.com,2008:Repository/48378947/v0.72.1</id>
    <updated>2026-12-11T16:18:37Z</updated>
    <link rel="alternate" type="text/html" href="https://github.com/fatedier/frp/releases/tag/v0.72.1"/>
    <title>v0.72.1</title>
    <content type="html">&lt;p&gt;Fix &amp;amp; improve&lt;/p&gt;</content>
  </entry>
  <entry>
    <id>tag:github.com,2008:Repository/48378947/v0.73.0-beta.1</id>
    <updated>2026-12-12T10:00:00Z</updated>
    <link rel="alternate" type="text/html" href="https://github.com/fatedier/frp/releases/tag/v0.73.0-beta.1"/>
    <title>v0.73.0-beta.1</title>
    <content type="html"></content>
  </entry>
</feed>"#;

        let stable_only = parse_frp_releases_atom(sample_atom, false)
            .unwrap_or_else(|e| panic!("expected stable releases: {:?}", e));
        assert_eq!(stable_only.len(), 1);
        assert_eq!(stable_only[0].tag_name, "v0.72.1");
        assert_eq!(stable_only[0].version, "0.72.1");
        assert!(!stable_only[0].prerelease);
        assert_eq!(stable_only[0].body, "<p>Fix &amp; improve</p>");
        assert_eq!(
            stable_only[0].checksums_url.as_deref(),
            Some("https://github.com/fatedier/frp/releases/download/v0.72.1/frp_sha256_checksums.txt")
        );
        assert_eq!(stable_only[0].assets.len(), 2);
        assert_eq!(
            stable_only[0].assets[0].name,
            "frp_0.72.1_windows_amd64.zip"
        );

        let with_pre = parse_frp_releases_atom(sample_atom, true)
            .unwrap_or_else(|e| panic!("expected all releases: {:?}", e));
        assert_eq!(with_pre.len(), 2);
        assert!(with_pre[1].prerelease);

        assert!(parse_frp_releases_atom("<html>403 Forbidden</html>", true).is_err());
        assert!(mirror_supports_github_web("https://gh-proxy.com"));
        assert!(!mirror_supports_github_web("https://ghfast.top"));
        assert!(!mirror_supports_github_web("https://gh.ddlc.top"));
        assert!(!mirror_supports_github_web("https://git.yylx.win"));
    }
}
