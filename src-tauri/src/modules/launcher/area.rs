//! A bounded, window-local supplement for directories outside the permanent index.
use super::*;
use std::{
    collections::{BTreeMap, VecDeque},
    fs,
    os::windows::fs::MetadataExt,
};

const MAX_ITEMS: usize = 100_000;
const BATCH: usize = 512;

#[derive(Default)]
pub(super) struct Area {
    generation: AtomicU64,
    pub data: RwLock<Data>,
}
#[derive(Default)]
pub(super) struct Data {
    pub directory: String,
    pub rows: BTreeMap<String, Node>,
    busy: bool,
    stopped: bool,
    errors: usize,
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

impl Area {
    fn begin(&self, path: &str) -> AppResult<u64> {
        let mut data = self.data.write().map_err(|_| AppError::internal())?;
        let id = self.generation.fetch_add(1, Ordering::Relaxed) + 1;
        *data = Data {
            directory: path.to_lowercase(),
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
        }
        Ok(())
    }
    pub fn status(&self) -> AppResult<Value> {
        let data = self.data.read().map_err(|_| AppError::internal())?;
        Ok(
            json!({"directory":data.directory,"count":data.rows.len(),"busy":data.busy,"stopped":data.stopped,"errors":data.errors,"capped":data.capped}),
        )
    }

    fn scan(&self, id: u64, path: PathBuf, recursive: bool, exclude: &[String]) -> AppResult<()> {
        let cancelled = || self.generation.load(Ordering::Relaxed) != id;
        let mut queue = VecDeque::from([path]);
        let mut batch = Vec::with_capacity(BATCH);
        let mut count = 0;
        let mut errors = 0;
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
                let key = target.to_lowercase();
                if index::skip_path(&key, exclude) {
                    continue;
                }
                let Ok(meta) = item.metadata() else {
                    errors += 1;
                    continue;
                };
                if meta.file_attributes() & (0x400 | 0x4) != 0 {
                    continue;
                }
                let Some(mut node) = index::file_node(&path, &meta, false) else {
                    continue;
                };
                node.entry.detail = "area".into();
                if recursive && meta.is_dir() {
                    queue.push_back(path)
                }
                batch.push((key, node));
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
                }
            }
        }
        let mut data = self.data.write().map_err(|_| AppError::internal())?;
        if !cancelled() {
            data.rows.extend(batch);
            data.errors = errors;
            data.capped = count >= MAX_ITEMS;
            data.busy = false;
        }
        Ok(())
    }
}

pub(super) fn start(window: WebviewWindow, target: String, recursive: bool) -> AppResult<Value> {
    if !index::local(&target) {
        return Err(invalid());
    }
    let exclude = index::exclusions(&prefs(window.app_handle()));
    let id = window.state::<Index>().areas[slot(&window)].begin(&target)?;
    tauri::async_runtime::spawn_blocking(move || {
        let idx = window.state::<Index>();
        let area = &idx.areas[slot(&window)];
        if validate(&target, &exclude).is_err() {
            if let Ok(mut data) = area.data.write() {
                if area.generation.load(Ordering::Relaxed) == id {
                    data.errors = 1;
                    data.busy = false
                }
            }
            return;
        }
        let _ = area.scan(id, target.into(), recursive, &exclude);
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
        fs::write(path.join("中文 folder").join("nested.txt"), "text")?;
        fs::write(path.join("node_modules").join("skip.txt"), "text")?;
        fs::write(path.join("visible.txt"), "text")?;
        let exclude = vec!["node_modules".into()];
        let target = path.to_str().ok_or("path")?;
        validate(target, &exclude)?;
        assert!(validate(target, &[target.to_lowercase()]).is_err());
        let area = Area::default();
        let old = area.begin(target)?;
        area.scan(old, path.into(), false, &exclude)?;
        assert_eq!(area.status()?["count"], 2);
        let id = area.begin(target)?;
        area.scan(id, path.into(), true, &exclude)?;
        assert_eq!(area.status()?["count"], 3);
        area.stop(true)?;
        area.scan(old, path.into(), true, &exclude)?;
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
