use std::fs;
use std::path::PathBuf;
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};

use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RawMetricRow {
    pub ts_ms: i64,
    pub cpu_pct: Option<f64>,
    pub cpu_freq_mhz: Option<f64>,
    pub mem_pct: Option<f64>,
    pub mem_used_bytes: Option<i64>,
    pub gpu_pct: Option<f64>,
    pub gpu_mem_pct: Option<f64>,
    pub gpu_temp_c: Option<f64>,
    pub disk_read_bps: Option<f64>,
    pub disk_write_bps: Option<f64>,
    pub net_up_bps: Option<f64>,
    pub net_down_bps: Option<f64>,
    pub cpu_temp_c: Option<f64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TrafficDeltaRow {
    pub day_key: String,
    pub adapter_luid: u64,
    pub adapter_name: String,
    pub is_virtual: bool,
    pub delta_rx_bytes: u64,
    pub delta_tx_bytes: u64,
    pub active_seconds: u64,
    pub gap_observed: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HistoryPointDto {
    pub ts_ms: i64,
    pub sample_count: i64,
    pub cpu_avg: Option<f64>,
    pub cpu_max: Option<f64>,
    pub mem_avg: Option<f64>,
    pub mem_max: Option<f64>,
    pub gpu_avg: Option<f64>,
    pub gpu_max: Option<f64>,
    pub disk_read_avg: Option<f64>,
    pub disk_write_avg: Option<f64>,
    pub net_up_avg: Option<f64>,
    pub net_down_avg: Option<f64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HistorySeriesResponse {
    pub range: String,
    pub granularity: String,
    pub points: Vec<HistoryPointDto>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AdapterTrafficDayDto {
    pub day_key: String,
    pub adapter_luid: u64,
    pub adapter_name: String,
    pub is_virtual: bool,
    pub rx_bytes: u64,
    pub tx_bytes: u64,
    pub active_seconds: u64,
    pub gap_observed: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TrafficSummaryResponse {
    pub today_rx_bytes: u64,
    pub today_tx_bytes: u64,
    pub month_rx_bytes: u64,
    pub month_tx_bytes: u64,
    pub has_gaps: bool,
    pub daily_rows: Vec<AdapterTrafficDayDto>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StoredAlertRule {
    pub id: String,
    pub name: String,
    pub metric: String,
    pub operator: String,
    pub threshold: f64,
    pub duration_seconds: u32,
    pub hysteresis: f64,
    pub cooldown_seconds: u32,
    pub severity: String,
    pub enabled: bool,
    pub target_id: Option<String>,
    pub notify_toast: bool,
    pub notify_tray: bool,
    pub updated_at_ms: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AlertHistoryEventDto {
    pub id: i64,
    pub rule_id: String,
    pub rule_name: String,
    pub severity: String,
    pub state_from: String,
    pub state_to: String,
    pub observed_value: Option<f64>,
    pub threshold: f64,
    pub message: String,
    pub triggered_at_ms: i64,
    pub acknowledged: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct QualityTargetDto {
    pub id: String,
    pub label: String,
    pub host: String,
    pub mode: String,
    pub port: Option<u16>,
    pub interval_seconds: u32,
    pub enabled: bool,
    pub created_at_ms: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HistoryDbStats {
    pub db_path: String,
    pub file_size_bytes: u64,
    pub raw_rows: u64,
    pub rollup_1m_rows: u64,
    pub rollup_1h_rows: u64,
    pub traffic_rows: u64,
    pub alert_history_rows: u64,
    pub oldest_ts_ms: Option<i64>,
    pub newest_ts_ms: Option<i64>,
}

pub struct MonitorHistoryDb {
    path: PathBuf,
    conn: Mutex<Connection>,
}

impl MonitorHistoryDb {
    pub fn open(path: PathBuf) -> Result<Self, String> {
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        }
        let conn = Connection::open(&path).map_err(|e| e.to_string())?;
        Self::init_schema(&conn)?;
        Ok(Self {
            path,
            conn: Mutex::new(conn),
        })
    }

    pub fn open_in_memory() -> Result<Self, String> {
        let conn = Connection::open_in_memory().map_err(|e| e.to_string())?;
        Self::init_schema(&conn)?;
        Ok(Self {
            path: PathBuf::from(":memory:"),
            conn: Mutex::new(conn),
        })
    }

    fn init_schema(conn: &Connection) -> Result<(), String> {
        conn.execute_batch(
            r#"
            PRAGMA journal_mode = WAL;
            PRAGMA synchronous = NORMAL;
            PRAGMA temp_store = MEMORY;
            PRAGMA foreign_keys = ON;

            CREATE TABLE IF NOT EXISTS metric_samples_raw (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                ts_ms INTEGER NOT NULL,
                cpu_pct REAL,
                cpu_freq_mhz REAL,
                mem_pct REAL,
                mem_used_bytes INTEGER,
                gpu_pct REAL,
                gpu_mem_pct REAL,
                gpu_temp_c REAL,
                disk_read_bps REAL,
                disk_write_bps REAL,
                net_up_bps REAL,
                net_down_bps REAL,
                cpu_temp_c REAL
            );
            CREATE INDEX IF NOT EXISTS idx_metric_raw_ts ON metric_samples_raw(ts_ms);

            CREATE TABLE IF NOT EXISTS metric_rollups_1m (
                bucket_ms INTEGER PRIMARY KEY,
                sample_count INTEGER NOT NULL,
                cpu_avg REAL,
                cpu_max REAL,
                mem_avg REAL,
                mem_max REAL,
                gpu_avg REAL,
                gpu_max REAL,
                disk_read_avg REAL,
                disk_write_avg REAL,
                net_up_avg REAL,
                net_down_avg REAL,
                net_up_max REAL,
                net_down_max REAL
            );

            CREATE TABLE IF NOT EXISTS metric_rollups_1h (
                bucket_ms INTEGER PRIMARY KEY,
                sample_count INTEGER NOT NULL,
                cpu_avg REAL,
                cpu_max REAL,
                mem_avg REAL,
                mem_max REAL,
                gpu_avg REAL,
                gpu_max REAL,
                disk_read_avg REAL,
                disk_write_avg REAL,
                net_up_avg REAL,
                net_down_avg REAL,
                net_up_max REAL,
                net_down_max REAL
            );

            CREATE TABLE IF NOT EXISTS network_traffic_daily (
                day_key TEXT NOT NULL,
                adapter_luid INTEGER NOT NULL,
                adapter_name TEXT NOT NULL,
                is_virtual INTEGER NOT NULL DEFAULT 0,
                rx_bytes INTEGER NOT NULL DEFAULT 0,
                tx_bytes INTEGER NOT NULL DEFAULT 0,
                active_seconds INTEGER NOT NULL DEFAULT 0,
                gap_observed INTEGER NOT NULL DEFAULT 0,
                updated_at_ms INTEGER NOT NULL,
                PRIMARY KEY (day_key, adapter_luid)
            );

            CREATE TABLE IF NOT EXISTS alert_rules (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                metric TEXT NOT NULL,
                operator TEXT NOT NULL,
                threshold REAL NOT NULL,
                duration_seconds INTEGER NOT NULL,
                hysteresis REAL NOT NULL,
                cooldown_seconds INTEGER NOT NULL,
                severity TEXT NOT NULL,
                enabled INTEGER NOT NULL,
                target_id TEXT,
                notify_toast INTEGER NOT NULL DEFAULT 1,
                notify_tray INTEGER NOT NULL DEFAULT 1,
                updated_at_ms INTEGER NOT NULL
            );

            CREATE TABLE IF NOT EXISTS alert_history (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                rule_id TEXT NOT NULL,
                rule_name TEXT NOT NULL,
                severity TEXT NOT NULL,
                state_from TEXT NOT NULL,
                state_to TEXT NOT NULL,
                observed_value REAL,
                threshold REAL NOT NULL,
                message TEXT NOT NULL,
                triggered_at_ms INTEGER NOT NULL,
                acknowledged INTEGER NOT NULL DEFAULT 0
            );
            CREATE INDEX IF NOT EXISTS idx_alert_history_ts ON alert_history(triggered_at_ms DESC);

            CREATE TABLE IF NOT EXISTS quality_targets (
                id TEXT PRIMARY KEY,
                label TEXT NOT NULL,
                host TEXT NOT NULL,
                mode TEXT NOT NULL,
                port INTEGER,
                interval_seconds INTEGER NOT NULL,
                enabled INTEGER NOT NULL,
                created_at_ms INTEGER NOT NULL
            );
            "#,
        )
        .map_err(|e| e.to_string())
    }

    pub fn flush_batch(
        &self,
        samples: &[RawMetricRow],
        traffic_deltas: &[TrafficDeltaRow],
    ) -> Result<(), String> {
        if samples.is_empty() && traffic_deltas.is_empty() {
            return Ok(());
        }
        let mut conn = self.conn.lock().map_err(|e| e.to_string())?;
        let tx = conn.transaction().map_err(|e| e.to_string())?;

        if !samples.is_empty() {
            let mut stmt = tx
                .prepare_cached(
                    r#"
                    INSERT INTO metric_samples_raw (
                        ts_ms, cpu_pct, cpu_freq_mhz, mem_pct, mem_used_bytes,
                        gpu_pct, gpu_mem_pct, gpu_temp_c, disk_read_bps, disk_write_bps,
                        net_up_bps, net_down_bps, cpu_temp_c
                    ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)
                    "#,
                )
                .map_err(|e| e.to_string())?;
            for row in samples {
                stmt.execute(params![
                    row.ts_ms,
                    row.cpu_pct,
                    row.cpu_freq_mhz,
                    row.mem_pct,
                    row.mem_used_bytes,
                    row.gpu_pct,
                    row.gpu_mem_pct,
                    row.gpu_temp_c,
                    row.disk_read_bps,
                    row.disk_write_bps,
                    row.net_up_bps,
                    row.net_down_bps,
                    row.cpu_temp_c
                ])
                .map_err(|e| e.to_string())?;
            }
        }

        if !traffic_deltas.is_empty() {
            let now_ms = now_epoch_ms();
            let mut stmt = tx
                .prepare_cached(
                    r#"
                    INSERT INTO network_traffic_daily (
                        day_key, adapter_luid, adapter_name, is_virtual,
                        rx_bytes, tx_bytes, active_seconds, gap_observed, updated_at_ms
                    ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)
                    ON CONFLICT(day_key, adapter_luid) DO UPDATE SET
                        adapter_name = excluded.adapter_name,
                        is_virtual = excluded.is_virtual,
                        rx_bytes = network_traffic_daily.rx_bytes + excluded.rx_bytes,
                        tx_bytes = network_traffic_daily.tx_bytes + excluded.tx_bytes,
                        active_seconds = network_traffic_daily.active_seconds + excluded.active_seconds,
                        gap_observed = MAX(network_traffic_daily.gap_observed, excluded.gap_observed),
                        updated_at_ms = excluded.updated_at_ms
                    "#,
                )
                .map_err(|e| e.to_string())?;
            for td in traffic_deltas {
                stmt.execute(params![
                    td.day_key,
                    td.adapter_luid as i64,
                    td.adapter_name,
                    if td.is_virtual { 1 } else { 0 },
                    td.delta_rx_bytes as i64,
                    td.delta_tx_bytes as i64,
                    td.active_seconds as i64,
                    if td.gap_observed { 1 } else { 0 },
                    now_ms
                ])
                .map_err(|e| e.to_string())?;
            }
        }

        tx.commit().map_err(|e| e.to_string())
    }

    pub fn run_rollups_and_prune(
        &self,
        retention_days: u32,
        max_size_mb: u32,
    ) -> Result<(), String> {
        let now_ms = now_epoch_ms();
        let raw_retention_ms = now_ms - 6 * 3_600_000i64; // keep raw 6h
        let min_retention_ms = now_ms - (retention_days.clamp(1, 365) as i64) * 86_400_000i64;

        {
            let mut conn = self.conn.lock().map_err(|e| e.to_string())?;
            let tx = conn.transaction().map_err(|e| e.to_string())?;

            // Rollup last 24h raw into 1-minute buckets
            let rollup_1m_since = now_ms - 24 * 3_600_000i64;
            tx.execute(
                r#"
                INSERT INTO metric_rollups_1m (
                    bucket_ms, sample_count, cpu_avg, cpu_max, mem_avg, mem_max,
                    gpu_avg, gpu_max, disk_read_avg, disk_write_avg,
                    net_up_avg, net_down_avg, net_up_max, net_down_max
                )
                SELECT
                    (ts_ms / 60000) * 60000 AS bucket_ms,
                    COUNT(*),
                    AVG(cpu_pct), MAX(cpu_pct),
                    AVG(mem_pct), MAX(mem_pct),
                    AVG(gpu_pct), MAX(gpu_pct),
                    AVG(disk_read_bps), AVG(disk_write_bps),
                    AVG(net_up_bps), AVG(net_down_bps),
                    MAX(net_up_bps), MAX(net_down_bps)
                FROM metric_samples_raw
                WHERE ts_ms >= ?1
                GROUP BY (ts_ms / 60000) * 60000
                ON CONFLICT(bucket_ms) DO UPDATE SET
                    sample_count = excluded.sample_count,
                    cpu_avg = excluded.cpu_avg,
                    cpu_max = excluded.cpu_max,
                    mem_avg = excluded.mem_avg,
                    mem_max = excluded.mem_max,
                    gpu_avg = excluded.gpu_avg,
                    gpu_max = excluded.gpu_max,
                    disk_read_avg = excluded.disk_read_avg,
                    disk_write_avg = excluded.disk_write_avg,
                    net_up_avg = excluded.net_up_avg,
                    net_down_avg = excluded.net_down_avg,
                    net_up_max = excluded.net_up_max,
                    net_down_max = excluded.net_down_max
                "#,
                params![rollup_1m_since],
            )
            .map_err(|e| e.to_string())?;

            // Rollup 1m buckets into 1h buckets
            let rollup_1h_since = now_ms - 48 * 3_600_000i64;
            tx.execute(
                r#"
                INSERT INTO metric_rollups_1h (
                    bucket_ms, sample_count, cpu_avg, cpu_max, mem_avg, mem_max,
                    gpu_avg, gpu_max, disk_read_avg, disk_write_avg,
                    net_up_avg, net_down_avg, net_up_max, net_down_max
                )
                SELECT
                    (bucket_ms / 3600000) * 3600000 AS h_bucket,
                    SUM(sample_count),
                    AVG(cpu_avg), MAX(cpu_max),
                    AVG(mem_avg), MAX(mem_max),
                    AVG(gpu_avg), MAX(gpu_max),
                    AVG(disk_read_avg), AVG(disk_write_avg),
                    AVG(net_up_avg), AVG(net_down_avg),
                    MAX(net_up_max), MAX(net_down_max)
                FROM metric_rollups_1m
                WHERE bucket_ms >= ?1
                GROUP BY (bucket_ms / 3600000) * 3600000
                ON CONFLICT(bucket_ms) DO UPDATE SET
                    sample_count = excluded.sample_count,
                    cpu_avg = excluded.cpu_avg,
                    cpu_max = excluded.cpu_max,
                    mem_avg = excluded.mem_avg,
                    mem_max = excluded.mem_max,
                    gpu_avg = excluded.gpu_avg,
                    gpu_max = excluded.gpu_max,
                    disk_read_avg = excluded.disk_read_avg,
                    disk_write_avg = excluded.disk_write_avg,
                    net_up_avg = excluded.net_up_avg,
                    net_down_avg = excluded.net_down_avg,
                    net_up_max = excluded.net_up_max,
                    net_down_max = excluded.net_down_max
                "#,
                params![rollup_1h_since],
            )
            .map_err(|e| e.to_string())?;

            // Prune aged samples
            tx.execute(
                "DELETE FROM metric_samples_raw WHERE ts_ms < ?1",
                params![raw_retention_ms],
            )
            .map_err(|e| e.to_string())?;
            tx.execute(
                "DELETE FROM metric_rollups_1m WHERE bucket_ms < ?1",
                params![now_ms - 7 * 86_400_000i64],
            )
            .map_err(|e| e.to_string())?;
            tx.execute(
                "DELETE FROM metric_rollups_1h WHERE bucket_ms < ?1",
                params![min_retention_ms],
            )
            .map_err(|e| e.to_string())?;
            tx.execute(
                "DELETE FROM alert_history WHERE triggered_at_ms < ?1",
                params![min_retention_ms],
            )
            .map_err(|e| e.to_string())?;

            tx.commit().map_err(|e| e.to_string())?;
        }

        // Enforce file size cap
        let max_bytes = (max_size_mb.clamp(8, 2048) as u64) * 1024 * 1024;
        if let Ok(meta) = fs::metadata(&self.path) {
            if meta.len() > max_bytes {
                let conn = self.conn.lock().map_err(|e| e.to_string())?;
                conn.execute(
                    "DELETE FROM metric_samples_raw WHERE id IN (SELECT id FROM metric_samples_raw ORDER BY ts_ms ASC LIMIT 5000)",
                    [],
                )
                .map_err(|e| e.to_string())?;
                let _ = conn.execute_batch("PRAGMA wal_checkpoint(TRUNCATE);");
            }
        }

        Ok(())
    }

    pub fn query_history(
        &self,
        range: &str,
        max_points: usize,
    ) -> Result<HistorySeriesResponse, String> {
        let now_ms = now_epoch_ms();
        let (window_ms, use_table, granularity) = match range {
            "15m" => (15 * 60_000i64, "raw", "raw"),
            "1h" => (3_600_000i64, "raw", "raw"),
            "6h" => (6 * 3_600_000i64, "1m", "1m"),
            "24h" => (24 * 3_600_000i64, "1m", "1m"),
            "7d" => (7 * 86_400_000i64, "1h", "1h"),
            "30d" => (30 * 86_400_000i64, "1h", "1h"),
            _ => (3_600_000i64, "raw", "raw"),
        };
        let since_ms = now_ms - window_ms;
        let conn = self.conn.lock().map_err(|e| e.to_string())?;

        let mut points = if use_table == "raw" {
            let mut stmt = conn
                .prepare(
                    r#"
                    SELECT ts_ms, cpu_pct, mem_pct, gpu_pct, disk_read_bps, disk_write_bps, net_up_bps, net_down_bps
                    FROM metric_samples_raw
                    WHERE ts_ms >= ?1
                    ORDER BY ts_ms ASC
                    "#,
                )
                .map_err(|e| e.to_string())?;
            let rows = stmt
                .query_map(params![since_ms], |row| {
                    let cpu: Option<f64> = row.get(1)?;
                    let mem: Option<f64> = row.get(2)?;
                    let gpu: Option<f64> = row.get(3)?;
                    Ok(HistoryPointDto {
                        ts_ms: row.get(0)?,
                        sample_count: 1,
                        cpu_avg: cpu,
                        cpu_max: cpu,
                        mem_avg: mem,
                        mem_max: mem,
                        gpu_avg: gpu,
                        gpu_max: gpu,
                        disk_read_avg: row.get(4)?,
                        disk_write_avg: row.get(5)?,
                        net_up_avg: row.get(6)?,
                        net_down_avg: row.get(7)?,
                    })
                })
                .map_err(|e| e.to_string())?;
            rows.filter_map(Result::ok).collect::<Vec<_>>()
        } else {
            let table = if use_table == "1m" {
                "metric_rollups_1m"
            } else {
                "metric_rollups_1h"
            };
            let sql = format!(
                r#"
                SELECT bucket_ms, sample_count, cpu_avg, cpu_max, mem_avg, mem_max,
                       gpu_avg, gpu_max, disk_read_avg, disk_write_avg, net_up_avg, net_down_avg
                FROM {table}
                WHERE bucket_ms >= ?1
                ORDER BY bucket_ms ASC
                "#
            );
            let mut stmt = conn.prepare(&sql).map_err(|e| e.to_string())?;
            let rows = stmt
                .query_map(params![since_ms], |row| {
                    Ok(HistoryPointDto {
                        ts_ms: row.get(0)?,
                        sample_count: row.get(1)?,
                        cpu_avg: row.get(2)?,
                        cpu_max: row.get(3)?,
                        mem_avg: row.get(4)?,
                        mem_max: row.get(5)?,
                        gpu_avg: row.get(6)?,
                        gpu_max: row.get(7)?,
                        disk_read_avg: row.get(8)?,
                        disk_write_avg: row.get(9)?,
                        net_up_avg: row.get(10)?,
                        net_down_avg: row.get(11)?,
                    })
                })
                .map_err(|e| e.to_string())?;
            rows.filter_map(Result::ok).collect::<Vec<_>>()
        };

        let limit = max_points.clamp(30, 1200);
        if points.len() > limit {
            let step = (points.len() as f64 / limit as f64).ceil() as usize;
            points = points.into_iter().step_by(step.max(1)).collect();
        }

        Ok(HistorySeriesResponse {
            range: range.to_string(),
            granularity: granularity.to_string(),
            points,
        })
    }

    pub fn query_traffic_summary(&self, days: u32) -> Result<TrafficSummaryResponse, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let today = current_day_key();
        let month_prefix = &today[..7.min(today.len())];

        let mut stmt = conn
            .prepare(
                r#"
                SELECT day_key, adapter_luid, adapter_name, is_virtual,
                       rx_bytes, tx_bytes, active_seconds, gap_observed
                FROM network_traffic_daily
                ORDER BY day_key DESC, (rx_bytes + tx_bytes) DESC
                LIMIT ?1
                "#,
            )
            .map_err(|e| e.to_string())?;
        let limit = (days.clamp(1, 90) * 16) as i64;
        let rows = stmt
            .query_map(params![limit], |row| {
                let luid_i64: i64 = row.get(1)?;
                let is_virt: i64 = row.get(3)?;
                let rx_i64: i64 = row.get(4)?;
                let tx_i64: i64 = row.get(5)?;
                let act_i64: i64 = row.get(6)?;
                let gap_i64: i64 = row.get(7)?;
                Ok(AdapterTrafficDayDto {
                    day_key: row.get(0)?,
                    adapter_luid: luid_i64 as u64,
                    adapter_name: row.get(2)?,
                    is_virtual: is_virt != 0,
                    rx_bytes: rx_i64.max(0) as u64,
                    tx_bytes: tx_i64.max(0) as u64,
                    active_seconds: act_i64.max(0) as u64,
                    gap_observed: gap_i64 != 0,
                })
            })
            .map_err(|e| e.to_string())?;

        let daily_rows: Vec<AdapterTrafficDayDto> = rows.filter_map(Result::ok).collect();
        let mut today_rx = 0u64;
        let mut today_tx = 0u64;
        let mut month_rx = 0u64;
        let mut month_tx = 0u64;
        let mut has_gaps = false;

        for r in &daily_rows {
            if r.gap_observed {
                has_gaps = true;
            }
            if !r.is_virtual {
                if r.day_key == today {
                    today_rx = today_rx.saturating_add(r.rx_bytes);
                    today_tx = today_tx.saturating_add(r.tx_bytes);
                }
                if r.day_key.starts_with(month_prefix) {
                    month_rx = month_rx.saturating_add(r.rx_bytes);
                    month_tx = month_tx.saturating_add(r.tx_bytes);
                }
            }
        }

        Ok(TrafficSummaryResponse {
            today_rx_bytes: today_rx,
            today_tx_bytes: today_tx,
            month_rx_bytes: month_rx,
            month_tx_bytes: month_tx,
            has_gaps,
            daily_rows,
        })
    }

    pub fn list_alert_rules(&self) -> Result<Vec<StoredAlertRule>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn
            .prepare(
                r#"
                SELECT id, name, metric, operator, threshold, duration_seconds,
                       hysteresis, cooldown_seconds, severity, enabled, target_id,
                       notify_toast, notify_tray, updated_at_ms
                FROM alert_rules
                ORDER BY updated_at_ms DESC, name ASC
                "#,
            )
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], |row| {
                let dur: i64 = row.get(5)?;
                let cd: i64 = row.get(7)?;
                let enabled_i: i64 = row.get(9)?;
                let toast_i: i64 = row.get(11)?;
                let tray_i: i64 = row.get(12)?;
                Ok(StoredAlertRule {
                    id: row.get(0)?,
                    name: row.get(1)?,
                    metric: row.get(2)?,
                    operator: row.get(3)?,
                    threshold: row.get(4)?,
                    duration_seconds: dur.max(0) as u32,
                    hysteresis: row.get(6)?,
                    cooldown_seconds: cd.max(0) as u32,
                    severity: row.get(8)?,
                    enabled: enabled_i != 0,
                    target_id: row.get(10)?,
                    notify_toast: toast_i != 0,
                    notify_tray: tray_i != 0,
                    updated_at_ms: row.get(13)?,
                })
            })
            .map_err(|e| e.to_string())?;
        Ok(rows.filter_map(Result::ok).collect())
    }

    pub fn upsert_alert_rule(&self, rule: &StoredAlertRule) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            r#"
            INSERT INTO alert_rules (
                id, name, metric, operator, threshold, duration_seconds,
                hysteresis, cooldown_seconds, severity, enabled, target_id,
                notify_toast, notify_tray, updated_at_ms
            ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14)
            ON CONFLICT(id) DO UPDATE SET
                name = excluded.name,
                metric = excluded.metric,
                operator = excluded.operator,
                threshold = excluded.threshold,
                duration_seconds = excluded.duration_seconds,
                hysteresis = excluded.hysteresis,
                cooldown_seconds = excluded.cooldown_seconds,
                severity = excluded.severity,
                enabled = excluded.enabled,
                target_id = excluded.target_id,
                notify_toast = excluded.notify_toast,
                notify_tray = excluded.notify_tray,
                updated_at_ms = excluded.updated_at_ms
            "#,
            params![
                rule.id,
                rule.name,
                rule.metric,
                rule.operator,
                rule.threshold,
                rule.duration_seconds as i64,
                rule.hysteresis,
                rule.cooldown_seconds as i64,
                rule.severity,
                if rule.enabled { 1 } else { 0 },
                rule.target_id,
                if rule.notify_toast { 1 } else { 0 },
                if rule.notify_tray { 1 } else { 0 },
                rule.updated_at_ms,
            ],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn delete_alert_rule(&self, id: &str) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute("DELETE FROM alert_rules WHERE id = ?1", params![id])
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    #[allow(clippy::too_many_arguments)]
    pub fn append_alert_event(
        &self,
        rule_id: &str,
        rule_name: &str,
        severity: &str,
        state_from: &str,
        state_to: &str,
        observed_value: Option<f64>,
        threshold: f64,
        message: &str,
        triggered_at_ms: i64,
    ) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            r#"
            INSERT INTO alert_history (
                rule_id, rule_name, severity, state_from, state_to,
                observed_value, threshold, message, triggered_at_ms, acknowledged
            ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, 0)
            "#,
            params![
                rule_id,
                rule_name,
                severity,
                state_from,
                state_to,
                observed_value,
                threshold,
                message,
                triggered_at_ms
            ],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn list_alert_history(&self, limit: usize) -> Result<Vec<AlertHistoryEventDto>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn
            .prepare(
                r#"
                SELECT id, rule_id, rule_name, severity, state_from, state_to,
                       observed_value, threshold, message, triggered_at_ms, acknowledged
                FROM alert_history
                ORDER BY triggered_at_ms DESC, id DESC
                LIMIT ?1
                "#,
            )
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map(params![limit.clamp(1, 500) as i64], |row| {
                let ack: i64 = row.get(10)?;
                Ok(AlertHistoryEventDto {
                    id: row.get(0)?,
                    rule_id: row.get(1)?,
                    rule_name: row.get(2)?,
                    severity: row.get(3)?,
                    state_from: row.get(4)?,
                    state_to: row.get(5)?,
                    observed_value: row.get(6)?,
                    threshold: row.get(7)?,
                    message: row.get(8)?,
                    triggered_at_ms: row.get(9)?,
                    acknowledged: ack != 0,
                })
            })
            .map_err(|e| e.to_string())?;
        Ok(rows.filter_map(Result::ok).collect())
    }

    pub fn acknowledge_alert_history(&self, id: Option<i64>) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        if let Some(event_id) = id {
            conn.execute(
                "UPDATE alert_history SET acknowledged = 1 WHERE id = ?1",
                params![event_id],
            )
            .map_err(|e| e.to_string())?;
        } else {
            conn.execute("UPDATE alert_history SET acknowledged = 1", [])
                .map_err(|e| e.to_string())?;
        }
        Ok(())
    }

    pub fn clear_alert_history(&self) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute("DELETE FROM alert_history", [])
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn list_quality_targets(&self) -> Result<Vec<QualityTargetDto>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn
            .prepare(
                r#"
                SELECT id, label, host, mode, port, interval_seconds, enabled, created_at_ms
                FROM quality_targets
                ORDER BY created_at_ms ASC
                "#,
            )
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], |row| {
                let port: Option<i64> = row.get(4)?;
                let interval: i64 = row.get(5)?;
                let enabled_i: i64 = row.get(6)?;
                Ok(QualityTargetDto {
                    id: row.get(0)?,
                    label: row.get(1)?,
                    host: row.get(2)?,
                    mode: row.get(3)?,
                    port: port.map(|p| p as u16),
                    interval_seconds: interval.max(5) as u32,
                    enabled: enabled_i != 0,
                    created_at_ms: row.get(7)?,
                })
            })
            .map_err(|e| e.to_string())?;
        Ok(rows.filter_map(Result::ok).collect())
    }

    pub fn upsert_quality_target(&self, target: &QualityTargetDto) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            r#"
            INSERT INTO quality_targets (
                id, label, host, mode, port, interval_seconds, enabled, created_at_ms
            ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
            ON CONFLICT(id) DO UPDATE SET
                label = excluded.label,
                host = excluded.host,
                mode = excluded.mode,
                port = excluded.port,
                interval_seconds = excluded.interval_seconds,
                enabled = excluded.enabled
            "#,
            params![
                target.id,
                target.label,
                target.host,
                target.mode,
                target.port.map(|p| p as i64),
                target.interval_seconds.max(5) as i64,
                if target.enabled { 1 } else { 0 },
                target.created_at_ms,
            ],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn delete_quality_target(&self, id: &str) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute("DELETE FROM quality_targets WHERE id = ?1", params![id])
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn db_stats(&self) -> Result<HistoryDbStats, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let raw_rows: i64 = conn
            .query_row("SELECT COUNT(*) FROM metric_samples_raw", [], |r| r.get(0))
            .unwrap_or(0);
        let rollup_1m_rows: i64 = conn
            .query_row("SELECT COUNT(*) FROM metric_rollups_1m", [], |r| r.get(0))
            .unwrap_or(0);
        let rollup_1h_rows: i64 = conn
            .query_row("SELECT COUNT(*) FROM metric_rollups_1h", [], |r| r.get(0))
            .unwrap_or(0);
        let traffic_rows: i64 = conn
            .query_row("SELECT COUNT(*) FROM network_traffic_daily", [], |r| {
                r.get(0)
            })
            .unwrap_or(0);
        let alert_history_rows: i64 = conn
            .query_row("SELECT COUNT(*) FROM alert_history", [], |r| r.get(0))
            .unwrap_or(0);
        let oldest_ts_ms: Option<i64> = conn
            .query_row(
                "SELECT MIN(ts) FROM (SELECT MIN(ts_ms) AS ts FROM metric_samples_raw UNION ALL SELECT MIN(bucket_ms) FROM metric_rollups_1h)",
                [],
                |r| r.get(0),
            )
            .unwrap_or(None);
        let newest_ts_ms: Option<i64> = conn
            .query_row("SELECT MAX(ts_ms) FROM metric_samples_raw", [], |r| {
                r.get(0)
            })
            .unwrap_or(None);

        let file_size_bytes = fs::metadata(&self.path).map(|m| m.len()).unwrap_or(0);
        Ok(HistoryDbStats {
            db_path: self.path.to_string_lossy().into_owned(),
            file_size_bytes,
            raw_rows: raw_rows.max(0) as u64,
            rollup_1m_rows: rollup_1m_rows.max(0) as u64,
            rollup_1h_rows: rollup_1h_rows.max(0) as u64,
            traffic_rows: traffic_rows.max(0) as u64,
            alert_history_rows: alert_history_rows.max(0) as u64,
            oldest_ts_ms,
            newest_ts_ms,
        })
    }

    pub fn clear_history(&self) -> Result<(), String> {
        let mut conn = self.conn.lock().map_err(|e| e.to_string())?;
        let tx = conn.transaction().map_err(|e| e.to_string())?;
        tx.execute("DELETE FROM metric_samples_raw", [])
            .map_err(|e| e.to_string())?;
        tx.execute("DELETE FROM metric_rollups_1m", [])
            .map_err(|e| e.to_string())?;
        tx.execute("DELETE FROM metric_rollups_1h", [])
            .map_err(|e| e.to_string())?;
        tx.execute("DELETE FROM network_traffic_daily", [])
            .map_err(|e| e.to_string())?;
        tx.commit().map_err(|e| e.to_string())?;
        let _ = conn.execute_batch("PRAGMA wal_checkpoint(TRUNCATE); VACUUM;");
        Ok(())
    }
}

