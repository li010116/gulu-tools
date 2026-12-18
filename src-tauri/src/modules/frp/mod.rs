pub mod admin_api;
pub mod commands;
pub mod compatibility;
pub mod configuration;
pub mod diagnostics;
pub mod downloads;
pub mod dto;
pub mod models;
pub mod server_api;
pub mod supervisor;
pub mod templates;
pub mod versions;

use std::path::PathBuf;
use std::sync::{Arc, Mutex};

use tauri::{AppHandle, Manager};

use crate::core::error::{AppError, AppResult, ErrorCode};
use crate::core::logging::{log_event, LogLevel};
use crate::platform::windows::frp_credentials::CredentialStoreState;
use crate::storage::frp_db::FrpDatabase;

use self::models::{ProfileRunMode, ProfileStartupPolicy};
use self::supervisor::FrpSupervisor;

#[derive(Default)]
pub struct FrpModuleState {
    inner: Mutex<Option<Arc<FrpSupervisor>>>,
}

impl FrpModuleState {
    pub fn initialize(&self, app: &AppHandle) {
        let base_dir = app
            .path()
            .app_data_dir()
            .unwrap_or_else(|_| PathBuf::from("."))
            .join("frp");
        let db_path = base_dir.join("frp.db");
        let db = match FrpDatabase::open(db_path) {
            Ok(d) => Arc::new(d),
            Err(err) => {
                log_event(
                    LogLevel::Error,
                    "modules::frp",
                    &format!("Failed to initialize FRP SQLite database: {err}"),
                );
                return;
            }
        };
        let creds = Arc::new(CredentialStoreState::default());
        let sup = FrpSupervisor::new(base_dir, db, creds);
        sup.spawn_background_loops(app.clone());

        if let Ok(mut guard) = self.inner.lock() {
            *guard = Some(Arc::clone(&sup));
        }

        // Launch profiles marked `OnAppStart` (or `OnWindowsLogin` when launched with `--autostart`)
        let app_clone = app.clone();
        let sup_clone = Arc::clone(&sup);
        let launched_via_autostart = std::env::args().any(|a| a == "--autostart");
        tauri::async_runtime::spawn(async move {
            tokio::time::sleep(std::time::Duration::from_millis(800)).await;
            if let Ok(rows) = sup_clone.db().list_profiles() {
                for row in rows {
                    if let Ok(prof) = serde_json::from_str::<models::FrpcProfile>(&row.payload_json)
                    {
                        if !prof.enabled || prof.run_mode == ProfileRunMode::WindowsService {
                            continue;
                        }
                        let should_start = prof.startup_policy == ProfileStartupPolicy::OnAppStart
                            || (launched_via_autostart
                                && prof.startup_policy == ProfileStartupPolicy::OnWindowsLogin);
                        if should_start {
                            let _ = sup_clone.start_profile(&app_clone, &prof.id, 0).await;
                        }
                    }
                }
            }
        });
    }

    pub fn supervisor(&self) -> AppResult<Arc<FrpSupervisor>> {
        let guard = self
            .inner
            .lock()
            .map_err(|_| AppError::new(ErrorCode::InternalError))?;
        guard
            .as_ref()
            .cloned()
            .ok_or_else(|| AppError::new(ErrorCode::InternalError))
    }

    pub fn tray_summary(&self) -> (usize, usize, usize) {
        if let Ok(guard) = self.inner.lock() {
            if let Some(ref sup) = *guard {
                return sup.tray_summary();
            }
        }
        (0, 0, 0)
    }

    pub fn list_tray_profiles(&self) -> Vec<(String, String, bool)> {
        let Ok(sup) = self.supervisor() else {
            return vec![];
        };
        let runtimes = sup.list_runtime_states();
        let Ok(rows) = sup.db().list_profiles() else {
            return vec![];
        };
        let mut out = Vec::new();
        for row in rows {
            if let Ok(p) = serde_json::from_str::<models::FrpcProfile>(&row.payload_json) {
                if p.run_mode == ProfileRunMode::WindowsService {
                    continue;
                }
                let running = runtimes.iter().any(|r| {
                    r.profile_id == p.id
                        && matches!(
                            r.process_state,
                            dto::ProcessRunState::Running | dto::ProcessRunState::Starting
                        )
                });
                out.push((p.id, p.name, running));
            }
        }
        out.truncate(8);
        out
    }

    pub fn shutdown(&self) {
        if let Ok(guard) = self.inner.lock() {
            if let Some(ref sup) = *guard {
                sup.shutdown();
            }
        }
    }
}
