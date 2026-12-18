use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager, State};

use crate::core::error::{AppError, AppResult, ErrorCode};
use crate::core::events::{EVENT_SERVICE_UPDATED, EVENT_TASK_UPDATED};
use crate::core::tray::refresh_tray_menu;

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

/// Finite background task lifecycle states.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum TaskStatus {
    Queued,
    Running,
    Pausing,
    Paused,
    Cancelling,
    Cancelled,
    Completed,
    Failed,
    Interrupted,
}

impl TaskStatus {
    pub fn is_active(self) -> bool {
        matches!(
            self,
            Self::Queued | Self::Running | Self::Pausing | Self::Paused | Self::Cancelling
        )
    }

    pub fn is_terminal(self) -> bool {
        matches!(
            self,
            Self::Cancelled | Self::Completed | Self::Failed | Self::Interrupted
        )
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TaskItemSnapshot {
    pub id: String,
    pub module_id: String,
    pub title: String,
    pub description: String,
    pub kind: String,
    pub status: TaskStatus,
    pub current: u64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub total: Option<u64>,
    pub indeterminate: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error_message: Option<String>,
    pub can_cancel: bool,
    pub can_pause: bool,
    pub can_retry: bool,
    pub is_dev_sample: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub command_id: Option<String>,
    pub created_at_ms: u64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub started_at_ms: Option<u64>,
    pub updated_at_ms: u64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub completed_at_ms: Option<u64>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum ServiceRunState {
    Stopped,
    Starting,
    Running,
    Degraded,
    Error,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ServiceStatusSnapshot {
    pub id: String,
    pub module_id: String,
    pub name: String,
    pub status: ServiceRunState,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub detail: Option<String>,
    pub updated_at_ms: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TaskCenterSnapshotDto {
    pub tasks: Vec<TaskItemSnapshot>,
    pub services: Vec<ServiceStatusSnapshot>,
}

#[derive(Debug)]
struct TaskRecord {
    snapshot: TaskItemSnapshot,
    cancel_flag: Arc<AtomicBool>,
    pause_flag: Arc<AtomicBool>,
    fail_mode: bool,
}

#[derive(Debug, Default)]
struct TaskInner {
    tasks: HashMap<String, TaskRecord>,
    services: HashMap<String, ServiceStatusSnapshot>,
    sequence: u64,
}

#[derive(Debug, Default)]
pub struct TaskManagerState {
    inner: Mutex<TaskInner>,
}

impl TaskManagerState {
    pub fn snapshot(&self) -> AppResult<TaskCenterSnapshotDto> {
        let guard = self
            .inner
            .lock()
            .map_err(|_| AppError::new(ErrorCode::InternalError))?;
        let mut tasks: Vec<TaskItemSnapshot> =
            guard.tasks.values().map(|r| r.snapshot.clone()).collect();
        tasks.sort_by_key(|b| std::cmp::Reverse(b.created_at_ms));
        let mut services: Vec<ServiceStatusSnapshot> = guard.services.values().cloned().collect();
        services.sort_by(|a, b| a.id.cmp(&b.id));
        Ok(TaskCenterSnapshotDto { tasks, services })
    }

    pub fn active_count(&self) -> usize {
        self.inner
            .lock()
            .map(|g| {
                g.tasks
                    .values()
                    .filter(|r| r.snapshot.status.is_active())
                    .count()
            })
            .unwrap_or(0)
    }

    pub fn update_service_status(
        &self,
        app: &AppHandle,
        service: ServiceStatusSnapshot,
    ) -> AppResult<()> {
        let mut guard = self
            .inner
            .lock()
            .map_err(|_| AppError::new(ErrorCode::InternalError))?;
        guard.services.insert(service.id.clone(), service.clone());
        let _ = app.emit(EVENT_SERVICE_UPDATED, service);
        Ok(())
    }

    pub fn cancel_all_for_exit(&self) {
        if let Ok(mut guard) = self.inner.lock() {
            let ts = now_ms();
            for rec in guard.tasks.values_mut() {
                if rec.snapshot.status.is_active() {
                    rec.cancel_flag.store(true, Ordering::SeqCst);
                    if rec.snapshot.status == TaskStatus::Queued {
                        rec.snapshot.status = TaskStatus::Cancelled;
                        rec.snapshot.completed_at_ms = Some(ts);
                    } else {
                        rec.snapshot.status = TaskStatus::Cancelling;
                    }
                    rec.snapshot.updated_at_ms = ts;
                }
            }
        }
    }

    #[allow(clippy::too_many_arguments)]
    pub fn register_managed_task(
        &self,
        app: &AppHandle,
        module_id: &str,
        title: String,
        description: String,
        kind: &str,
        total: Option<u64>,
        can_cancel: bool,
    ) -> AppResult<(String, Arc<AtomicBool>)> {
        let mut guard = self
            .inner
            .lock()
            .map_err(|_| AppError::new(ErrorCode::InternalError))?;
        guard.sequence = guard.sequence.saturating_add(1);
        let id = format!("{module_id}-task-{}", guard.sequence);
        let ts = now_ms();
        let cancel_flag = Arc::new(AtomicBool::new(false));
        let pause_flag = Arc::new(AtomicBool::new(false));
        let snapshot = TaskItemSnapshot {
            id: id.clone(),
            module_id: module_id.to_string(),
            title,
            description,
            kind: kind.to_string(),
            status: TaskStatus::Running,
            current: 0,
            total,
            indeterminate: total.is_none(),
            error_message: None,
            can_cancel,
            can_pause: false,
            can_retry: false,
            is_dev_sample: false,
            command_id: None,
            created_at_ms: ts,
            started_at_ms: Some(ts),
            updated_at_ms: ts,
            completed_at_ms: None,
        };
        guard.tasks.insert(
            id.clone(),
            TaskRecord {
                snapshot: snapshot.clone(),
                cancel_flag: Arc::clone(&cancel_flag),
                pause_flag,
                fail_mode: false,
            },
        );
        drop(guard);
        emit_task_snapshot(app, &snapshot);
        Ok((id, cancel_flag))
    }

    pub fn update_managed_task(
        &self,
        app: &AppHandle,
        task_id: &str,
        status: TaskStatus,
        current: u64,
        total: Option<u64>,
        error_message: Option<String>,
    ) {
        let snap_opt = {
            if let Ok(mut guard) = self.inner.lock() {
                if let Some(rec) = guard.tasks.get_mut(task_id) {
                    let ts = now_ms();
                    rec.snapshot.status = status;
                    rec.snapshot.current = current;
                    if let Some(t) = total {
                        rec.snapshot.total = Some(t);
                        rec.snapshot.indeterminate = false;
                    }
                    rec.snapshot.error_message = error_message;
                    rec.snapshot.updated_at_ms = ts;
                    if status.is_terminal() {
                        rec.snapshot.can_cancel = false;
                        rec.snapshot.can_pause = false;
                        rec.snapshot.completed_at_ms = Some(ts);
                    }
                    Some(rec.snapshot.clone())
                } else {
                    None
                }
            } else {
                None
            }
        };
        if let Some(snap) = snap_opt {
            emit_task_snapshot(app, &snap);
        }
    }
}

fn emit_task_snapshot(app: &AppHandle, snapshot: &TaskItemSnapshot) {
    let _ = app.emit(EVENT_TASK_UPDATED, snapshot);
    refresh_tray_menu(app);
}

fn spawn_dev_sample_worker(
    app: AppHandle,
    task_id: String,
    cancel_flag: Arc<AtomicBool>,
    pause_flag: Arc<AtomicBool>,
    fail_mode: bool,
    indeterminate: bool,
) {
    tauri::async_runtime::spawn(async move {
        let total_steps: u64 = 12;
        if let Some(state) = app.try_state::<TaskManagerState>() {
            if let Ok(mut guard) = state.inner.lock() {
                if let Some(rec) = guard.tasks.get_mut(&task_id) {
                    if !rec.cancel_flag.load(Ordering::SeqCst) {
                        rec.snapshot.status = TaskStatus::Running;
                        rec.snapshot.started_at_ms = Some(now_ms());
                        rec.snapshot.updated_at_ms = now_ms();
                        emit_task_snapshot(&app, &rec.snapshot);
                    }
                }
            }
        }

        let mut step: u64 = 0;
        while step < total_steps {
            if cancel_flag.load(Ordering::SeqCst) {
                if let Some(state) = app.try_state::<TaskManagerState>() {
                    if let Ok(mut guard) = state.inner.lock() {
                        if let Some(rec) = guard.tasks.get_mut(&task_id) {
                            rec.snapshot.status = TaskStatus::Cancelled;
                            rec.snapshot.can_cancel = false;
                            rec.snapshot.can_pause = false;
                            rec.snapshot.can_retry = true;
                            rec.snapshot.updated_at_ms = now_ms();
                            rec.snapshot.completed_at_ms = Some(now_ms());
                            emit_task_snapshot(&app, &rec.snapshot);
                        }
                    }
                }
                return;
            }

            if pause_flag.load(Ordering::SeqCst) {
                if let Some(state) = app.try_state::<TaskManagerState>() {
                    if let Ok(mut guard) = state.inner.lock() {
                        if let Some(rec) = guard.tasks.get_mut(&task_id) {
                            if rec.snapshot.status == TaskStatus::Pausing
                                || rec.snapshot.status == TaskStatus::Running
                            {
                                rec.snapshot.status = TaskStatus::Paused;
                                rec.snapshot.updated_at_ms = now_ms();
                                emit_task_snapshot(&app, &rec.snapshot);
                            }
                        }
                    }
                }
                std::thread::sleep(Duration::from_millis(120));
                continue;
            }

            std::thread::sleep(Duration::from_millis(320));
            if cancel_flag.load(Ordering::SeqCst) {
                continue;
            }
            if pause_flag.load(Ordering::SeqCst) {
                continue;
            }

            step += 1;
            if fail_mode && step >= 6 {
                if let Some(state) = app.try_state::<TaskManagerState>() {
                    if let Ok(mut guard) = state.inner.lock() {
                        if let Some(rec) = guard.tasks.get_mut(&task_id) {
                            rec.snapshot.status = TaskStatus::Failed;
                            rec.snapshot.current = step;
                            rec.snapshot.error_message =
                                Some("errors:tasks.devSampleSimulatedFailure".to_string());
                            rec.snapshot.can_cancel = false;
                            rec.snapshot.can_pause = false;
                            rec.snapshot.can_retry = true;
                            rec.snapshot.updated_at_ms = now_ms();
                            rec.snapshot.completed_at_ms = Some(now_ms());
                            emit_task_snapshot(&app, &rec.snapshot);
                        }
                    }
                }
                return;
            }

            if let Some(state) = app.try_state::<TaskManagerState>() {
                if let Ok(mut guard) = state.inner.lock() {
                    if let Some(rec) = guard.tasks.get_mut(&task_id) {
                        rec.snapshot.status = TaskStatus::Running;
                        rec.snapshot.current = if indeterminate { step * 10 } else { step };
                        rec.snapshot.updated_at_ms = now_ms();
                        emit_task_snapshot(&app, &rec.snapshot);
                    }
                }
            }
        }

        if let Some(state) = app.try_state::<TaskManagerState>() {
            if let Ok(mut guard) = state.inner.lock() {
                if let Some(rec) = guard.tasks.get_mut(&task_id) {
                    rec.snapshot.status = TaskStatus::Completed;
                    if !rec.snapshot.indeterminate {
                        rec.snapshot.current = total_steps;
                    }
                    rec.snapshot.can_cancel = false;
                    rec.snapshot.can_pause = false;
                    rec.snapshot.can_retry = false;
                    rec.snapshot.updated_at_ms = now_ms();
                    rec.snapshot.completed_at_ms = Some(now_ms());
                    emit_task_snapshot(&app, &rec.snapshot);
                }
            }
        }
    });
}

#[tauri::command]
pub fn task_list(state: State<'_, TaskManagerState>) -> AppResult<TaskCenterSnapshotDto> {
    state.snapshot()
}

#[tauri::command]
pub fn task_create_dev_sample(
    app: AppHandle,
    state: State<'_, TaskManagerState>,
    fail_mode: bool,
    indeterminate: bool,
) -> AppResult<TaskItemSnapshot> {
    if !cfg!(debug_assertions) {
        let settings_state = app.state::<crate::core::settings::SettingsManagerState>();
        let dev_enabled = settings_state
            .snapshot(None)
            .map(|s| s.developer.developer_mode_enabled)
            .unwrap_or(false);
        if !dev_enabled {
            return Err(AppError::new(ErrorCode::PermissionDenied));
        }
    }

    let mut guard = state
        .inner
        .lock()
        .map_err(|_| AppError::new(ErrorCode::InternalError))?;
    guard.sequence = guard.sequence.saturating_add(1);
    let seq = guard.sequence;
    let id = format!("dev-sample-task-{seq}");
    let ts = now_ms();
    let cancel_flag = Arc::new(AtomicBool::new(false));
    let pause_flag = Arc::new(AtomicBool::new(false));

    let snapshot = TaskItemSnapshot {
        id: id.clone(),
        module_id: "devtools".to_string(),
        title: if fail_mode {
            format!("[DEV] Task Protocol Failure Verification #{seq}")
        } else if indeterminate {
            format!("[DEV] Task Indeterminate Stream #{seq}")
        } else {
            format!("[DEV] Task Lifecycle Verification #{seq}")
        },
        description: "Explicit development verification task validating task state machine, cooperative cancellation, pause/resume, and notification linkage.".to_string(),
        kind: "dev_sample".to_string(),
        status: TaskStatus::Queued,
        current: 0,
        total: if indeterminate { None } else { Some(12) },
        indeterminate,
        error_message: None,
        can_cancel: true,
        can_pause: true,
        can_retry: false,
        is_dev_sample: true,
        command_id: Some("tasks.openCenter".to_string()),
        created_at_ms: ts,
        started_at_ms: None,
        updated_at_ms: ts,
        completed_at_ms: None,
    };

    guard.tasks.insert(
        id.clone(),
        TaskRecord {
            snapshot: snapshot.clone(),
            cancel_flag: Arc::clone(&cancel_flag),
            pause_flag: Arc::clone(&pause_flag),
            fail_mode,
        },
    );
    drop(guard);

    emit_task_snapshot(&app, &snapshot);
    spawn_dev_sample_worker(app, id, cancel_flag, pause_flag, fail_mode, indeterminate);
    Ok(snapshot)
}

#[tauri::command]
pub fn task_cancel(
    app: AppHandle,
    state: State<'_, TaskManagerState>,
    task_id: String,
) -> AppResult<TaskItemSnapshot> {
    let mut guard = state
        .inner
        .lock()
        .map_err(|_| AppError::new(ErrorCode::InternalError))?;
    let rec = guard
        .tasks
        .get_mut(&task_id)
        .ok_or_else(|| AppError::invalid_argument("errors:tasks.notFound"))?;
    if !rec.snapshot.can_cancel || rec.snapshot.status.is_terminal() {
        return Ok(rec.snapshot.clone());
    }
    rec.cancel_flag.store(true, Ordering::SeqCst);
    rec.pause_flag.store(false, Ordering::SeqCst);
    rec.snapshot.status = if rec.snapshot.status == TaskStatus::Queued {
        rec.snapshot.can_cancel = false;
        rec.snapshot.can_pause = false;
        rec.snapshot.can_retry = true;
        rec.snapshot.completed_at_ms = Some(now_ms());
        TaskStatus::Cancelled
    } else {
        TaskStatus::Cancelling
    };
    rec.snapshot.updated_at_ms = now_ms();
    let snap = rec.snapshot.clone();
    drop(guard);
    emit_task_snapshot(&app, &snap);
    Ok(snap)
}

#[tauri::command]
pub fn task_pause(
    app: AppHandle,
    state: State<'_, TaskManagerState>,
    task_id: String,
) -> AppResult<TaskItemSnapshot> {
    let mut guard = state
        .inner
        .lock()
        .map_err(|_| AppError::new(ErrorCode::InternalError))?;
    let rec = guard
        .tasks
        .get_mut(&task_id)
        .ok_or_else(|| AppError::invalid_argument("errors:tasks.notFound"))?;
    if !rec.snapshot.can_pause || rec.snapshot.status != TaskStatus::Running {
        return Ok(rec.snapshot.clone());
    }
    rec.pause_flag.store(true, Ordering::SeqCst);
    rec.snapshot.status = TaskStatus::Pausing;
    rec.snapshot.updated_at_ms = now_ms();
    let snap = rec.snapshot.clone();
    drop(guard);
    emit_task_snapshot(&app, &snap);
    Ok(snap)
}

#[tauri::command]
pub fn task_resume(
    app: AppHandle,
    state: State<'_, TaskManagerState>,
    task_id: String,
) -> AppResult<TaskItemSnapshot> {
    let mut guard = state
        .inner
        .lock()
        .map_err(|_| AppError::new(ErrorCode::InternalError))?;
    let rec = guard
        .tasks
        .get_mut(&task_id)
        .ok_or_else(|| AppError::invalid_argument("errors:tasks.notFound"))?;
    if rec.snapshot.status != TaskStatus::Paused && rec.snapshot.status != TaskStatus::Pausing {
        return Ok(rec.snapshot.clone());
    }
    rec.pause_flag.store(false, Ordering::SeqCst);
    rec.snapshot.status = TaskStatus::Running;
    rec.snapshot.updated_at_ms = now_ms();
    let snap = rec.snapshot.clone();
    drop(guard);
    emit_task_snapshot(&app, &snap);
    Ok(snap)
}

#[tauri::command]
pub fn task_retry(
    app: AppHandle,
    state: State<'_, TaskManagerState>,
    task_id: String,
) -> AppResult<TaskItemSnapshot> {
    let mut guard = state
        .inner
        .lock()
        .map_err(|_| AppError::new(ErrorCode::InternalError))?;
    let rec = guard
        .tasks
        .get_mut(&task_id)
        .ok_or_else(|| AppError::invalid_argument("errors:tasks.notFound"))?;
    if !rec.snapshot.can_retry || !rec.snapshot.is_dev_sample {
        return Err(AppError::invalid_argument("errors:tasks.retryUnsupported"));
    }

    let ts = now_ms();
    rec.cancel_flag = Arc::new(AtomicBool::new(false));
    rec.pause_flag = Arc::new(AtomicBool::new(false));
    rec.snapshot.status = TaskStatus::Queued;
    rec.snapshot.current = 0;
    rec.snapshot.error_message = None;
    rec.snapshot.can_cancel = true;
    rec.snapshot.can_pause = true;
    rec.snapshot.can_retry = false;
    rec.snapshot.started_at_ms = None;
    rec.snapshot.completed_at_ms = None;
    rec.snapshot.updated_at_ms = ts;

    let cancel_flag = Arc::clone(&rec.cancel_flag);
    let pause_flag = Arc::clone(&rec.pause_flag);
    let indeterminate = rec.snapshot.indeterminate;
    let fail_mode = rec.fail_mode;
    let snap = rec.snapshot.clone();
    drop(guard);

    emit_task_snapshot(&app, &snap);
    spawn_dev_sample_worker(
        app,
        task_id,
        cancel_flag,
        pause_flag,
        fail_mode,
        indeterminate,
    );
    Ok(snap)
}

#[tauri::command]
pub fn task_clear_completed(state: State<'_, TaskManagerState>) -> AppResult<u64> {
    let mut guard = state
        .inner
        .lock()
        .map_err(|_| AppError::new(ErrorCode::InternalError))?;
    let before = guard.tasks.len();
    guard
        .tasks
        .retain(|_, rec| !rec.snapshot.status.is_terminal());
    let removed = before.saturating_sub(guard.tasks.len()) as u64;
    Ok(removed)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn task_status_classifies_active_vs_terminal_correctly() {
        assert!(TaskStatus::Queued.is_active());
        assert!(TaskStatus::Running.is_active());
        assert!(TaskStatus::Pausing.is_active());
        assert!(TaskStatus::Paused.is_active());
        assert!(TaskStatus::Cancelling.is_active());
        assert!(!TaskStatus::Completed.is_active());
        assert!(TaskStatus::Cancelled.is_terminal());
        assert!(TaskStatus::Failed.is_terminal());
    }
}