pub fn now_epoch_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

pub fn current_day_key() -> String {
    #[cfg(windows)]
    {
        use windows_sys::Win32::Foundation::SYSTEMTIME;
        use windows_sys::Win32::System::SystemInformation::GetLocalTime;
        let mut st: SYSTEMTIME = unsafe { std::mem::zeroed() };
        unsafe { GetLocalTime(&mut st) };
        format!("{:04}-{:02}-{:02}", st.wYear, st.wMonth, st.wDay)
    }
    #[cfg(not(windows))]
    {
        "1970-01-01".to_string()
    }
}

#[cfg(test)]
#[allow(clippy::expect_used)]
mod tests {
    use super::*;

    #[test]
    fn sqlite_batch_rollup_and_query_work() {
        let db = MonitorHistoryDb::open_in_memory().expect("in-memory sqlite db");
        let now = now_epoch_ms();
        let samples = vec![
            RawMetricRow {
                ts_ms: now - 20_000,
                cpu_pct: Some(20.0),
                cpu_freq_mhz: Some(3200.0),
                mem_pct: Some(50.0),
                mem_used_bytes: Some(8_000_000_000),
                gpu_pct: Some(12.0),
                gpu_mem_pct: Some(25.0),
                gpu_temp_c: Some(48.0),
                disk_read_bps: Some(1024.0),
                disk_write_bps: Some(2048.0),
                net_up_bps: Some(500.0),
                net_down_bps: Some(1500.0),
                cpu_temp_c: None,
            },
            RawMetricRow {
                ts_ms: now - 10_000,
                cpu_pct: Some(40.0),
                cpu_freq_mhz: Some(3400.0),
                mem_pct: Some(52.0),
                mem_used_bytes: Some(8_100_000_000),
                gpu_pct: Some(24.0),
                gpu_mem_pct: Some(26.0),
                gpu_temp_c: Some(49.0),
                disk_read_bps: Some(2048.0),
                disk_write_bps: Some(4096.0),
                net_up_bps: Some(1000.0),
                net_down_bps: Some(3500.0),
                cpu_temp_c: None,
            },
        ];
        let deltas = vec![TrafficDeltaRow {
            day_key: current_day_key(),
            adapter_luid: 1001,
            adapter_name: "Ethernet".to_string(),
            is_virtual: false,
            delta_rx_bytes: 5000,
            delta_tx_bytes: 1500,
            active_seconds: 2,
            gap_observed: false,
        }];
        db.flush_batch(&samples, &deltas).expect("flush batch");
        db.run_rollups_and_prune(30, 128).expect("rollups");

        let raw_res = db.query_history("15m", 100).expect("query 15m");
        assert_eq!(raw_res.granularity, "raw");
        assert_eq!(raw_res.points.len(), 2);

        let rollup_res = db.query_history("6h", 100).expect("query 6h");
        assert_eq!(rollup_res.granularity, "1m");
        assert!(!rollup_res.points.is_empty());

        let traffic = db.query_traffic_summary(7).expect("traffic summary");
        assert_eq!(traffic.today_rx_bytes, 5000);
        assert_eq!(traffic.today_tx_bytes, 1500);

        let stats = db.db_stats().expect("stats");
        assert_eq!(stats.raw_rows, 2);
        assert_eq!(stats.traffic_rows, 1);
    }

