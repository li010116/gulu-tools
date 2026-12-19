use std::{
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc, Mutex,
    },
    time::{Duration, Instant},
};

use serde::{Deserialize, Serialize};
use tauri::{Manager, WebviewWindow};

use super::{
    assertions::CheckResult,
    commands,
    models::{Execution, Field},
    storage::now_ms,
    ApiDebuggerState,
};
use crate::core::{
    error::{AppError, AppResult, ErrorCode},
    tasks::{TaskManagerState, TaskStatus},
};

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RunOptions {
    pub executions: Vec<Execution>,
    pub loops: u32,
    pub interval_ms: u64,
    pub stop_on_failure: bool,
    pub title: String,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Step {
    id: String,
    name: String,
    method: String,
    status: Option<u16>,
    elapsed_ms: Option<f64>,
    passed: bool,
    error_key: Option<String>,
    checks: Vec<CheckResult>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RunSnapshot {
    status: &'static str,
    total: usize,
    steps: Vec<Step>,
}

#[derive(Clone)]
pub struct Runner {
    snapshot: Arc<Mutex<RunSnapshot>>,
    stop: Arc<AtomicBool>,
    pause: Arc<AtomicBool>,
}

impl Runner {
    pub fn snapshot(&self) -> AppResult<RunSnapshot> {
        self.snapshot
            .lock()
            .map(|snapshot| snapshot.clone())
            .map_err(|_| AppError::internal())
    }

    pub fn active(&self) -> bool {
        self.snapshot()
            .is_ok_and(|snapshot| matches!(snapshot.status, "running" | "paused" | "cancelling"))
    }

    pub fn control(&self, action: &str) -> AppResult<()> {
        match action {
            "pause" => self.pause.store(true, Ordering::Relaxed),
            "resume" => self.pause.store(false, Ordering::Relaxed),
            "cancel" => {
                self.stop.store(true, Ordering::Relaxed);
                self.status("cancelling");
            }
            _ => return Err(AppError::new(ErrorCode::InvalidArgument)),
        }
        Ok(())
    }

    fn status(&self, value: &'static str) {
        if let Ok(mut snapshot) = self.snapshot.lock() {
            snapshot.status = value;
        }
    }
}

async fn stopped(cancel: &AtomicBool) {
    while !cancel.load(Ordering::Relaxed) {
        tokio::time::sleep(Duration::from_millis(75)).await;
    }
}

pub fn spawn(window: WebviewWindow, options: RunOptions) -> AppResult<Runner> {
    if options.executions.is_empty()
        || options.executions.len() > 100
        || options.loops == 0
        || options.loops > 20
        || options.executions.len() * options.loops as usize > 200
        || options.interval_ms > 60_000
        || options.title.len() > 180
        || options
            .executions
            .iter()
            .any(|item| item.request.websocket || item.request.event_stream || item.request.grpc)
    {
        return Err(AppError::invalid_argument("api:errors.runner"));
    }
    let total = options.executions.len() * options.loops as usize;
    let tasks = window
        .try_state::<TaskManagerState>()
        .ok_or_else(AppError::internal)?;
    let (task_id, stop) = tasks.register_managed_task(
        window.app_handle(),
        "api",
        options.title,
        String::new(),
        "api-collection",
        Some(total as u64),
        true,
    )?;
    let runner = Runner {
        snapshot: Arc::new(Mutex::new(RunSnapshot {
            status: "running",
            total,
            steps: vec![],
        })),
        stop,
        pause: Arc::new(AtomicBool::new(false)),
    };
    let state = runner.clone();
    let window = window.clone();
    tauri::async_runtime::spawn(async move {
        let tasks = window.state::<TaskManagerState>();
        let mut failed = false;
        let mut current = 0;
        let mut pause_status = false;
        let id_prefix = format!("{task_id}-{}", now_ms());
        let mut extracted: Vec<Field> = vec![];
        for mut execution in (0..options.loops).flat_map(|_| options.executions.iter().cloned()) {
            let delay = Instant::now()
                + Duration::from_millis(if current == 0 { 0 } else { options.interval_ms });
            while !state.stop.load(Ordering::Relaxed)
                && (state.pause.load(Ordering::Relaxed) || Instant::now() < delay)
            {
                if state.pause.load(Ordering::Relaxed) && !pause_status {
                    state.status("paused");
                    tasks.update_managed_task(
                        window.app_handle(),
                        &task_id,
                        TaskStatus::Paused,
                        current,
                        Some(total as u64),
                        None,
                    );
                    pause_status = true;
                }
                tokio::time::sleep(Duration::from_millis(75)).await;
            }
            if state.stop.load(Ordering::Relaxed) {
                break;
            }
            if pause_status {
                state.status("running");
                pause_status = false;
            }
            tasks.update_managed_task(
                window.app_handle(),
                &task_id,
                TaskStatus::Running,
                current,
                Some(total as u64),
                None,
            );
            let id = format!("{id_prefix}-{current}");
            let name = execution.request.name.chars().take(128).collect();
            let method = execution.request.method.chars().take(32).collect();
            execution.temporary.extend(extracted.iter().cloned());
            execution.request.timeout_ms = execution.request.timeout_ms.clamp(100, 120_000);
            let work = commands::api_send(
                window.clone(),
                window.state::<ApiDebuggerState>(),
                id.clone(),
                execution,
                None,
            );
            tokio::pin!(work);
            let result = tokio::select! {
                result = &mut work => result,
                _ = stopped(&state.stop) => {
                    let _ = commands::api_cancel(window.clone(), window.state::<ApiDebuggerState>(), id.clone()).await;
                    work.await
                }
            };
            if state.stop.load(Ordering::Relaxed) {
                break;
            }
            let step = match result {
                Ok(response) => {
                    for (key, value) in response.extracted {
                        extracted.retain(|row| row.key != key);
                        if extracted.len() < 128 {
                            extracted.push(Field {
                                key,
                                value,
                                enabled: true,
                                ..Field::default()
                            });
                        }
                    }
                    Step {
                        id,
                        name,
                        method,
                        status: Some(response.status),
                        elapsed_ms: Some(response.total_ms),
                        passed: response.status < 400
                            && response.checks.iter().all(|check| check.passed),
                        error_key: None,
                        checks: response.checks,
                    }
                }
                Err(err) => Step {
                    id,
                    name,
                    method,
                    status: None,
                    elapsed_ms: None,
                    passed: false,
                    error_key: Some(err.message_key),
                    checks: vec![],
                },
            };
            failed |= !step.passed;
            current += 1;
            if let Ok(mut snapshot) = state.snapshot.lock() {
                snapshot.steps.push(step);
            }
            if failed && options.stop_on_failure {
                break;
            }
        }
        let (label, task_status) = if state.stop.load(Ordering::Relaxed) {
            ("cancelled", TaskStatus::Cancelled)
        } else if failed {
            ("failed", TaskStatus::Failed)
        } else {
            ("completed", TaskStatus::Completed)
        };
        state.status(label);
        tasks.update_managed_task(
            window.app_handle(),
            &task_id,
            task_status,
            current,
            Some(total as u64),
            failed.then(|| "api:errors.runnerFailed".into()),
        );
    });
    Ok(runner)
}
