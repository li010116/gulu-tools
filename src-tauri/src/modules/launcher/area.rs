//! A bounded, window-local supplement for directories outside the permanent index.
use super::*;
use std::{
    collections::{BTreeMap, VecDeque},
    fs,
    os::windows::fs::MetadataExt,
    sync::Arc,
};

const MAX_ITEMS: usize = 100_000;
const BATCH: usize = 512;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ScanRequest {
    path: String,
    #[serde(default = "default_true")]
    recursive: bool,
    #[serde(default)]
    exclude_dirs: Vec<String>,
}

fn default_true() -> bool {
    true
}

#[derive(Default)]
pub(super) struct Area {
    generation: AtomicU64,
    pub data: RwLock<Data>,
}

#[derive(Default)]
pub(super) struct Data {
    pub directory: String,
    pub rows: BTreeMap<Arc<str>, Arc<Node>>,
    pub exclude_dirs: Vec<String>,
    pub recursive: bool,
    busy: bool,
    stopped: bool,
    completed: bool,
    errors: usize,
    skipped: usize,
    capped: bool,
}

pub(super) fn slot(w: &WebviewWindow) -> usize {
    usize::from(w.label() != "main")
}

pub(super) fn validate(target: &str, exclude: &[String]) -> AppResult<()> {
    if !index::local(target)
        || target.contains(['*', '?', '"', '<', '>', '|'])
        || target.split(['\\', '/']).any(|s| s.ends_with(['.', ' ']))
    {
        return Err(invalid());
    }
    if !native::local_drive(target.as_bytes()[0])
        || index::excluded(Path::new(&target.to_lowercase()), exclude)
    {
        return Err(denied());
    }
    for dir in Path::new(target).ancestors() {
        let meta = dir.symlink_metadata().map_err(|e| {
            if e.kind() == std::io::ErrorKind::NotFound {
                AppError::new(ErrorCode::NotFound)
            } else {
                denied()
            }
        })?;
        if !meta.is_dir() || meta.file_attributes() & 0x400 != 0 {
            return Err(denied());
        }
    }
    fs::read_dir(target).map_err(|_| denied())?;
    Ok(())
}

pub(super) fn normalize_dir_for_prefix(dir: &str) -> String {
    let s = dir.replace('/', "\\").to_lowercase();
    let trimmed = s.trim_end_matches('\\');
    if trimmed.len() == 2 && trimmed.ends_with(':') {
        format!("{trimmed}\\")
    } else {
        trimmed.to_owned()
    }
}

pub(super) fn validate_excludes(root: &str, exclude_dirs: &[String]) -> AppResult<Vec<String>> {
    if exclude_dirs.len() > 32 {
        return Err(invalid());
    }
    let root_norm = normalize_dir_for_prefix(root);
    let root_path = Path::new(&root_norm);
    let mut out = Vec::with_capacity(exclude_dirs.len());
    for raw in exclude_dirs {
        let norm = normalize_dir_for_prefix(raw);
        if !index::local(&norm) {
            return Err(invalid());
        }
        let p = Path::new(&norm);
        if p == root_path || !p.starts_with(root_path) {
            return Err(invalid());
        }
        if !out.contains(&norm) {
            out.push(norm);
        }
    }
    Ok(out)
}

impl Area {
    fn begin(&self, path: &str, recursive: bool, exclude_dirs: Vec<String>) -> AppResult<u64> {
        let mut data = self.data.write().map_err(|_| AppError::internal())?;
        let id = self.generation.fetch_add(1, Ordering::Relaxed) + 1;
        *data = Data {
            directory: normalize_dir_for_prefix(path),
            exclude_dirs,
            recursive,
            busy: true,
            ..Default::default()
        };
        Ok(id)
    }

    pub fn stop(&self, clear: bool) -> AppResult<()> {
        let mut data = self.data.write().map_err(|_| AppError::internal())?;
        self.generation.fetch_add(1, Ordering::Relaxed);
        if clear {
            *data = Data::default()
        } else if data.busy {
            data.busy = false;
            data.stopped = true;
            data.completed = false;
        }
        Ok(())
    }

    pub fn status(&self) -> AppResult<Value> {
        let data = self.data.read().map_err(|_| AppError::internal())?;
        Ok(json!({
            "directory": data.directory,
            "count": data.rows.len(),
            "busy": data.busy,
            "stopped": data.stopped,
            "completed": data.completed,
            "errors": data.errors,
            "skipped": data.skipped,
            "capped": data.capped,
            "recursive": data.recursive,
            "excludeDirs": data.exclude_dirs,
        }))
    }