    #[test]
    fn alert_rule_and_history_crud_work() {
        let db = MonitorHistoryDb::open_in_memory().expect("db");
        let rule = StoredAlertRule {
            id: "r1".to_string(),
            name: "High CPU".to_string(),
            metric: "cpu_usage".to_string(),
            operator: "gt".to_string(),
            threshold: 90.0,
            duration_seconds: 10,
            hysteresis: 5.0,
            cooldown_seconds: 60,
            severity: "warning".to_string(),
            enabled: true,
            target_id: None,
            notify_toast: true,
            notify_tray: true,
            updated_at_ms: 1000,
        };
        db.upsert_alert_rule(&rule).expect("upsert");
        assert_eq!(db.list_alert_rules().expect("list").len(), 1);

        db.append_alert_event(
            "r1",
            "High CPU",
            "warning",
            "pending",
            "firing",
            Some(95.0),
            90.0,
            "CPU > 90%",
            2000,
        )
        .expect("append event");
        let hist = db.list_alert_history(10).expect("list hist");
        assert_eq!(hist.len(), 1);
        assert!(!hist[0].acknowledged);

        db.acknowledge_alert_history(Some(hist[0].id)).expect("ack");
        let hist2 = db.list_alert_history(10).expect("list hist2");
        assert!(hist2[0].acknowledged);

        db.delete_alert_rule("r1").expect("delete");
        assert_eq!(db.list_alert_rules().expect("list after del").len(), 0);
    }
}
