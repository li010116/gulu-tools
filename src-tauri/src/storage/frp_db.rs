use std::fs;
use std::path::PathBuf;
use std::sync::Mutex;

use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};

use crate::core::error::{AppError, AppResult, ErrorCode};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StoredJsonEntity {
    pub id: String,
    pub payload_json: String,
    pub updated_at_ms: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConfigHistoryRow {
    pub id: i64,
    pub profile_id: String,
    pub format: String,
    pub summary: String,
    pub source_redacted: String,
    pub created_at_ms: i64,
    pub is_last_known_good: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OperationHistoryRow {
    pub id: i64,
    pub target_kind: String,
    pub target_id: String,
    pub target_name: String,
    pub action: String,
    pub outcome: String,
    pub detail: String,
    pub created_at_ms: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RuntimeSessionRow {
    pub profile_id: String,
    pub pid: u32,
    pub creation_time_100ns: u64,
    pub binary_path: String,
    pub admin_port: u16,
    pub started_at_ms: i64,
}

pub struct FrpDatabase {
    path: PathBuf,
    conn: Mutex<Connection>,
}

impl FrpDatabase {
    pub fn open(path: PathBuf) -> AppResult<Self> {
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent).map_err(|e| AppError::internal().with_source(e))?;
        }
        let conn = Connection::open(&path)
            .map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))?;
        conn.execute_batch(
            "
            PRAGMA journal_mode = WAL;
            PRAGMA synchronous = NORMAL;
            PRAGMA foreign_keys = ON;

            CREATE TABLE IF NOT EXISTS frp_servers (
                id TEXT PRIMARY KEY,
                payload_json TEXT NOT NULL,
                updated_at_ms INTEGER NOT NULL
            );

            CREATE TABLE IF NOT EXISTS frp_profiles (
                id TEXT PRIMARY KEY,
                payload_json TEXT NOT NULL,
                updated_at_ms INTEGER NOT NULL
            );

            CREATE TABLE IF NOT EXISTS frp_versions (
                id TEXT PRIMARY KEY,
                payload_json TEXT NOT NULL,
                updated_at_ms INTEGER NOT NULL
            );

            CREATE TABLE IF NOT EXISTS frp_credentials (
                id TEXT PRIMARY KEY,
                payload_json TEXT NOT NULL,
                updated_at_ms INTEGER NOT NULL
            );

            CREATE TABLE IF NOT EXISTS frp_config_history (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                profile_id TEXT NOT NULL,
                format TEXT NOT NULL,
                summary TEXT NOT NULL,
                source_redacted TEXT NOT NULL,
                created_at_ms INTEGER NOT NULL,
                is_last_known_good INTEGER NOT NULL DEFAULT 0
            );
            CREATE INDEX IF NOT EXISTS idx_frp_cfg_hist_profile
                ON frp_config_history(profile_id, id DESC);

            CREATE TABLE IF NOT EXISTS frp_operation_history (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                target_kind TEXT NOT NULL,
                target_id TEXT NOT NULL,
                target_name TEXT NOT NULL,
                action TEXT NOT NULL,
                outcome TEXT NOT NULL,
                detail TEXT NOT NULL,
                created_at_ms INTEGER NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_frp_op_hist_time
                ON frp_operation_history(id DESC);

            CREATE TABLE IF NOT EXISTS frp_runtime_sessions (
                profile_id TEXT PRIMARY KEY,
                pid INTEGER NOT NULL,
                creation_time_100ns INTEGER NOT NULL,
                binary_path TEXT NOT NULL,
                admin_port INTEGER NOT NULL,
                started_at_ms INTEGER NOT NULL
            );
            ",
        )
        .map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))?;

        Ok(Self {
            path,
            conn: Mutex::new(conn),
        })
    }

    pub fn db_path(&self) -> &PathBuf {
        &self.path
    }

    fn list_table(&self, table: &str) -> AppResult<Vec<StoredJsonEntity>> {
        let guard = self
            .conn
            .lock()
            .map_err(|_| AppError::new(ErrorCode::InternalError))?;
        let sql = format!(
            "SELECT id, payload_json, updated_at_ms FROM {table} ORDER BY updated_at_ms DESC"
        );
        let mut stmt = guard
            .prepare(&sql)
            .map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))?;
        let rows = stmt
            .query_map([], |r| {
                Ok(StoredJsonEntity {
                    id: r.get(0)?,
                    payload_json: r.get(1)?,
                    updated_at_ms: r.get(2)?,
                })
            })
            .map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))?;

        let mut out = Vec::new();
        for row in rows {
            out.push(row.map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))?);
        }
        Ok(out)
    }

    fn upsert_table(
        &self,
        table: &str,
        id: &str,
        payload_json: &str,
        updated_at_ms: i64,
    ) -> AppResult<()> {
        let guard = self
            .conn
            .lock()
            .map_err(|_| AppError::new(ErrorCode::InternalError))?;
        let sql = format!(
            "INSERT INTO {table}(id, payload_json, updated_at_ms) VALUES(?1, ?2, ?3)
             ON CONFLICT(id) DO UPDATE SET payload_json = excluded.payload_json, updated_at_ms = excluded.updated_at_ms"
        );
        guard
            .execute(&sql, params![id, payload_json, updated_at_ms])
            .map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))?;
        Ok(())
    }

    fn delete_table(&self, table: &str, id: &str) -> AppResult<()> {
        let guard = self
            .conn
            .lock()
            .map_err(|_| AppError::new(ErrorCode::InternalError))?;
        let sql = format!("DELETE FROM {table} WHERE id = ?1");
        guard
            .execute(&sql, params![id])
            .map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))?;
        Ok(())
    }

    pub fn list_servers(&self) -> AppResult<Vec<StoredJsonEntity>> {
        self.list_table("frp_servers")
    }

    pub fn upsert_server(&self, id: &str, payload_json: &str, updated_at_ms: i64) -> AppResult<()> {
        self.upsert_table("frp_servers", id, payload_json, updated_at_ms)
    }

    pub fn delete_server(&self, id: &str) -> AppResult<()> {
        self.delete_table("frp_servers", id)
    }

    pub fn list_profiles(&self) -> AppResult<Vec<StoredJsonEntity>> {
        self.list_table("frp_profiles")
    }

    pub fn upsert_profile(
        &self,
        id: &str,
        payload_json: &str,
        updated_at_ms: i64,
    ) -> AppResult<()> {
        self.upsert_table("frp_profiles", id, payload_json, updated_at_ms)
    }

    pub fn delete_profile(&self, id: &str) -> AppResult<()> {
        self.delete_table("frp_profiles", id)?;
        let guard = self
            .conn
            .lock()
            .map_err(|_| AppError::new(ErrorCode::InternalError))?;
        let _ = guard.execute(
            "DELETE FROM frp_config_history WHERE profile_id = ?1",
            params![id],
        );
        let _ = guard.execute(
            "DELETE FROM frp_runtime_sessions WHERE profile_id = ?1",
            params![id],
        );
        Ok(())
    }

    pub fn list_versions(&self) -> AppResult<Vec<StoredJsonEntity>> {
        self.list_table("frp_versions")
    }

    pub fn upsert_version(
        &self,
        id: &str,
        payload_json: &str,
        updated_at_ms: i64,
    ) -> AppResult<()> {
        self.upsert_table("frp_versions", id, payload_json, updated_at_ms)
    }

    pub fn delete_version(&self, id: &str) -> AppResult<()> {
        self.delete_table("frp_versions", id)
    }

    pub fn list_credentials(&self) -> AppResult<Vec<StoredJsonEntity>> {
        self.list_table("frp_credentials")
    }

    pub fn upsert_credential(
        &self,
        id: &str,
        payload_json: &str,
        updated_at_ms: i64,
    ) -> AppResult<()> {
        self.upsert_table("frp_credentials", id, payload_json, updated_at_ms)
    }

    pub fn delete_credential(&self, id: &str) -> AppResult<()> {
        self.delete_table("frp_credentials", id)
    }

    #[allow(clippy::too_many_arguments)]
    pub fn record_config_history(
        &self,
        profile_id: &str,
        format: &str,
        summary: &str,
        source_redacted: &str,
        created_at_ms: i64,
        is_last_known_good: bool,
        max_keep: usize,
    ) -> AppResult<i64> {
        let guard = self
            .conn
            .lock()
            .map_err(|_| AppError::new(ErrorCode::InternalError))?;

        if is_last_known_good {
            let _ = guard.execute(
                "UPDATE frp_config_history SET is_last_known_good = 0 WHERE profile_id = ?1",
                params![profile_id],
            );
        }

        guard
            .execute(
                "INSERT INTO frp_config_history(profile_id, format, summary, source_redacted, created_at_ms, is_last_known_good)
                 VALUES(?1, ?2, ?3, ?4, ?5, ?6)",
                params![
                    profile_id,
                    format,
                    summary,
                    source_redacted,
                    created_at_ms,
                    if is_last_known_good { 1 } else { 0 }
                ],
            )
            .map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))?;

        let inserted_id = guard.last_insert_rowid();

        let keep = max_keep.clamp(3, 100) as i64;
        let _ = guard.execute(
            "DELETE FROM frp_config_history
             WHERE profile_id = ?1 AND is_last_known_good = 0
               AND id NOT IN (
                 SELECT id FROM frp_config_history
                 WHERE profile_id = ?1
                 ORDER BY id DESC
                 LIMIT ?2
               )",
            params![profile_id, keep],
        );

        Ok(inserted_id)
    }

    pub fn list_config_history(
        &self,
        profile_id: &str,
        limit: usize,
    ) -> AppResult<Vec<ConfigHistoryRow>> {
        let guard = self
            .conn
            .lock()
            .map_err(|_| AppError::new(ErrorCode::InternalError))?;
        let mut stmt = guard
            .prepare(
                "SELECT id, profile_id, format, summary, source_redacted, created_at_ms, is_last_known_good
                 FROM frp_config_history
                 WHERE profile_id = ?1
                 ORDER BY id DESC
                 LIMIT ?2",
            )
            .map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))?;

        let rows = stmt
            .query_map(params![profile_id, limit.clamp(1, 200) as i64], |r| {
                Ok(ConfigHistoryRow {
                    id: r.get(0)?,
                    profile_id: r.get(1)?,
                    format: r.get(2)?,
                    summary: r.get(3)?,
                    source_redacted: r.get(4)?,
                    created_at_ms: r.get(5)?,
                    is_last_known_good: r.get::<_, i64>(6)? != 0,
                })
            })
            .map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))?;

        let mut out = Vec::new();
        for r in rows {
            out.push(r.map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))?);
        }
        Ok(out)
    }

    pub fn get_config_history_entry(&self, history_id: i64) -> AppResult<Option<ConfigHistoryRow>> {
        let guard = self
            .conn
            .lock()
            .map_err(|_| AppError::new(ErrorCode::InternalError))?;
        guard
            .query_row(
                "SELECT id, profile_id, format, summary, source_redacted, created_at_ms, is_last_known_good
                 FROM frp_config_history WHERE id = ?1",
                params![history_id],
                |r| {
                    Ok(ConfigHistoryRow {
                        id: r.get(0)?,
                        profile_id: r.get(1)?,
                        format: r.get(2)?,
                        summary: r.get(3)?,
                        source_redacted: r.get(4)?,
                        created_at_ms: r.get(5)?,
                        is_last_known_good: r.get::<_, i64>(6)? != 0,
                    })
                },
            )
            .optional()
            .map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))
    }

    #[allow(clippy::too_many_arguments)]
    pub fn record_operation(
        &self,
        target_kind: &str,
        target_id: &str,
        target_name: &str,
        action: &str,
        outcome: &str,
        detail: &str,
        created_at_ms: i64,
    ) -> AppResult<()> {
        let guard = self
            .conn
            .lock()
            .map_err(|_| AppError::new(ErrorCode::InternalError))?;
        guard
            .execute(
                "INSERT INTO frp_operation_history(target_kind, target_id, target_name, action, outcome, detail, created_at_ms)
                 VALUES(?1, ?2, ?3, ?4, ?5, ?6, ?7)",
                params![target_kind, target_id, target_name, action, outcome, detail, created_at_ms],
            )
            .map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))?;

        let _ = guard.execute(
            "DELETE FROM frp_operation_history
             WHERE id NOT IN (SELECT id FROM frp_operation_history ORDER BY id DESC LIMIT 500)",
            [],
        );
        Ok(())
    }

    pub fn list_operations(&self, limit: usize) -> AppResult<Vec<OperationHistoryRow>> {
        let guard = self
            .conn
            .lock()
            .map_err(|_| AppError::new(ErrorCode::InternalError))?;
        let mut stmt = guard
            .prepare(
                "SELECT id, target_kind, target_id, target_name, action, outcome, detail, created_at_ms
                 FROM frp_operation_history
                 ORDER BY id DESC
                 LIMIT ?1",
            )
            .map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))?;
        let rows = stmt
            .query_map(params![limit.clamp(1, 500) as i64], |r| {
                Ok(OperationHistoryRow {
                    id: r.get(0)?,
                    target_kind: r.get(1)?,
                    target_id: r.get(2)?,
                    target_name: r.get(3)?,
                    action: r.get(4)?,
                    outcome: r.get(5)?,
                    detail: r.get(6)?,
                    created_at_ms: r.get(7)?,
                })
            })
            .map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))?;

        let mut out = Vec::new();
        for r in rows {
            out.push(r.map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))?);
        }
        Ok(out)
    }

    pub fn clear_operations(&self) -> AppResult<()> {
        let guard = self
            .conn
            .lock()
            .map_err(|_| AppError::new(ErrorCode::InternalError))?;
        guard
            .execute("DELETE FROM frp_operation_history", [])
            .map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))?;
        Ok(())
    }

    pub fn upsert_runtime_session(&self, row: &RuntimeSessionRow) -> AppResult<()> {
        let guard = self
            .conn
            .lock()
            .map_err(|_| AppError::new(ErrorCode::InternalError))?;
        guard
            .execute(
                "INSERT INTO frp_runtime_sessions(profile_id, pid, creation_time_100ns, binary_path, admin_port, started_at_ms)
                 VALUES(?1, ?2, ?3, ?4, ?5, ?6)
                 ON CONFLICT(profile_id) DO UPDATE SET
                   pid = excluded.pid,
                   creation_time_100ns = excluded.creation_time_100ns,
                   binary_path = excluded.binary_path,
                   admin_port = excluded.admin_port,
                   started_at_ms = excluded.started_at_ms",
                params![
                    row.profile_id,
                    i64::from(row.pid),
                    row.creation_time_100ns as i64,
                    row.binary_path,
                    i64::from(row.admin_port),
                    row.started_at_ms
                ],
            )
            .map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))?;
        Ok(())
    }

    pub fn remove_runtime_session(&self, profile_id: &str) -> AppResult<()> {
        let guard = self
            .conn
            .lock()
            .map_err(|_| AppError::new(ErrorCode::InternalError))?;
        guard
            .execute(
                "DELETE FROM frp_runtime_sessions WHERE profile_id = ?1",
                params![profile_id],
            )
            .map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))?;
        Ok(())
    }

    pub fn list_runtime_sessions(&self) -> AppResult<Vec<RuntimeSessionRow>> {
        let guard = self
            .conn
            .lock()
            .map_err(|_| AppError::new(ErrorCode::InternalError))?;
        let mut stmt = guard
            .prepare(
                "SELECT profile_id, pid, creation_time_100ns, binary_path, admin_port, started_at_ms
                 FROM frp_runtime_sessions",
            )
            .map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))?;
        let rows = stmt
            .query_map([], |r| {
                Ok(RuntimeSessionRow {
                    profile_id: r.get(0)?,
                    pid: u32::try_from(r.get::<_, i64>(1)?).unwrap_or(0),
                    creation_time_100ns: r.get::<_, i64>(2)? as u64,
                    binary_path: r.get(3)?,
                    admin_port: u16::try_from(r.get::<_, i64>(4)?).unwrap_or(0),
                    started_at_ms: r.get(5)?,
                })
            })
            .map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))?;
        let mut out = Vec::new();
        for r in rows {
            out.push(r.map_err(|e| AppError::new(ErrorCode::StorageError).with_source(e))?);
        }
        Ok(out)
    }
}

#[cfg(test)]
#[allow(clippy::expect_used)]
mod tests {
    use super::*;

    #[test]
    fn stores_and_rotates_config_history() {
        let tmp = std::env::temp_dir().join(format!("dt_frp_db_test_{}.db", std::process::id()));
        let _ = fs::remove_file(&tmp);
        let db = FrpDatabase::open(tmp.clone()).expect("open db");
        db.upsert_profile("p1", "{\"name\":\"demo\"}", 1000)
            .expect("upsert");
        assert_eq!(db.list_profiles().expect("list").len(), 1);
        for i in 0..8 {
            db.record_config_history(
                "p1",
                "toml",
                &format!("edit {i}"),
                "serverAddr=\"1.2.3.4\"",
                i,
                i == 2,
                4,
            )
            .expect("record history");
        }
        let hist = db.list_config_history("p1", 20).expect("list hist");
        assert!(hist.len() <= 5);
        assert!(hist.iter().any(|h| h.is_last_known_good));
        drop(db);
        let _ = fs::remove_file(&tmp);
    }
}
