use std::collections::{BTreeMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use serde::Deserialize;
use tauri::{AppHandle, Manager, State};

use crate::core::error::{AppError, AppResult, ErrorCode};
use crate::core::tasks::{TaskManagerState, TaskStatus};
use crate::platform::windows::dialog::{
    open_directory_in_explorer, pick_folder_dialog, pick_open_file_multi_dialog,
    pick_save_file_multi_dialog,
};
use crate::platform::windows::frp_credentials::{
    CredentialKind, CredentialMetadataDto, CredentialStorageBackend,
};
use crate::platform::windows::frp_service::{
    new_service_manifest, query_frp_service_status, run_elevated_service_ctl, service_name_for_id,
    validate_service_id, FrpServiceStatusDto,
};

use super::compatibility::resolve_version_capabilities;
use super::configuration::{
    apply_source_to_profile, decrypt_portable_bundle, encrypt_portable_bundle,
    parse_import_preview, redact_sensitive_text, render_profile_to_source, validate_profile_static,
    PortableBundlePayload, RenderSecretMode,
};
use super::diagnostics::run_profile_diagnostics;
use super::downloads::{download_and_install_frpc, DownloadInstallParams, FrpNetworkOptions};
use super::dto::{
    BatchActionItemResultDto, BinaryHealthDto, DiagnosticReportDto, ExportResultDto,
    ExternalFrpcProcessDto, FrpLogEntryDto, FrpMirrorProbeResultDto, FrpMirrorProbeTargetDto,
    FrpTemplateDto, FrpWorkspaceSnapshotDto, FrpsDashboardSnapshotDto, ImportPreviewDto,
    MigrateBinariesResultDto, ProfileHistoryBundleDto, ProfileRuntimeStateDto, ReleaseInfoDto,
    ValidationIssueDto, ValidationReportDto, VersionCapabilitiesDto,
};
use super::models::DashboardConnectionConfig;
use super::models::{
    ConfigFormat, FrpcProfile, InstalledVersionRecord, ProfileRunMode, ServerProfile,
    StoredCredentialMeta,
};
use super::server_api::{DashboardClient, ProxyTraffic};
use super::templates::list_builtin_templates;
use super::versions::{
    build_direct_version_specs, check_binary_health, compute_file_sha256,
    fetch_official_frp_releases, host_windows_arch, import_local_frpc_binary,
    list_installed_versions, load_cached_releases, migrate_installed_binaries, probe_frp_mirrors,
    resolve_binaries_root, set_default_version,
};
use super::FrpModuleState;

fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

fn validate_entity_id(id: &str) -> AppResult<()> {
    let ok = !id.is_empty()
        && id.len() <= 96
        && id
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_');
    if !ok {
        return Err(AppError::new(ErrorCode::InvalidArgument));
    }
    Ok(())
}

fn load_all_servers(state: &FrpModuleState) -> AppResult<Vec<ServerProfile>> {
    let sup = state.supervisor()?;
    let rows = sup.db().list_servers()?;
    let mut out = Vec::new();
    for r in rows {
        if let Ok(s) = serde_json::from_str::<ServerProfile>(&r.payload_json) {
            out.push(s);
        }
    }
    Ok(out)
}

fn load_all_profiles(state: &FrpModuleState) -> AppResult<Vec<FrpcProfile>> {
    let sup = state.supervisor()?;
    let rows = sup.db().list_profiles()?;
    let mut out = Vec::new();
    for r in rows {
        if let Ok(p) = serde_json::from_str::<FrpcProfile>(&r.payload_json) {
            out.push(p);
        }
    }
    Ok(out)
}

fn load_all_credentials(state: &FrpModuleState) -> AppResult<Vec<CredentialMetadataDto>> {
    let sup = state.supervisor()?;
    let rows = sup.db().list_credentials()?;
    let mut out = Vec::new();
    for r in rows {
        if let Ok(meta) = serde_json::from_str::<StoredCredentialMeta>(&r.payload_json) {
            out.push(CredentialMetadataDto {
                has_secret: sup.creds().has_secret(&meta.id),
                target_name: crate::platform::windows::frp_credentials::credential_target_name(
                    &meta.id,
                ),
                id: meta.id,
                label: meta.label,
                kind: meta.kind,
                backend: meta.backend,
                created_at_ms: meta.created_at_ms,
                updated_at_ms: meta.updated_at_ms,
            });
        }
    }
    Ok(out)
}

#[tauri::command]
pub fn frp_get_workspace_snapshot(
    state: State<'_, FrpModuleState>,
) -> AppResult<FrpWorkspaceSnapshotDto> {
    let sup = state.supervisor()?;
    let servers = load_all_servers(&state)?;
    let profiles = load_all_profiles(&state)?;
    let versions = list_installed_versions(sup.db())?;
    let credentials = load_all_credentials(&state)?;
    let runtimes = sup.list_runtime_states();
    let external_processes = sup.scan_external_frpc_processes();
    let mut service_statuses = Vec::new();
    for p in &profiles {
        if p.run_mode == ProfileRunMode::WindowsService {
            if let Ok(st) = query_frp_service_status(&p.id) {
                service_statuses.push(st);
            }
        }
    }
    let operations = sup.db().list_operations(100)?;
    Ok(FrpWorkspaceSnapshotDto {
        servers,
        profiles,
        versions,
        credentials,
        runtimes,
        external_processes,
        service_statuses,
        operations,
        host_arch: host_windows_arch().to_string(),
    })
}

#[tauri::command]
pub fn frp_save_server(
    state: State<'_, FrpModuleState>,
    mut server: ServerProfile,
) -> AppResult<ServerProfile> {
    validate_entity_id(&server.id)?;
    let sup = state.supervisor()?;
    let ts = now_ms();
    if server.created_at_ms == 0 {
        server.created_at_ms = ts;
    }
    server.updated_at_ms = ts;
    let json = serde_json::to_string(&server).map_err(|e| AppError::internal().with_source(e))?;
    sup.db().upsert_server(&server.id, &json, ts)?;
    let _ = sup.db().record_operation(
        "server",
        &server.id,
        &server.name,
        "save",
        "ok",
        &format!("{}:{}", server.server_addr, server.server_port),
        ts,
    );
    Ok(server)
}

#[tauri::command]
pub fn frp_delete_server(state: State<'_, FrpModuleState>, server_id: String) -> AppResult<()> {
    validate_entity_id(&server_id)?;
    let sup = state.supervisor()?;
    let profiles = load_all_profiles(&state)?;
    if profiles
        .iter()
        .any(|p| p.server_id.as_deref() == Some(server_id.as_str()))
    {
        return Err(AppError::new(ErrorCode::ResourceBusy)
            .with_message_key("frp:errors.serverReferencedByProfile"));
    }
    sup.db().delete_server(&server_id)?;
    let _ = sup.db().record_operation(
        "server",
        &server_id,
        &server_id,
        "delete",
        "ok",
        "Deleted server profile",
        now_ms(),
    );
    Ok(())
}

#[tauri::command]
pub fn frp_save_profile(
    state: State<'_, FrpModuleState>,
    mut profile: FrpcProfile,
    summary: Option<String>,
) -> AppResult<FrpcProfile> {
    validate_entity_id(&profile.id)?;
    let sup = state.supervisor()?;
    let ts = now_ms();
    if profile.created_at_ms == 0 {
        profile.created_at_ms = ts;
    }
    profile.updated_at_ms = ts;
    profile.config_revision = profile.config_revision.saturating_add(1);

    let runtimes = sup.list_runtime_states();
    let is_running = runtimes.iter().any(|r| {
        r.profile_id == profile.id
            && matches!(
                r.process_state,
                super::dto::ProcessRunState::Running | super::dto::ProcessRunState::Starting
            )
    });
    if is_running {
        profile.pending_restart = true;
    }

    let json = serde_json::to_string(&profile).map_err(|e| AppError::internal().with_source(e))?;
    sup.db().upsert_profile(&profile.id, &json, ts)?;

    let server = match profile.server_id.as_deref() {
        Some(sid) => sup.load_server(sid)?,
        None => None,
    };
    let rendered_redacted = render_profile_to_source(
        &profile,
        server.as_ref(),
        Some(sup.creds()),
        profile.config_format,
        RenderSecretMode::RedactedPreview,
        None,
        None,
    )
    .unwrap_or_default();

    let _ = sup.db().record_config_history(
        &profile.id,
        &format!("{:?}", profile.config_format).to_ascii_lowercase(),
        summary.as_deref().unwrap_or("Saved profile configuration"),
        &redact_sensitive_text(&rendered_redacted),
        ts,
        false,
        25,
    );
    let _ = sup.db().record_operation(
        "profile",
        &profile.id,
        &profile.name,
        "save",
        "ok",
        summary.as_deref().unwrap_or("Updated configuration"),
        ts,
    );
    Ok(profile)
}

#[tauri::command]
pub async fn frp_delete_profile(
    app: AppHandle,
    state: State<'_, FrpModuleState>,
    profile_id: String,
) -> AppResult<()> {
    validate_entity_id(&profile_id)?;
    let sup = state.supervisor()?;
    let profile = sup.load_profile(&profile_id)?;

    if profile.run_mode == ProfileRunMode::WindowsService {
        if let Ok(svc) = query_frp_service_status(&profile_id) {
            if svc.installed {
                return Err(AppError::new(ErrorCode::ResourceBusy)
                    .with_message_key("frp:errors.cannotDeleteServiceProfile"));
            }
        }
    }

    // Ensure any running child process is stopped first
    let _ = sup.stop_profile(&app, &profile_id).await;
    sup.db().delete_profile(&profile_id)?;
    let _ = sup.db().record_operation(
        "profile",
        &profile_id,
        &profile.name,
        "delete",
        "ok",
        "Deleted profile",
        now_ms(),
    );
    Ok(())
}

#[tauri::command]
pub fn frp_save_credential(
    state: State<'_, FrpModuleState>,
    id: String,
    label: String,
    kind: CredentialKind,
    secret_value: String,
) -> AppResult<CredentialMetadataDto> {
    validate_entity_id(&id)?;
    let sup = state.supervisor()?;
    let backend: CredentialStorageBackend = sup.creds().store_secret(&id, &secret_value)?;
    let ts = now_ms();
    let meta = StoredCredentialMeta {
        id: id.clone(),
        label: label.clone(),
        kind,
        backend,
        created_at_ms: ts,
        updated_at_ms: ts,
    };
    let json = serde_json::to_string(&meta).map_err(|e| AppError::internal().with_source(e))?;
    sup.db().upsert_credential(&id, &json, ts)?;
    let _ = sup.db().record_operation(
        "credential",
        &id,
        &label,
        "save",
        "ok",
        "Stored in Windows Credential Manager",
        ts,
    );
    Ok(CredentialMetadataDto {
        id: meta.id,
        label: meta.label,
        kind: meta.kind,
        backend: meta.backend,
        target_name: crate::platform::windows::frp_credentials::credential_target_name(&id),
        has_secret: !secret_value.is_empty(),
        created_at_ms: ts,
        updated_at_ms: ts,
    })
}

#[tauri::command]
pub fn frp_reveal_credential(
    state: State<'_, FrpModuleState>,
    id: String,
) -> AppResult<Option<String>> {
    validate_entity_id(&id)?;
    let sup = state.supervisor()?;
    let val = sup.creds().read_secret(&id)?;
    let _ = sup.db().record_operation(
        "credential",
        &id,
        &id,
        "reveal",
        "ok",
        "User explicitly revealed secret",
        now_ms(),
    );
    Ok(val)
}

#[tauri::command]
pub fn frp_delete_credential(state: State<'_, FrpModuleState>, id: String) -> AppResult<()> {
    validate_entity_id(&id)?;
    let sup = state.supervisor()?;
    let servers = load_all_servers(&state)?;
    let profiles = load_all_profiles(&state)?;

    let in_server = servers.iter().any(|s| {
        s.token_cred_id.as_deref() == Some(id.as_str())
            || s.oidc
                .as_ref()
                .and_then(|o| o.client_secret_cred_id.as_deref())
                == Some(id.as_str())
            || s.dashboard
                .as_ref()
                .and_then(|d| d.password_cred_id.as_deref())
                == Some(id.as_str())
    });
    let in_profile = profiles.iter().any(|p| {
        p.standalone_token_cred_id.as_deref() == Some(id.as_str())
            || p.proxies.iter().any(|px| {
                px.secret_key_cred_id.as_deref() == Some(id.as_str())
                    || px.http_password_cred_id.as_deref() == Some(id.as_str())
                    || px.group_key_cred_id.as_deref() == Some(id.as_str())
            })
            || p.visitors
                .iter()
                .any(|v| v.secret_key_cred_id.as_deref() == Some(id.as_str()))
    });
    if in_server || in_profile {
        return Err(AppError::new(ErrorCode::ResourceBusy)
            .with_message_key("frp:errors.credentialStillReferenced"));
    }

    sup.creds().delete_secret(&id)?;
    sup.db().delete_credential(&id)?;
    Ok(())
}

#[tauri::command]
pub fn frp_get_version_capabilities(version_label: Option<String>) -> VersionCapabilitiesDto {
    resolve_version_capabilities(version_label.as_deref())
}

#[derive(Debug, Clone, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct FrpNetworkRequest {
    pub proxy_mode: Option<String>,
    pub custom_proxy_url: Option<String>,
    pub mirror_url: Option<String>,
}

