use super::*;
use base64::{engine::general_purpose::STANDARD, Engine};
use sha2::{Digest, Sha256};
use std::{os::windows::fs::MetadataExt, time::Duration};
use tokio::{sync::Semaphore, time::timeout};

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
pub enum Source {
    Windows,
    Everything(u16),
    Area,
}

impl Source {
    fn enabled(self, cfg: &Value) -> bool {
        cfg["incognito"] != true
            && match self {
                Self::Area => true,
                Self::Windows => cfg["windowsSearch"] == true,
                Self::Everything(port) => {
                    port != 0 && cfg["everything"].as_u64() == Some(port.into())
                }
            }
    }
}

fn slot(w: &WebviewWindow) -> usize {
    usize::from(w.label() != "main")
}

// Only the backend can issue a reference for an actual result. Bind it to the
// exact path and source without duplicating paths in a second history database.
pub fn reference(target: &str, source: Source) -> AppResult<String> {
    let data = serde_json::to_vec(&(source, Sha256::digest(target.as_bytes()).as_slice()))
        .map_err(|_| AppError::internal())?;
    native::protect_reference(data)
        .map(|bytes| STANDARD.encode(bytes))
        .ok_or_else(|| AppError::new(ErrorCode::StorageError))
}

fn verify(target: &str, proof: &str) -> Option<Source> {
    if proof.len() > 2048 || !index::local(target) {
        return None;
    }
    let data = native::read_reference(STANDARD.decode(proof).ok()?)?;
    let (source, digest): (Source, Vec<u8>) = serde_json::from_slice(&data).ok()?;
    (digest == Sha256::digest(target.as_bytes()).as_slice()).then_some(source)
}

pub fn allowed(w: &WebviewWindow, cfg: &Value, target: &str) -> AppResult<Option<Source>> {
    let idx = w.state::<Index>();
    let recent = idx
        .external
        .lock()
        .map_err(|_| AppError::internal())?
        .iter()
        .rev()
        .find(|(path, source)| path == target && source.enabled(cfg))
        .map(|(_, source)| *source);
    let saved = idx.saved[slot(w)]
        .lock()
        .map_err(|_| AppError::internal())?
        .get(target)
        .copied();
    let lower = target.replace('/', "\\").to_lowercase();
    let scoped = idx.areas[slot(w)]
        .data
        .read()
        .map_err(|_| AppError::internal())?
        .rows
        .get(lower.as_str())
        .is_some_and(|n| n.entry.target == target);
    if scoped
        && index::local(target)
        && native::local_drive(target.as_bytes()[0])
        && !index::excluded(Path::new(&lower), &index::exclusions(cfg))
    {
        return Ok(Some(Source::Area));
    }
    Ok(recent.or(saved).filter(|source| {
        source.enabled(cfg)
            && index::local(target)
            && !index::excluded(Path::new(&lower), &index::exclusions(cfg))
            && native::local_drive(target.as_bytes()[0])
    }))
}

pub fn restore(w: &WebviewWindow, payload: &str) -> AppResult<Vec<Entry>> {
    if payload.len() > 4 * 1024 * 1024 {
        return Err(invalid());
    }
    let requests: Vec<(String, String)> = serde_json::from_str(payload).map_err(|_| invalid())?;
    if requests.len() > 2048 {
        return Err(invalid());
    }
    let cfg = prefs(w.app_handle());
    let mut approved = std::collections::HashMap::new();
    let mut rows = vec![];
    if cfg["incognito"] != true && !requests.is_empty() {
        for (target, proof) in requests {
            if let Some(source) = verify(&target, &proof).filter(|s| s.enabled(&cfg)) {
                approved.insert(target, source);
            }
        }
        for source in [
            Source::Area,
            Source::Windows,
            Source::Everything(
                cfg["everything"]
                    .as_u64()
                    .and_then(|v| v.try_into().ok())
                    .unwrap_or(0),
            ),
        ] {
            if !source.enabled(&cfg) {
                continue;
            }
            let paths = approved
                .iter()
                .filter(|(_, s)| **s == source)
                .map(|(target, _)| PathBuf::from(target))
                .collect();
            rows.extend(entries(&cfg, source, paths));
        }
    }
    let retained = rows
        .iter()
        .map(|e| e.target.as_str())
        .collect::<std::collections::HashSet<_>>();
    approved.retain(|path, _| retained.contains(path.as_str()));
    let idx = w.state::<Index>();
    *idx.saved[slot(w)]
        .lock()
        .map_err(|_| AppError::internal())? = approved;
    Ok(rows)
}

fn entries(cfg: &Value, source: Source, paths: Vec<PathBuf>) -> Vec<Entry> {
    let exclude = index::exclusions(cfg);
    let mut rows = vec![];
    let mut drives = std::collections::HashMap::new();
    for path in paths {
        let Some(target) = path.to_str() else {
            continue;
        };
        let Some(name) = path.file_name().and_then(|s| s.to_str()) else {
            continue;
        };
        let lower = target.replace('/', "\\").to_lowercase();
        if !index::local(target) || index::excluded(Path::new(&lower), &exclude) {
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
        let detail = match source {
            Source::Area => {
                if let Some(mut node) = index::file_node(&path, &m, false) {
                    node.entry.detail = "area".into();
                    node.entry.sources = Some(vec!["area".into()]);
                    rows.push(node.entry)
                }
                continue;
            }
            Source::Windows => "Windows Search",
            Source::Everything(_) => "Everything",
        };
        let kind = if m.is_dir() { "folder" } else { "file" };
        let mut e = row(kind, name.into(), detail.into(), target.into());
        e.id = Some(format!("{kind}:{lower}"));
        e.sources = Some(vec![detail.into()]);
        e.size = m.len();
        e.modified = index::now_secs(m.modified());
        rows.push(e)
    }
    rows
}

fn collect(w: &WebviewWindow, source: Source, paths: Vec<PathBuf>) -> AppResult<Vec<Entry>> {
    let cfg = prefs(w.app_handle());
    if !source.enabled(&cfg) {
        return Err(denied());
    }
    let rows = entries(&cfg, source, paths);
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
            Source::Area => return Err(invalid()),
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
    fn references_bind_to_native_path_and_source() -> AppResult<()> {
        let target = r"C:\work\文档.txt";
        for source in [Source::Area, Source::Windows, Source::Everything(9123)] {
            let proof = reference(target, source)?;
            assert_eq!(verify(target, &proof), Some(source));
            assert_eq!(verify(r"C:\work\other.txt", &proof), None);
            assert_eq!(verify(target, "invalid"), None);
        }
        Ok(())
    }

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
