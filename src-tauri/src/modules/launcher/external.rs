use super::*;
use std::{os::windows::fs::MetadataExt, time::Duration};
use tokio::{sync::Semaphore, time::timeout};

#[derive(Clone, Copy, PartialEq)]
pub enum Source {
    Windows,
    Everything(u16),
}

impl Source {
    fn enabled(self, cfg: &Value) -> bool {
        cfg["incognito"] != true
            && match self {
                Self::Windows => cfg["windowsSearch"] == true,
                Self::Everything(port) => {
                    port != 0 && cfg["everything"].as_u64() == Some(port.into())
                }
            }
    }
}

pub fn allowed(w: &WebviewWindow, cfg: &Value, target: &str) -> AppResult<bool> {
    let idx = w.state::<Index>();
    let cache = idx.external.lock().map_err(|_| AppError::internal())?;
    Ok(cache
        .iter()
        .any(|(path, source)| path == target && source.enabled(cfg))
        && !index::excluded(Path::new(&target.to_lowercase()), &index::exclusions(cfg)))
}

fn collect(w: &WebviewWindow, source: Source, paths: Vec<PathBuf>) -> AppResult<Vec<Entry>> {
    let cfg = prefs(w.app_handle());
    if !source.enabled(&cfg) {
        return Err(denied());
    }
    let exclude = index::exclusions(&cfg);
    let mut rows = vec![];
    let mut drives = std::collections::HashMap::new();
    for path in paths {
        let Some(target) = path.to_str() else {
            continue;
        };
        let Some(name) = path.file_name().and_then(|s| s.to_str()) else {
            continue;
        };
        if !index::local(target) || index::excluded(Path::new(&target.to_lowercase()), &exclude) {
            continue;
        }
        let drive = target.as_bytes()[0].to_ascii_uppercase();
        if !*drives
            .entry(drive)
            .or_insert_with(|| native::local_drive(drive))
        {
            continue;
        }
        let Ok(m) = path.symlink_metadata() else {
            continue;
        };
        if m.file_attributes() & 0x400 != 0 {
            continue;
        }
        let mut e = row(
            if m.is_dir() { "folder" } else { "file" },
            name.into(),
            match source {
                Source::Windows => "Windows Search",
                Source::Everything(_) => "Everything",
            }
            .into(),
            target.into(),
        );
        e.size = m.len();
        e.modified = index::now_secs(m.modified());
        rows.push(e)
    }
    let idx = w.state::<Index>();
    let mut recent = idx.external.lock().map_err(|_| AppError::internal())?;
    for e in &rows {
        if recent.len() >= 600 {
            recent.pop_front();
        }
        recent.push_back((e.target.clone(), source));
    }
    Ok(rows)
}

pub async fn query(w: WebviewWindow, kind: &str, q: String) -> AppResult<Vec<Entry>> {
    static WINDOWS: Semaphore = Semaphore::const_new(1);
    let cfg = prefs(w.app_handle());
    let source = match kind {
        "windows" => Source::Windows,
        "everything" => Source::Everything(
            cfg["everything"]
                .as_u64()
                .and_then(|v| v.try_into().ok())
                .ok_or_else(denied)?,
        ),
        _ => return Err(invalid()),
    };
    if !source.enabled(&cfg) || q.contains('\0') {
        return Err(denied());
    }
    // Keep the permit on the blocking thread even when the caller times out.
    timeout(Duration::from_secs(3), async move {
        let job = match source {
            Source::Windows => {
                let permit = WINDOWS.acquire().await.map_err(|_| AppError::internal())?;
                tauri::async_runtime::spawn_blocking(move || {
                    let _permit = permit;
                    let paths = native::search_files(&q).map_err(|_| AppError::internal())?;
                    collect(&w, source, paths)
                })
            }
            Source::Everything(port) => {
                let paths = everything::query(port, &q).await?;
                tauri::async_runtime::spawn_blocking(move || collect(&w, source, paths))
            }
        };
        job.await.map_err(|_| AppError::internal())?
    })
    .await
    .map_err(|_| AppError::new(ErrorCode::Timeout))?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn explicit_sources_respect_privacy_and_port_changes() {
        assert!(!Source::Windows.enabled(&json!({})));
        let mut cfg = json!({"windowsSearch":true,"everything":8888});
        assert!(Source::Windows.enabled(&cfg));
        assert!(Source::Everything(8888).enabled(&cfg));
        assert!(!Source::Everything(8080).enabled(&cfg));
        cfg["incognito"] = json!(true);
        assert!(!Source::Windows.enabled(&cfg));
        assert!(!Source::Everything(8888).enabled(&cfg));
    }
}