impl From<Option<FrpNetworkRequest>> for FrpNetworkOptions {
    fn from(value: Option<FrpNetworkRequest>) -> Self {
        match value {
            Some(v) => Self {
                proxy_mode: v.proxy_mode.unwrap_or_else(|| "system".to_string()),
                custom_proxy_url: v.custom_proxy_url,
                mirror_url: v.mirror_url,
            },
            None => Self::default(),
        }
    }
}

#[tauri::command]
pub async fn frp_fetch_releases(
    state: State<'_, FrpModuleState>,
    include_prereleases: bool,
    force_refresh: bool,
    network: Option<FrpNetworkRequest>,
) -> AppResult<Vec<ReleaseInfoDto>> {
    let sup = state.supervisor()?;
    let cache_file = sup.frp_root().join("cache").join("releases.json");
    if !force_refresh && cache_file.is_file() {
        let cached = load_cached_releases(&cache_file);
        if !cached.is_empty() {
            return Ok(cached
                .into_iter()
                .filter(|r| include_prereleases || !r.prerelease)
                .collect());
        }
    }
    let net_opts: FrpNetworkOptions = network.into();
    fetch_official_frp_releases(Some(&cache_file), include_prereleases, &net_opts).await
}

#[tauri::command]
pub async fn frp_probe_mirrors(
    targets: Vec<FrpMirrorProbeTargetDto>,
    network: Option<FrpNetworkRequest>,
) -> AppResult<Vec<FrpMirrorProbeResultDto>> {
    let net_opts: FrpNetworkOptions = network.into();
    probe_frp_mirrors(targets, &net_opts).await
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DownloadVersionRequest {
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
    pub binaries_dir: Option<String>,
    pub proxy_mode: Option<String>,
    pub custom_proxy_url: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DownloadByVersionRequest {
    pub version: String,
    pub arch: Option<String>,
    pub mirror_url: Option<String>,
    pub set_as_default: bool,
    pub binaries_dir: Option<String>,
    pub proxy_mode: Option<String>,
    pub custom_proxy_url: Option<String>,
}

#[tauri::command]
pub async fn frp_download_install_version(
    app: AppHandle,
    state: State<'_, FrpModuleState>,
    request: DownloadVersionRequest,
) -> AppResult<InstalledVersionRecord> {
    let sup = state.supervisor()?;
    let binaries_root =
        resolve_binaries_root(sup.frp_root(), request.binaries_dir.as_deref(), true)?;
    let network = FrpNetworkOptions {
        proxy_mode: request.proxy_mode.unwrap_or_else(|| "system".to_string()),
        custom_proxy_url: request.custom_proxy_url,
        mirror_url: request.mirror_url.clone(),
    };
    let record = download_and_install_frpc(
        app,
        sup.db(),
        DownloadInstallParams {
            tag_name: request.tag_name,
            version: request.version,
            arch: request.arch,
            asset_name: request.asset_name,
            download_url: request.download_url,
            mirror_url: request.mirror_url,
            checksums_url: request.checksums_url,
            official_digest: request.official_digest,
            prerelease: request.prerelease,
            set_as_default: request.set_as_default,
            frp_root: sup.frp_root().to_path_buf(),
            binaries_root,
            network,
        },
    )
    .await?;

    let _ = sup.db().record_operation(
        "version",
        &record.id,
        &record.version,
        "install",
        "ok",
        &record.verification_note,
        now_ms(),
    );
    Ok(record)
}

#[tauri::command]
pub async fn frp_download_by_version(
    app: AppHandle,
    state: State<'_, FrpModuleState>,
    request: DownloadByVersionRequest,
) -> AppResult<InstalledVersionRecord> {
    let sup = state.supervisor()?;
    let spec = build_direct_version_specs(&request.version, request.arch.as_deref())?;
    let binaries_root =
        resolve_binaries_root(sup.frp_root(), request.binaries_dir.as_deref(), true)?;
    let network = FrpNetworkOptions {
        proxy_mode: request.proxy_mode.unwrap_or_else(|| "system".to_string()),
        custom_proxy_url: request.custom_proxy_url,
        mirror_url: request.mirror_url.clone(),
    };
    let record = download_and_install_frpc(
        app,
        sup.db(),
        DownloadInstallParams {
            tag_name: spec.tag_name,
            version: spec.version,
            arch: spec.arch,
            asset_name: spec.asset_name,
            download_url: spec.download_url,
            mirror_url: request.mirror_url,
            checksums_url: Some(spec.checksums_url),
            official_digest: None,
            prerelease: false,
            set_as_default: request.set_as_default,
            frp_root: sup.frp_root().to_path_buf(),
            binaries_root,
            network,
        },
    )
    .await?;

    let _ = sup.db().record_operation(
        "version",
        &record.id,
        &record.version,
        "install_direct_version",
        "ok",
        &record.verification_note,
        now_ms(),
    );
    Ok(record)
}

#[tauri::command]
pub async fn frp_import_local_binary(
    state: State<'_, FrpModuleState>,
    set_as_default: bool,
    binaries_dir: Option<String>,
) -> AppResult<Option<InstalledVersionRecord>> {
    let picked = pick_open_file_multi_dialog(
        "Select frpc.exe",
        &[("FRPC Executable (*.exe)", "*.exe")],
        "exe",
    );
    let Some(path) = picked else {
        return Ok(None);
    };
    let sup = state.supervisor()?;
    let binaries_root = resolve_binaries_root(sup.frp_root(), binaries_dir.as_deref(), true)?;
    let rec = import_local_frpc_binary(sup.db(), &binaries_root, &path, set_as_default).await?;
    let _ = sup.db().record_operation(
        "version",
        &rec.id,
        &rec.version,
        "import_local",
        "ok",
        &rec.binary_path,
        now_ms(),
    );
    Ok(Some(rec))
}

#[tauri::command]
pub fn frp_get_default_binaries_dir(state: State<'_, FrpModuleState>) -> AppResult<String> {
    let sup = state.supervisor()?;
    Ok(sup
        .frp_root()
        .join("binaries")
        .to_string_lossy()
        .into_owned())
}

#[tauri::command]
pub fn frp_validate_binaries_dir(
    state: State<'_, FrpModuleState>,
    path: String,
) -> AppResult<String> {
    let sup = state.supervisor()?;
    let resolved = resolve_binaries_root(sup.frp_root(), Some(&path), true)?;
    Ok(resolved.to_string_lossy().into_owned())
}

#[tauri::command]
pub fn frp_pick_binaries_directory(
    state: State<'_, FrpModuleState>,
    title: Option<String>,
) -> AppResult<Option<String>> {
    let Some(picked) = pick_folder_dialog(title.as_deref().unwrap_or("Select FRPC Storage Folder"))
    else {
        return Ok(None);
    };
    let sup = state.supervisor()?;
    let resolved = resolve_binaries_root(sup.frp_root(), Some(&picked.to_string_lossy()), true)?;
    Ok(Some(resolved.to_string_lossy().into_owned()))
}

#[tauri::command]
pub fn frp_migrate_binaries(
    state: State<'_, FrpModuleState>,
    target_dir: Option<String>,
) -> AppResult<MigrateBinariesResultDto> {
    let sup = state.supervisor()?;
    let versions = list_installed_versions(sup.db())?;
    for v in &versions {
        if sup.is_version_in_use(&v.id) {
            return Err(
                AppError::new(ErrorCode::ResourceBusy).with_message_key("frp:errors.versionInUse")
            );
        }
    }

    let resolved_target = resolve_binaries_root(sup.frp_root(), target_dir.as_deref(), true)?;
    let res = migrate_installed_binaries(sup.db(), &resolved_target)?;
    let _ = sup.db().record_operation(
        "version",
        "binaries",
        &res.target_dir,
        "migrate_binaries",
        if res.failed_items.is_empty() {
            "ok"
        } else {
            "partial"
        },
        &format!(
            "Migrated {}, skipped {}, failed {}",
            res.migrated_count,
            res.skipped_count,
            res.failed_items.len()
        ),
        now_ms(),
    );
    Ok(res)
}

#[tauri::command]
pub fn frp_set_default_version(
    state: State<'_, FrpModuleState>,
    version_id: String,
) -> AppResult<()> {
    validate_entity_id(&version_id)?;
    let sup = state.supervisor()?;
    set_default_version(sup.db(), &version_id)?;
    let _ = sup.db().record_operation(
        "version",
        &version_id,
        &version_id,
        "set_default",
        "ok",
        "Updated global default version (running instances stay pinned until restarted)",
        now_ms(),
    );
    Ok(())
}

#[tauri::command]
pub fn frp_remove_version(
    state: State<'_, FrpModuleState>,
    version_id: String,
    binaries_dir: Option<String>,
) -> AppResult<()> {
    validate_entity_id(&version_id)?;
    let sup = state.supervisor()?;
    if sup.is_version_in_use(&version_id) {
        return Err(
            AppError::new(ErrorCode::ResourceBusy).with_message_key("frp:errors.versionInUse")
        );
    }
    let versions = list_installed_versions(sup.db())?;
    let Some(target) = versions.into_iter().find(|v| v.id == version_id) else {
        return Err(AppError::new(ErrorCode::NotFound));
    };

    // Refuse removing if referenced by an installed Windows Service profile
    let profiles = load_all_profiles(&state)?;
    for p in profiles {
        if p.run_mode == ProfileRunMode::WindowsService
            && p.version_id.as_deref() == Some(version_id.as_str())
        {
            if let Ok(svc) = query_frp_service_status(&p.id) {
                if svc.installed {
                    return Err(AppError::new(ErrorCode::ResourceBusy)
                        .with_message_key("frp:errors.versionUsedByService"));
                }
            }
        }
    }

    let bin_path = PathBuf::from(&target.binary_path);
    let canonical_root = sup.frp_root().join("binaries");
    let custom_root = resolve_binaries_root(sup.frp_root(), binaries_dir.as_deref(), false)
        .unwrap_or_else(|_| canonical_root.clone());
    if bin_path.starts_with(&canonical_root) || bin_path.starts_with(&custom_root) {
        if let Some(parent) = bin_path.parent() {
            let _ = fs::remove_dir_all(parent);
        }
    }
    sup.db().delete_version(&version_id)?;
    let _ = sup.db().record_operation(
        "version",
        &version_id,
        &target.version,
        "remove",
        "ok",
        "Removed installed FRPC binary",
        now_ms(),
    );
    Ok(())
}

#[tauri::command]
pub fn frp_check_binary_health(
    state: State<'_, FrpModuleState>,
    version_id: String,
) -> AppResult<BinaryHealthDto> {
    let sup = state.supervisor()?;
    let versions = list_installed_versions(sup.db())?;
    let target = versions
        .into_iter()
        .find(|v| v.id == version_id)
        .ok_or_else(|| AppError::new(ErrorCode::NotFound))?;
    Ok(check_binary_health(&target))
}

#[tauri::command]
pub fn frp_apply_profile_source(
    state: State<'_, FrpModuleState>,
    profile_id: String,
    source: String,
    format: ConfigFormat,
    summary: Option<String>,
) -> AppResult<FrpcProfile> {
    validate_entity_id(&profile_id)?;
    let sup = state.supervisor()?;
    let existing = sup.load_profile(&profile_id)?;
    let linked_server = match existing.server_id.as_deref() {
        Some(sid) => sup.load_server(sid)?,
        None => None,
    };

    let (mut updated, extracted_secrets) =
        apply_source_to_profile(&existing, linked_server.as_ref(), &source, format)?;

    let ts = now_ms();
    for (cid, (kind, secret_val)) in extracted_secrets {
        let backend = sup.creds().store_secret(&cid, &secret_val)?;
        let meta = StoredCredentialMeta {
            id: cid.clone(),
            label: format!("{} ({})", updated.name, cid),
            kind,
            backend,
            created_at_ms: ts,
            updated_at_ms: ts,
        };
        if let Ok(mjson) = serde_json::to_string(&meta) {
            let _ = sup.db().upsert_credential(&cid, &mjson, ts);
        }
    }

    updated.updated_at_ms = ts;
    updated.config_revision = updated.config_revision.saturating_add(1);

    let runtimes = sup.list_runtime_states();
    let is_running = runtimes.iter().any(|r| {
        r.profile_id == updated.id
            && matches!(
                r.process_state,
                super::dto::ProcessRunState::Running | super::dto::ProcessRunState::Starting
            )
    });
    if is_running {
        updated.pending_restart = true;
    }

    let json = serde_json::to_string(&updated).map_err(|e| AppError::internal().with_source(e))?;
    sup.db().upsert_profile(&updated.id, &json, ts)?;

    let effective_server = match updated.server_id.as_deref() {
        Some(sid) => sup.load_server(sid)?,
        None => None,
    };
    let rendered_redacted = render_profile_to_source(
        &updated,
        effective_server.as_ref(),
        Some(sup.creds()),
        updated.config_format,
        RenderSecretMode::RedactedPreview,
        None,
        None,
    )
    .unwrap_or_else(|_| redact_sensitive_text(&source));

    let note = summary.unwrap_or_else(|| {
        format!(
            "Synced {} source",
            format!("{format:?}").to_ascii_uppercase()
        )
    });
    let _ = sup.db().record_config_history(
        &updated.id,
        &format!("{format:?}").to_ascii_lowercase(),
        &note,
        &redact_sensitive_text(&rendered_redacted),
        ts,
        false,
        25,
    );
    let _ = sup.db().record_operation(
        "profile",
        &updated.id,
        &updated.name,
        "save",
        "ok",
        &note,
        ts,
    );
    Ok(updated)
}

#[tauri::command]
pub fn frp_render_profile_source(
    state: State<'_, FrpModuleState>,
    profile: FrpcProfile,
    format: Option<ConfigFormat>,
) -> AppResult<String> {
    let sup = state.supervisor()?;
    let server = match profile.server_id.as_deref() {
        Some(sid) => sup.load_server(sid)?,
        None => None,
    };
    render_profile_to_source(
        &profile,
        server.as_ref(),
        Some(sup.creds()),
        format.unwrap_or(profile.config_format),
        RenderSecretMode::RedactedPreview,
        None,
        None,
    )
}

#[tauri::command]
pub async fn frp_validate_profile(
    state: State<'_, FrpModuleState>,
    profile: FrpcProfile,
    source_override: Option<String>,
    run_frpc_verify: bool,
) -> AppResult<ValidationReportDto> {
    let sup = state.supervisor()?;
    let server = match profile.server_id.as_deref() {
        Some(sid) => sup.load_server(sid)?,
        None => None,
    };
    let ver_opt = sup.resolve_profile_version(&profile).ok();
    let mut report = validate_profile_static(
        &profile,
        server.as_ref(),
        ver_opt.as_ref().map(|v| v.version.as_str()),
        source_override.as_deref(),
    );

    if run_frpc_verify {
        if let Some(ver) = ver_opt {
            let caps = resolve_version_capabilities(Some(&ver.version));
            let bin = PathBuf::from(&ver.binary_path);
            if caps.supports_verify_cmd && bin.is_file() {
                let verify_dir = sup.frp_root().join("cache").join("verify");
                let _ = fs::create_dir_all(&verify_dir);
                let ext = match profile.config_format {
                    ConfigFormat::Yaml => "yaml",
                    ConfigFormat::Json => "json",
                    ConfigFormat::Ini => "ini",
                    ConfigFormat::Toml => "toml",
                };
                let temp_cfg = verify_dir.join(format!("verify-{}.{}", profile.id, ext));
                let rendered = if let Some(ref src) = source_override {
                    src.clone()
                } else {
                    render_profile_to_source(
                        &profile,
                        server.as_ref(),
                        Some(sup.creds()),
                        profile.config_format,
                        RenderSecretMode::RuntimePlaintext,
                        None,
                        None,
                    )?
                };
                let _ = fs::write(&temp_cfg, rendered.as_bytes());
                let mut cmd = tokio::process::Command::new(&bin);
                cmd.arg("verify")
                    .arg("-c")
                    .arg(&temp_cfg)
                    .stdin(Stdio::null())
                    .stdout(Stdio::piped())
                    .stderr(Stdio::piped());
                #[cfg(target_os = "windows")]
                cmd.creation_flags(0x0800_0000);

                if let Ok(Ok(out)) =
                    tokio::time::timeout(Duration::from_secs(6), cmd.output()).await
                {
                    let combined = redact_sensitive_text(&format!(
                        "{}{}",
                        String::from_utf8_lossy(&out.stdout),
                        String::from_utf8_lossy(&out.stderr)
                    ));
                    report.ran_frpc_verify = true;
                    report.frpc_verify_output = Some(combined.trim().to_string());
                    if !out.status.success() {
                        report.valid = false;
                        report.issues.push(ValidationIssueDto {
                            layer: "frpc_verify".into(),
                            severity: "error".into(),
                            field: None,
                            line: None,
                            message_key: "frp:validation.frpcVerifyFailed".into(),
                            raw_detail: report.frpc_verify_output.clone(),
                            params: None,
                        });
                    }
                }
                let _ = fs::remove_file(&temp_cfg);
            }
        }
    }

    Ok(report)
}

#[tauri::command]
pub fn frp_preview_import_source(
    state: State<'_, FrpModuleState>,
    source: String,
    format_hint: Option<ConfigFormat>,
    filename: Option<String>,
) -> AppResult<ImportPreviewDto> {
    let existing_names: HashSet<String> = load_all_profiles(&state)?
        .into_iter()
        .map(|p| p.name)
        .collect();
    let (preview, _secrets) =
        parse_import_preview(&source, format_hint, filename.as_deref(), &existing_names)?;
    Ok(preview)
}

#[tauri::command]
pub fn frp_pick_and_preview_import_file(
    state: State<'_, FrpModuleState>,
    bundle_password: Option<String>,
) -> AppResult<Option<ImportPreviewDto>> {
    let picked = pick_open_file_multi_dialog(
        "Import FRPC Configuration or Encrypted Bundle",
        &[(
            "FRP Config / Bundle (*.toml;*.yaml;*.yml;*.json;*.ini;*.dtfrp)",
            "*.toml;*.yaml;*.yml;*.json;*.ini;*.dtfrp",
        )],
        "toml",
    );
    let Some(path) = picked else {
        return Ok(None);
    };
    let raw = fs::read_to_string(&path).map_err(|e| AppError::internal().with_source(e))?;
    let ext = path
        .extension()
        .and_then(|s| s.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();

    if ext == "dtfrp" {
        let pw = bundle_password.ok_or_else(|| {
            AppError::new(ErrorCode::InvalidArgument)
                .with_message_key("frp:errors.bundlePasswordRequired")
        })?;
        let payload = decrypt_portable_bundle(&raw, &pw)?;
        let sup = state.supervisor()?;
        let ts = now_ms();
        for (cid, secret) in &payload.secrets {
            let _ = sup.creds().store_secret(cid, secret);
            let meta = StoredCredentialMeta {
                id: cid.clone(),
                label: format!("Imported ({cid})"),
                kind: CredentialKind::AuthToken,
                backend: CredentialStorageBackend::WindowsCredentialManager,
                created_at_ms: ts,
                updated_at_ms: ts,
            };
            if let Ok(mjson) = serde_json::to_string(&meta) {
                let _ = sup.db().upsert_credential(cid, &mjson, ts);
            }
        }
        for s in payload.servers {
            if let Ok(sjson) = serde_json::to_string(&s) {
                let _ = sup.db().upsert_server(&s.id, &sjson, ts);
            }
        }
        let first_prof = payload.profiles.first().cloned();
        for mut p in payload.profiles {
            p.enabled = true;
            if let Ok(pjson) = serde_json::to_string(&p) {
                let _ = sup.db().upsert_profile(&p.id, &pjson, ts);
            }
        }
        if let Some(fp) = first_prof {
            return Ok(Some(ImportPreviewDto {
                detected_format: fp.config_format,
                detected_legacy_ini: false,
                normalized_toml_preview: String::new(),
                profile: fp,
                server_candidate: None,
                extracted_secret_fields: payload.secrets.keys().cloned().collect(),
                migrated_notes: vec!["Encrypted .dtfrp bundle decrypted and imported safely".into()],
                unmigrated_ini_keys: vec![],
                warnings: vec![],
                name_conflict: false,
            }));
        }
        return Err(AppError::new(ErrorCode::InvalidArgument));
    }

    let existing_names: HashSet<String> = load_all_profiles(&state)?
        .into_iter()
        .map(|p| p.name)
        .collect();
    let filename = path.file_name().and_then(|s| s.to_str());
    let (preview, _secrets) = parse_import_preview(&raw, None, filename, &existing_names)?;
    Ok(Some(preview))
}

#[tauri::command]
pub fn frp_commit_import(
    state: State<'_, FrpModuleState>,
    source: String,
    format_hint: Option<ConfigFormat>,
    filename: Option<String>,
    profile_name_override: Option<String>,
    save_server: bool,
) -> AppResult<FrpcProfile> {
    let sup = state.supervisor()?;
    let existing_names: HashSet<String> = load_all_profiles(&state)?
        .into_iter()
        .map(|p| p.name)
        .collect();
    let (mut preview, secrets) =
        parse_import_preview(&source, format_hint, filename.as_deref(), &existing_names)?;

    let ts = now_ms();
    if let Some(name) = profile_name_override.filter(|s| !s.trim().is_empty()) {
        preview.profile.name = name;
    }

    // Store extracted secrets safely in Windows Credential Manager
    for (cid, val) in secrets {
        let backend = sup.creds().store_secret(&cid, &val)?;
        let meta = StoredCredentialMeta {
            id: cid.clone(),
            label: format!("{} ({})", preview.profile.name, cid),
            kind: CredentialKind::AuthToken,
            backend,
            created_at_ms: ts,
            updated_at_ms: ts,
        };
        if let Ok(mjson) = serde_json::to_string(&meta) {
            let _ = sup.db().upsert_credential(&cid, &mjson, ts);
        }
    }

    if save_server {
        if let Some(srv) = preview.server_candidate {
            let sjson =
                serde_json::to_string(&srv).map_err(|e| AppError::internal().with_source(e))?;
            sup.db().upsert_server(&srv.id, &sjson, ts)?;
        }
    } else {
        preview.profile.server_id = None;
    }

    // Keep backup of original INI/source before migration
    let backup_path = sup
        .frp_root()
        .join("backups")
        .join(format!("{}-{}.bak", preview.profile.id, ts));
    let _ = fs::write(backup_path, redact_sensitive_text(&source));

    let pjson =
        serde_json::to_string(&preview.profile).map_err(|e| AppError::internal().with_source(e))?;
    sup.db().upsert_profile(&preview.profile.id, &pjson, ts)?;
    let _ = sup.db().record_operation(
        "profile",
        &preview.profile.id,
        &preview.profile.name,
        "import",
        "ok",
        "Imported profile (stopped by default)",
        ts,
    );
    Ok(preview.profile)
}

#[tauri::command]
pub fn frp_export_profile(
    state: State<'_, FrpModuleState>,
    profile_id: String,
    mode: String, // "safe" | "native" | "encrypted"
    include_secrets: bool,
    bundle_password: Option<String>,
) -> AppResult<Option<ExportResultDto>> {
    validate_entity_id(&profile_id)?;
    let sup = state.supervisor()?;
    let profile = sup.load_profile(&profile_id)?;
    let server = match profile.server_id.as_deref() {
        Some(sid) => sup.load_server(sid)?,
        None => None,
    };

    let (default_name, filters, def_ext) = if mode == "encrypted" {
        (
            format!("{}.dtfrp", profile.name),
            vec![("Desktop Tools Encrypted FRP Bundle (*.dtfrp)", "*.dtfrp")],
            "dtfrp",
        )
    } else {
        let ext = match profile.config_format {
            ConfigFormat::Yaml => "yaml",
            ConfigFormat::Json => "json",
            ConfigFormat::Ini => "ini",
            ConfigFormat::Toml => "toml",
        };
        (
            format!("{}.{ext}", profile.name),
            vec![("FRPC Config", "*.toml;*.yaml;*.json;*.ini")],
            ext,
        )
    };

    let Some(target_path) =
        pick_save_file_multi_dialog("Export FRP Configuration", &default_name, &filters, def_ext)
    else {
        return Ok(None);
    };

    let (content, actually_included_secrets) = if mode == "encrypted" {
        let pw = bundle_password.ok_or_else(|| {
            AppError::new(ErrorCode::InvalidArgument)
                .with_message_key("frp:errors.bundlePasswordRequired")
        })?;
        let mut secrets = BTreeMap::new();
        let mut collect_secret = |cid_opt: Option<&str>| {
            if let Some(cid) = cid_opt {
                if let Ok(Some(sec)) = sup.creds().read_secret(cid) {
                    secrets.insert(cid.to_string(), sec);
                }
            }
        };
        if let Some(ref srv) = server {
            collect_secret(srv.token_cred_id.as_deref());
            if let Some(ref o) = srv.oidc {
                collect_secret(o.client_secret_cred_id.as_deref());
            }
            if let Some(ref d) = srv.dashboard {
                collect_secret(d.password_cred_id.as_deref());
            }
        }
        collect_secret(profile.standalone_token_cred_id.as_deref());
        for px in &profile.proxies {
            collect_secret(px.secret_key_cred_id.as_deref());
            collect_secret(px.http_password_cred_id.as_deref());
            collect_secret(px.group_key_cred_id.as_deref());
        }
        for v in &profile.visitors {
            collect_secret(v.secret_key_cred_id.as_deref());
        }
        let payload = PortableBundlePayload {
            exported_at_ms: now_ms(),
            servers: server.into_iter().collect(),
            profiles: vec![profile.clone()],
            secrets,
        };
        (encrypt_portable_bundle(&payload, &pw)?, true)
    } else if mode == "native" && include_secrets {
        (
            render_profile_to_source(
                &profile,
                server.as_ref(),
                Some(sup.creds()),
                profile.config_format,
                RenderSecretMode::RuntimePlaintext,
                None,
                None,
            )?,
            true,
        )
    } else {
        (
            render_profile_to_source(
                &profile,
                server.as_ref(),
                Some(sup.creds()),
                profile.config_format,
                RenderSecretMode::ExportSafePlaceholder,
                None,
                None,
            )?,
            false,
        )
    };

    fs::write(&target_path, content.as_bytes()).map_err(|e| AppError::internal().with_source(e))?;
    let _ = sup.db().record_operation(
        "profile",
        &profile.id,
        &profile.name,
        "export",
        "ok",
        &format!("Mode={mode}, secrets={actually_included_secrets}"),
        now_ms(),
    );

    Ok(Some(ExportResultDto {
        file_path: target_path.to_string_lossy().into_owned(),
        mode,
        included_secrets: actually_included_secrets,
        bytes_written: content.len(),
    }))
}

#[tauri::command]
pub async fn frp_start_profile(
    app: AppHandle,
    state: State<'_, FrpModuleState>,
    profile_id: String,
) -> AppResult<ProfileRuntimeStateDto> {
    validate_entity_id(&profile_id)?;
    let sup = state.supervisor()?;
    sup.start_profile(&app, &profile_id, 0).await
}

#[tauri::command]
pub async fn frp_stop_profile(
    app: AppHandle,
    state: State<'_, FrpModuleState>,
    profile_id: String,
) -> AppResult<ProfileRuntimeStateDto> {
    validate_entity_id(&profile_id)?;
    let sup = state.supervisor()?;
    sup.stop_profile(&app, &profile_id).await
}

#[tauri::command]
pub async fn frp_restart_profile(
    app: AppHandle,
    state: State<'_, FrpModuleState>,
    profile_id: String,
) -> AppResult<ProfileRuntimeStateDto> {
    validate_entity_id(&profile_id)?;
    let sup = state.supervisor()?;
    sup.restart_profile(&app, &profile_id).await
}

#[tauri::command]
pub async fn frp_reload_profile(
    app: AppHandle,
    state: State<'_, FrpModuleState>,
    profile_id: String,
) -> AppResult<ProfileRuntimeStateDto> {
    validate_entity_id(&profile_id)?;
    let sup = state.supervisor()?;
    sup.reload_profile_config(&app, &profile_id).await
}

#[tauri::command]
pub async fn frp_batch_profile_action(
    app: AppHandle,
    state: State<'_, FrpModuleState>,
    profile_ids: Vec<String>,
    action: String, // "start" | "stop" | "restart"
) -> AppResult<Vec<BatchActionItemResultDto>> {
    let sup = state.supervisor()?;
    let mut results = Vec::new();
    for pid in profile_ids {
        let name = sup
            .load_profile(&pid)
            .map(|p| p.name)
            .unwrap_or_else(|_| pid.clone());
        let res = match action.as_str() {
            "start" => sup.start_profile(&app, &pid, 0).await.map(|_| ()),
            "stop" => sup.stop_profile(&app, &pid).await.map(|_| ()),
            "restart" => sup.restart_profile(&app, &pid).await.map(|_| ()),
            _ => Err(AppError::new(ErrorCode::InvalidArgument)),
        };
        match res {
            Ok(()) => results.push(BatchActionItemResultDto {
                profile_id: pid,
                profile_name: name,
                ok: true,
                error_message: None,
            }),
            Err(err) => results.push(BatchActionItemResultDto {
                profile_id: pid,
                profile_name: name,
                ok: false,
                error_message: Some(err.message_key),
            }),
        }
    }
    Ok(results)
}

#[tauri::command]
pub fn frp_get_logs(
    state: State<'_, FrpModuleState>,
    profile_id: Option<String>,
    limit: Option<usize>,
) -> AppResult<Vec<FrpLogEntryDto>> {
    let sup = state.supervisor()?;
    Ok(sup.get_logs(profile_id.as_deref(), limit.unwrap_or(500)))
}

#[tauri::command]
pub fn frp_clear_logs(
    state: State<'_, FrpModuleState>,
    profile_id: Option<String>,
) -> AppResult<()> {
    let sup = state.supervisor()?;
    sup.clear_logs(profile_id.as_deref());
    Ok(())
}

#[tauri::command]
pub fn frp_export_logs(
    state: State<'_, FrpModuleState>,
    profile_id: Option<String>,
) -> AppResult<Option<String>> {
    let sup = state.supervisor()?;
    let logs = sup.get_logs(profile_id.as_deref(), 2000);
    let Some(path) = pick_save_file_multi_dialog(
        "Export Redacted FRP Logs",
        "frp-logs.log",
        &[("Log File (*.log)", "*.log")],
        "log",
    ) else {
        return Ok(None);
    };
    let mut text = String::new();
    for entry in logs {
        text.push_str(&format!(
            "[{}] [{}] [{}] {}\n",
            entry.ts_ms,
            entry.profile_id,
            entry.level.to_ascii_uppercase(),
            redact_sensitive_text(&entry.message)
        ));
    }
    fs::write(&path, text.as_bytes()).map_err(|e| AppError::internal().with_source(e))?;
    Ok(Some(path.to_string_lossy().into_owned()))
}

#[tauri::command]
pub async fn frp_run_diagnostics(
    app: AppHandle,
    state: State<'_, FrpModuleState>,
    profile_id: String,
) -> AppResult<DiagnosticReportDto> {
    validate_entity_id(&profile_id)?;
    let sup = state.supervisor()?;
    let task_mgr = app.try_state::<TaskManagerState>();
    let task_id = task_mgr
        .as_ref()
        .and_then(|tm| {
            tm.register_managed_task(
                &app,
                "frp",
                format!("FRP Diagnostics ({profile_id})"),
                "Checking local environment, server TCP/DNS, and proxy reachability".into(),
                "frp.diagnoseProfile",
                None,
                false,
            )
            .ok()
        })
        .map(|(id, _)| id);

    let profile = sup.load_profile(&profile_id)?;
    let server = match profile.server_id.as_deref() {
        Some(sid) => sup.load_server(sid)?,
        None => None,
    };
    let version = sup.resolve_profile_version(&profile).ok();
    let recent_lines: Vec<String> = sup
        .get_logs(Some(&profile_id), 200)
        .into_iter()
        .map(|e| e.message)
        .collect();

    let report =
        run_profile_diagnostics(&profile, server.as_ref(), version.as_ref(), &recent_lines).await;

    if let (Some(tm), Some(tid)) = (task_mgr, task_id) {
        tm.update_managed_task(&app, &tid, TaskStatus::Completed, 1, Some(1), None);
    }

    let _ = sup.db().record_operation(
        "profile",
        &profile_id,
        &profile.name,
        "diagnose",
        &report.overall_status,
        &format!("{} checks ran", report.checks.len()),
        now_ms(),
    );
    Ok(report)
}

#[tauri::command]
pub async fn frp_fetch_server_dashboard(
    state: State<'_, FrpModuleState>,
    server_id: String,
) -> AppResult<FrpsDashboardSnapshotDto> {
    saved_dashboard(&state, &server_id)?
        .snapshot(server_id)
        .await
}

fn saved_dashboard(state: &FrpModuleState, server_id: &str) -> AppResult<DashboardClient> {
    validate_entity_id(server_id)?;
    let sup = state.supervisor()?;
    let dash = sup
        .load_server(server_id)?
        .and_then(|server| server.dashboard)
        .filter(|dash| dash.enabled)
        .ok_or_else(|| {
            AppError::new(ErrorCode::NotFound).with_message_key("frp:dashboard.configure")
        })?;
    DashboardClient::new(&dash, &sup)
}

#[tauri::command]
pub async fn frp_test_server_dashboard(
    state: State<'_, FrpModuleState>,
    dashboard: DashboardConnectionConfig,
) -> AppResult<String> {
    let sup = state.supervisor()?;
    DashboardClient::new(&dashboard, &sup)?.test().await
}

#[tauri::command]
pub async fn frp_fetch_proxy_traffic(
    state: State<'_, FrpModuleState>,
    server_id: String,
    name: String,
) -> AppResult<ProxyTraffic> {
    saved_dashboard(&state, &server_id)?.traffic(&name).await
}

#[tauri::command]
pub fn frp_list_templates() -> Vec<FrpTemplateDto> {
    list_builtin_templates()
}

#[tauri::command]
pub fn frp_list_profile_history(
    state: State<'_, FrpModuleState>,
    profile_id: String,
) -> AppResult<ProfileHistoryBundleDto> {
    validate_entity_id(&profile_id)?;
    let sup = state.supervisor()?;
    let history = sup.db().list_config_history(&profile_id, 30)?;
    Ok(ProfileHistoryBundleDto { history })
}

#[tauri::command]
pub fn frp_mark_last_known_good(
    state: State<'_, FrpModuleState>,
    profile_id: String,
) -> AppResult<()> {
    validate_entity_id(&profile_id)?;
    let sup = state.supervisor()?;
    let profile = sup.load_profile(&profile_id)?;
    let server = match profile.server_id.as_deref() {
        Some(sid) => sup.load_server(sid)?,
        None => None,
    };
    let rendered = render_profile_to_source(
        &profile,
        server.as_ref(),
        Some(sup.creds()),
        profile.config_format,
        RenderSecretMode::RedactedPreview,
        None,
        None,
    )?;
    sup.db().record_config_history(
        &profile.id,
        &format!("{:?}", profile.config_format).to_ascii_lowercase(),
        "Marked Last Known Good",
        &redact_sensitive_text(&rendered),
        now_ms(),
        true,
        25,
    )?;
    Ok(())
}

#[tauri::command]
pub fn frp_restore_config_history(
    state: State<'_, FrpModuleState>,
    history_id: i64,
) -> AppResult<FrpcProfile> {
    let sup = state.supervisor()?;
    let row = sup
        .db()
        .get_config_history_entry(history_id)?
        .ok_or_else(|| AppError::new(ErrorCode::NotFound))?;
    let mut profile = sup.load_profile(&row.profile_id)?;
    profile.raw_source_override = Some(row.source_redacted);
    profile.updated_at_ms = now_ms();
    profile.config_revision = profile.config_revision.saturating_add(1);
    let json = serde_json::to_string(&profile).map_err(|e| AppError::internal().with_source(e))?;
    sup.db()
        .upsert_profile(&profile.id, &json, profile.updated_at_ms)?;
    Ok(profile)
}

#[tauri::command]
pub fn frp_pick_directory(title: Option<String>) -> Option<String> {
    pick_folder_dialog(title.as_deref().unwrap_or("Select Folder"))
        .map(|p| p.to_string_lossy().into_owned())
}

#[tauri::command]
pub fn frp_open_data_dir(
    state: State<'_, FrpModuleState>,
    subdir: Option<String>,
    binaries_dir: Option<String>,
) -> AppResult<()> {
    let sup = state.supervisor()?;
    let target = match subdir.as_deref() {
        Some("binaries") => resolve_binaries_root(sup.frp_root(), binaries_dir.as_deref(), false)?,
        Some("logs") => sup.frp_root().join("logs"),
        Some("backups") => sup.frp_root().join("backups"),
        _ => sup.frp_root().to_path_buf(),
    };
    let _ = fs::create_dir_all(&target);
    open_directory_in_explorer(&target)
}

#[tauri::command]
pub fn frp_get_service_status(service_id: String) -> AppResult<FrpServiceStatusDto> {
    validate_service_id(&service_id)?;
    query_frp_service_status(&service_id)
}

#[tauri::command]
pub async fn frp_service_action(
    app: AppHandle,
    state: State<'_, FrpModuleState>,
    profile_id: String,
    action: String, // "install" | "uninstall" | "start" | "stop" | "restart" | "set-start-type"
    start_type: Option<String>,
) -> AppResult<FrpServiceStatusDto> {
    validate_service_id(&profile_id)?;
    let sup = state.supervisor()?;
    let profile = sup.load_profile(&profile_id)?;

    let mut ctl_args = vec![
        "--frp-service-ctl".to_string(),
        action.clone(),
        format!("--service-id={profile_id}"),
    ];
    let staging_dir = sup.frp_root().join("service-staging").join(&profile_id);

    if action == "install" {
        // Stop any desktop-managed instance first so service & desktop don't fight over same ports
        let _ = sup.stop_profile(&app, &profile_id).await;

        let version = sup.resolve_profile_version(&profile)?;
        let bin_path = Path::new(&version.binary_path);
        if !bin_path.is_file() {
            return Err(AppError::new(ErrorCode::NotFound)
                .with_message_key("frp:versions.binaryMissingQuarantineHint"));
        }
        let bin_sha = compute_file_sha256(bin_path)?;
        let server = match profile.server_id.as_deref() {
            Some(sid) => sup.load_server(sid)?,
            None => None,
        };
        let rendered = render_profile_to_source(
            &profile,
            server.as_ref(),
            Some(sup.creds()),
            ConfigFormat::Toml,
            RenderSecretMode::RuntimePlaintext,
            None,
            None,
        )?;
        let stype = start_type.clone().unwrap_or_else(|| "auto".to_string());
        let manifest = new_service_manifest(
            &profile.id,
            &profile.id,
            &profile.name,
            &version.version,
            &bin_sha,
            &stype,
        );
        let _ = fs::remove_dir_all(&staging_dir);
        fs::create_dir_all(&staging_dir).map_err(|e| AppError::internal().with_source(e))?;
        fs::copy(bin_path, staging_dir.join("frpc.exe"))
            .map_err(|e| AppError::internal().with_source(e))?;
        fs::write(staging_dir.join("frpc.toml"), rendered.as_bytes())
            .map_err(|e| AppError::internal().with_source(e))?;
        fs::write(
            staging_dir.join("manifest.json"),
            serde_json::to_string_pretty(&manifest)
                .map_err(|e| AppError::internal().with_source(e))?,
        )
        .map_err(|e| AppError::internal().with_source(e))?;

        ctl_args.push(format!("--staging-dir={}", staging_dir.to_string_lossy()));
        ctl_args.push(format!("--start-type={stype}"));
        ctl_args.push(format!("--expected-sha256={bin_sha}"));
    } else if action == "set-start-type" {
        let stype = start_type.unwrap_or_else(|| "auto".to_string());
        ctl_args.push(format!("--start-type={stype}"));
    }

    let res = tokio::task::spawn_blocking(move || run_elevated_service_ctl(&ctl_args))
        .await
        .map_err(|e| AppError::internal().with_source(e))?;

    if action == "install" {
        let _ = fs::remove_dir_all(&staging_dir);
    }
    res?;

    let _ = sup.db().record_operation(
        "service",
        &service_name_for_id(&profile_id),
        &profile.name,
        &action,
        "ok",
        "Executed via elevated Windows SCM helper",
        now_ms(),
    );

    query_frp_service_status(&profile_id)
}

#[tauri::command]
pub fn frp_scan_external_processes(
    state: State<'_, FrpModuleState>,
) -> AppResult<Vec<ExternalFrpcProcessDto>> {
    let sup = state.supervisor()?;
    Ok(sup.scan_external_frpc_processes())
}
