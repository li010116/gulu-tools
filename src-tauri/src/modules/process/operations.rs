use std::fs;
use std::path::PathBuf;
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};

use tauri::{AppHandle, Manager};

use super::dto::ProcessOperationLogDto;

const OPERATION_HISTORY_FILE: &str = "process_operations.json";
const MAX_OPERATION_RECORDS: usize = 500;

#[derive(Debug, Default)]
pub struct ProcessOperationsStore {
    records: Mutex<Vec<ProcessOperationLogDto>>,
    loaded: Mutex<bool>,
}

fn history_file_path(app: &AppHandle) -> Option<PathBuf> {
    app.path()
        .app_data_dir()
        .ok()
        .map(|dir| dir.join(OPERATION_HISTORY_FILE))
}

pub fn now_epoch_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

impl ProcessOperationsStore {
    fn ensure_loaded(&self, app: &AppHandle) {
        if let Ok(mut loaded) = self.loaded.lock() {
            if *loaded {
                return;
            }
            if let Some(path) = history_file_path(app) {
                if let Ok(raw) = fs::read_to_string(&path) {
                    if let Ok(parsed) = serde_json::from_str::<Vec<ProcessOperationLogDto>>(&raw) {
                        if let Ok(mut list) = self.records.lock() {
                            *list = parsed;
                        }
                    }
                }
            }
            *loaded = true;
        }
    }

    fn persist(&self, app: &AppHandle, records: &[ProcessOperationLogDto]) {
        if let Some(path) = history_file_path(app) {
            if let Some(parent) = path.parent() {
                let _ = fs::create_dir_all(parent);
            }
            if let Ok(json) = serde_json::to_string_pretty(records) {
                let _ = fs::write(path, json);
            }
        }
    }

    pub fn record(
        &self,
        app: &AppHandle,
        operation_type: &str,
        target_label: &str,
        outcome: &str,
        error_detail: Option<String>,
        retention_days: u32,
    ) {
        self.ensure_loaded(app);
        let now = now_epoch_ms();
        let entry = ProcessOperationLogDto {
            id: format!("op-{now}-{}", operation_type),
            timestamp_ms: now,
            operation_type: operation_type.to_string(),
            target_label: target_label.to_string(),
            outcome: outcome.to_string(),
            error_detail,
        };

        if let Ok(mut list) = self.records.lock() {
            list.insert(0, entry);
            prune_list(&mut list, retention_days, now);
            self.persist(app, &list);
        }
    }

    pub fn list(&self, app: &AppHandle, retention_days: u32) -> Vec<ProcessOperationLogDto> {
        self.ensure_loaded(app);
        let now = now_epoch_ms();
        if let Ok(mut list) = self.records.lock() {
            let before = list.len();
            prune_list(&mut list, retention_days, now);
            if list.len() != before {
                self.persist(app, &list);
            }
            return list.clone();
        }
        Vec::new()
    }

    pub fn clear(&self, app: &AppHandle) {
        self.ensure_loaded(app);
        if let Ok(mut list) = self.records.lock() {
            list.clear();
            self.persist(app, &list);
        }
    }
}

fn prune_list(list: &mut Vec<ProcessOperationLogDto>, retention_days: u32, now_ms: u64) {
    let max_age_ms = (retention_days.max(1) as u64) * 24 * 60 * 60 * 1000;
    list.retain(|item| now_ms.saturating_sub(item.timestamp_ms) <= max_age_ms);
    if list.len() > MAX_OPERATION_RECORDS {
        list.truncate(MAX_OPERATION_RECORDS);
    }
}

/// Prevents Excel / Calc CSV formula injection for untrusted process/path strings.
pub fn escape_csv_cell(raw: &str) -> String {
    let neutralized = match raw.chars().next() {
        Some('=' | '+' | '-' | '@' | '\t' | '\r') => format!("'{raw}"),
        _ => raw.to_string(),
    };
    if neutralized.contains([',', '"', '\n', '\r']) {
        format!("\"{}\"", neutralized.replace('"', "\"\""))
    } else {
        neutralized
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn neutralizes_csv_formula_injection_safely() {
        assert_eq!(escape_csv_cell("=CMD|'/C calc'!A0"), "'=CMD|'/C calc'!A0");
        assert_eq!(escape_csv_cell("+SUM(1,2)"), "\"'+SUM(1,2)\"");
        assert_eq!(escape_csv_cell("@evil"), "'@evil");
        assert_eq!(escape_csv_cell("node.exe"), "node.exe");
    }
}