    fn scan(
        &self,
        id: u64,
        path: PathBuf,
        recursive: bool,
        exclude: &[String],
        query_excludes: &[String],
    ) -> AppResult<()> {
        let cancelled = || self.generation.load(Ordering::Relaxed) != id;
        let mut queue = VecDeque::from([path]);
        let mut batch: Vec<(Arc<str>, Arc<Node>)> = Vec::with_capacity(BATCH);
        let mut count = 0;
        let mut errors = 0;
        let mut skipped = 0;
        'walk: while let Some(dir) = queue.pop_front() {
            if cancelled() {
                return Ok(());
            }
            // Recheck queued directories. Do not traverse junctions or symbolic links.
            if dir
                .symlink_metadata()
                .map_or(true, |m| m.file_attributes() & 0x400 != 0)
            {
                errors += 1;
                continue;
            }
            let Ok(items) = fs::read_dir(dir) else {
                errors += 1;
                continue;
            };
            for item in items {
                if cancelled() {
                    return Ok(());
                }
                let Ok(item) = item else {
                    errors += 1;
                    continue;
                };
                let path = item.path();
                let Some(target) = path.to_str() else {
                    continue;
                };
                let key = target.replace('/', "\\").to_lowercase();
                if index::skip_path(&key, exclude)
                    || query_excludes
                        .iter()
                        .any(|ex| Path::new(&key).starts_with(Path::new(ex)))
                {
                    skipped += 1;
                    continue;
                }
                let Ok(meta) = item.metadata() else {
                    errors += 1;
                    continue;
                };
                if meta.file_attributes() & (0x400 | 0x4) != 0 {
                    skipped += 1;
                    continue;
                }
                let Some(mut node) = index::file_node(&path, &meta, false) else {
                    continue;
                };
                node.entry.detail = "area".into();
                node.entry.sources = Some(vec!["area".into()]);
                if recursive && meta.is_dir() {
                    queue.push_back(path)
                }
                batch.push((Arc::from(key), Arc::new(node)));
                count += 1;
                if count >= MAX_ITEMS {
                    break 'walk;
                }
                if batch.len() >= BATCH {
                    let mut data = self.data.write().map_err(|_| AppError::internal())?;
                    if cancelled() {
                        return Ok(());
                    }
                    data.rows.extend(batch.drain(..));
                    data.errors = errors;
                    data.skipped = skipped;
                }
            }
        }
        let mut data = self.data.write().map_err(|_| AppError::internal())?;
        if !cancelled() {
            data.rows.extend(batch);
            data.errors = errors;
            data.skipped = skipped;
            data.capped = count >= MAX_ITEMS;
            data.busy = false;
            data.completed = !data.stopped && !data.capped && errors == 0;
        }
        Ok(())
    }
}

pub(super) fn start(window: WebviewWindow, target: String, recursive: bool) -> AppResult<Value> {
    let (path, rec, raw_excludes) = if target.trim_start().starts_with('{') {
        let req: ScanRequest = serde_json::from_str(&target).map_err(|_| invalid())?;
        (req.path, req.recursive, req.exclude_dirs)
    } else {
        (target, recursive, Vec::new())
    };
    if !index::local(&path) {
        return Err(invalid());
    }
    let query_excludes = validate_excludes(&path, &raw_excludes)?;
    let exclude = index::exclusions(&prefs(window.app_handle()));
    let id =
        window.state::<Index>().areas[slot(&window)].begin(&path, rec, query_excludes.clone())?;
    tauri::async_runtime::spawn_blocking(move || {
        let idx = window.state::<Index>();
        let area = &idx.areas[slot(&window)];
        if validate(&path, &exclude).is_err() {
            if let Ok(mut data) = area.data.write() {
                if area.generation.load(Ordering::Relaxed) == id {
                    data.errors = 1;
                    data.busy = false;
                    data.completed = false;
                }
            }
            return;
        }
        let _ = area.scan(id, path.into(), rec, &exclude, &query_excludes);
    });
    Ok(Value::Null)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn shallow_recursive_exclusions_and_cancellation() -> Result<(), Box<dyn std::error::Error>> {
        let dir = tempfile::tempdir()?;
        let path = dir.path();
        fs::create_dir_all(path.join("中文 folder"))?;
        fs::create_dir_all(path.join("node_modules"))?;
        fs::create_dir_all(path.join("归档"))?;
        fs::create_dir_all(path.join("归档副本"))?;
        fs::write(path.join("中文 folder").join("nested.txt"), "text")?;
        fs::write(path.join("node_modules").join("skip.txt"), "text")?;
        fs::write(path.join("归档").join("old.pdf"), "old")?;
        fs::write(path.join("归档副本").join("keep.pdf"), "keep")?;
        fs::write(path.join("visible.txt"), "text")?;
        let exclude = vec!["node_modules".into()];
        let target = path.to_str().ok_or("path")?;
        let archive = path.join("归档");
        let archive_str = archive.to_str().ok_or("archive")?;
        let query_excludes = validate_excludes(target, &[archive_str.into()])?;
        assert!(validate_excludes(target, &[target.into()]).is_err());
        assert!(validate_excludes(target, &[r"C:\outside".into()]).is_err());
        validate(target, &exclude)?;
        assert!(validate(target, &[target.to_lowercase()]).is_err());
        let area = Area::default();
        let old = area.begin(target, false, vec![])?;
        area.scan(old, path.into(), false, &exclude, &[])?;
        assert_eq!(area.status()?["count"], 4);
        assert_eq!(area.status()?["completed"], true);

        let id = area.begin(target, true, query_excludes.clone())?;
        area.scan(id, path.into(), true, &exclude, &query_excludes)?;
        let st = area.status()?;
        assert_eq!(st["completed"], true);
        assert!(st["skipped"].as_u64().unwrap_or(0) >= 2);
        {
            let data = area.data.read().map_err(|_| "lock")?;
            assert!(!data.rows.keys().any(|k| k.ends_with("old.pdf")));
            assert!(data.rows.keys().any(|k| k.ends_with("keep.pdf")));
            assert!(data.rows.keys().any(|k| k.ends_with("nested.txt")));
        }

        area.stop(true)?;
        area.scan(old, path.into(), true, &exclude, &[])?;
        assert_eq!(area.status()?["count"], 0);
        for bad in [
            r"\\host\share",
            r"C:\foo\..\bar",
            r"C:\foo:stream",
            r"C:\foo.\bar",
        ] {
            assert!(validate(bad, &[]).is_err());
        }
        Ok(())
    }
}
