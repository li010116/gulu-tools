use super::*;
use crate::platform::windows::launcher;
use notify::{Event, EventKind, RecursiveMode, Watcher};
use rusqlite::{params, Connection};
use std::collections::{BTreeMap, HashMap, HashSet};
use std::ops::Bound;
use std::os::windows::fs::MetadataExt;
use std::sync::Arc;
use std::{fs, sync::mpsc, time::Duration};

const LIMIT: usize = 350_000;

#[derive(Default, Serialize, Clone)]
pub struct Status {
    pub busy: bool,
    pub paused: bool,
    pub errors: usize,
    pub bytes: u64,
    pub count: usize,
    pub revision: u64,
    pub capped: bool,
}

#[derive(Default)]
pub struct IndexData {
    pub entries: BTreeMap<Arc<str>, Arc<Node>>,
    pub app_keys: Vec<Arc<str>>,
    pub by_ext: HashMap<String, Vec<Arc<str>>>,
    pub by_name: BTreeMap<String, Vec<Arc<str>>>,
    pub revision: u64,
}

impl IndexData {
    pub fn from_entries(entries: BTreeMap<Arc<str>, Arc<Node>>, revision: u64) -> Self {
        let mut data = Self {
            entries,
            revision,
            ..Default::default()
        };
        data.rebuild_secondary();
        data
    }

    pub fn rebuild_secondary(&mut self) {
        self.app_keys.clear();
        self.by_ext.clear();
        self.by_name.clear();
        let entries = std::mem::take(&mut self.entries);
        for (key, node) in &entries {
            self.index_secondary(key, node);
        }
        self.entries = entries;
    }

    fn index_secondary(&mut self, key: &Arc<str>, node: &Node) {
        if node.entry.kind == "app" {
            self.app_keys.push(Arc::clone(key));
        }
        if !node.ext.is_empty() {
            self.by_ext
                .entry(node.ext.clone())
                .or_default()
                .push(Arc::clone(key));
        }
        self.by_name
            .entry(node.lower.clone())
            .or_default()
            .push(Arc::clone(key));
    }

    pub fn apply_delta(
        &mut self,
        removed_roots: &[PathBuf],
        additions: BTreeMap<Arc<str>, Arc<Node>>,
        revision: u64,
    ) {
        let mut removed_keys: HashSet<Arc<str>> = HashSet::new();
        let mut affected_exts: HashSet<String> = HashSet::new();
        let mut affected_names: HashSet<String> = HashSet::new();
        let mut affected_apps = false;

        let mut track_removed = |k: Arc<str>, node: &Node| {
            if node.entry.kind == "app" {
                affected_apps = true;
            }
            if !node.ext.is_empty() {
                affected_exts.insert(node.ext.clone());
            }
            affected_names.insert(node.lower.clone());
            removed_keys.insert(k);
        };

        for path in removed_roots {
            let k = path.to_string_lossy().replace('/', "\\").to_lowercase();
            if let Some((old_k, old_v)) = self.entries.remove_entry(k.as_str()) {
                track_removed(old_k, &old_v);
            }
            let prefix = format!("{k}\\");
            let stale: Vec<Arc<str>> = self
                .entries
                .range::<str, _>((Bound::Included(prefix.as_str()), Bound::Unbounded))
                .take_while(|(key, _)| key.starts_with(&prefix))
                .map(|(k, _)| Arc::clone(k))
                .collect();
            for stale_key in stale {
                if let Some((old_k, old_v)) = self.entries.remove_entry(stale_key.as_ref()) {
                    track_removed(old_k, &old_v);
                }
            }
        }

        for k in additions.keys() {
            if let Some((old_k, old_v)) = self.entries.remove_entry(k.as_ref()) {
                track_removed(old_k, &old_v);
            }
        }

        let large_change = removed_keys.len() + additions.len() > 2048;
        if large_change {
            for (k, v) in additions {
                self.entries.insert(k, v);
            }
            self.rebuild_secondary();
            self.revision = revision;
            return;
        }

        if !removed_keys.is_empty() {
            if affected_apps {
                self.app_keys.retain(|k| !removed_keys.contains(k));
            }
            for ext in affected_exts {
                if let Some(bucket) = self.by_ext.get_mut(&ext) {
                    bucket.retain(|k| !removed_keys.contains(k));
                    if bucket.is_empty() {
                        self.by_ext.remove(&ext);
                    }
                }
            }
            for name in affected_names {
                if let Some(bucket) = self.by_name.get_mut(&name) {
                    bucket.retain(|k| !removed_keys.contains(k));
                    if bucket.is_empty() {
                        self.by_name.remove(&name);
                    }
                }
            }
        }

        for (k, v) in additions {
            self.index_secondary(&k, &v);
            self.entries.insert(k, v);
        }
        self.revision = revision;
    }

    pub fn clear(&mut self, revision: u64) {
        self.entries.clear();
        self.app_keys.clear();
        self.by_ext.clear();
        self.by_name.clear();
        self.revision = revision;
    }
}

#[derive(Default)]
pub struct Index {
    pub(super) areas: [super::area::Area; 2],
    pub saved: [Mutex<HashMap<String, external::Source>>; 2],
    pub external: Mutex<std::collections::VecDeque<(String, external::Source)>>,
    pub data: RwLock<IndexData>,
    pub status: Mutex<Status>,
    pub latest: [AtomicU64; 2],
    pub revision: AtomicU64,
    pub epoch: AtomicU64,
    pub tx: Mutex<Option<mpsc::Sender<Job>>>,
}

pub enum Job {
    Refresh,
    Change(Vec<PathBuf>),
    Clear,
    Lost,
}

#[derive(Clone, Serialize, Deserialize, Default)]
pub struct Entry {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub id: Option<String>,
    pub kind: String,
    pub name: String,
    pub target: String,
    #[serde(default)]
    pub detail: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub subtitle: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub sources: Option<Vec<String>>,
    #[serde(default)]
    pub size: u64,
    #[serde(default)]
    pub modified: u64,
}

pub fn stable_id(entry: &Entry) -> String {
    if let Some(id) = entry.id.as_deref().filter(|s| !s.is_empty()) {
        return id.to_owned();
    }
    match entry.kind.as_str() {
        "app" | "file" | "folder" => format!(
            "{}:{}",
            entry.kind,
            entry.target.replace('/', "\\").to_lowercase()
        ),
        _ => format!("{}:{}", entry.kind, entry.target),
    }
}

pub fn last_extension(path: &str) -> String {
    let file_name = path.rsplit(['\\', '/']).next().unwrap_or(path);
    match file_name.rsplit_once('.') {
        Some((_, ext)) if !ext.is_empty() => {
            format!(".{}", ext.to_lowercase())
        }
        _ => String::new(),
    }
}

pub struct Node {
    pub search_mask: u64,
    pub entry: Entry,
    pub lower: String,
    pub phonetic: String,
    pub initials: String,
    pub hint: String,
    pub ext: String,
}

// Necessary (never sufficient) byte membership for substring and subsequence
// matches. Repeated digits are common in filenames, so keep up to three of
// each. Other bytes may collide, which only admits extra candidates.
pub(super) fn search_mask(text: &str) -> u64 {
    let mut mask = 0u64;
    for byte in text.bytes() {
        match byte {
            b'a'..=b'z' => mask |= 1 << (byte - b'a'),
            b'0'..=b'9' => {
                let first = 1u64 << (26 + byte - b'0');
                mask |= first | ((mask & (first | (first << 10))) << 10);
            }
            _ => mask |= 1 << (56 + byte % 8),
        }
    }
    mask
}

impl Node {
    pub fn new(entry: Entry) -> Self {
        use pinyin::ToPinyin;
        let lower = entry.name.to_lowercase();
        let (mut phonetic, mut initials) = (String::new(), String::new());
        for c in lower.chars() {
            if let Some(p) = c.to_pinyin() {
                phonetic.push_str(p.plain());
                initials.push_str(&p.plain()[..1])
            } else if c.is_alphanumeric() {
                phonetic.push(c);
                initials.push(c)
            }
        }
        let hint = entry.detail.to_lowercase();
        // Apps and commands can match built-in synonyms absent from all fields.
        let mask = if matches!(entry.kind.as_str(), "file" | "folder") {
            search_mask(&entry.target.replace('/', "\\").to_lowercase())
                | search_mask(&lower)
                | search_mask(&phonetic)
                | search_mask(&initials)
                | search_mask(&hint)
        } else {
            u64::MAX
        };
        let ext = if matches!(entry.kind.as_str(), "file" | "app") && local(&entry.target) {
            last_extension(&entry.target)
        } else {
            String::new()
        };
        Self {
            search_mask: mask,
            lower,
            phonetic,
            initials,
            hint,
            ext,
            entry,
        }
    }
}

pub fn now_secs(m: std::io::Result<std::time::SystemTime>) -> u64 {
    m.ok()
        .and_then(|x| x.duration_since(std::time::UNIX_EPOCH).ok())
        .map_or(0, |x| x.as_secs())
}

pub fn roots(cfg: &Value) -> Vec<(PathBuf, bool)> {
    let mut roots = launcher::roots();
    for key in ["roots", "apps"] {
        for s in strings(cfg, key) {
            if local(s) && Path::new(s).parent().is_some() {
                roots.push((s.into(), key == "apps"))
            }
        }
    }
    roots
}

pub fn local(s: &str) -> bool {
    s.len() < 32768
        && !s.contains('\0')
        && matches!(
            s.as_bytes(),
            [b'A'..=b'Z' | b'a'..=b'z', b':', b'\\' | b'/', ..]
        )
        && !s[2..].contains(':')
        && !Path::new(s)
            .components()
            .any(|c| c == std::path::Component::ParentDir)
}

pub fn exclusions(cfg: &Value) -> Vec<String> {
    if cfg["exclude"].is_array() {
        strings(cfg, "exclude").map(str::to_lowercase).collect()
    } else {
        [
            "node_modules",
            ".git",
            "target",
            "dist",
            "build",
            ".cache",
            "temp",
            "tmp",
        ]
        .into_iter()
        .map(String::from)
        .collect()
    }
}

pub fn excluded(p: &Path, ex: &[String]) -> bool {
    ex.iter().any(|s| {
        if s.contains(['\\', '/']) {
            p.starts_with(s)
        } else {
            p.iter().any(|part| part == std::ffi::OsStr::new(s))
        }
    })
}

fn scan(
    path: &Path,
    apps: bool,
    exclude: &[String],
    out: &mut BTreeMap<Arc<str>, Arc<Node>>,
    info: &mut Status,
    index: &Index,
    generation: u64,
) {
    let mut stack = vec![path.to_owned()];
    while let Some(p) = stack.pop() {
        if out.len() >= LIMIT {
            info.capped = true;
            break;
        }
        if index.epoch.load(Ordering::Relaxed) != generation {
            return;
        }
        let Some(s) = p.to_str() else { continue };
        let key = s.replace('/', "\\").to_lowercase();
        if skip_path(&key, exclude) {
            continue;
        }
        let Ok(m) = p.symlink_metadata() else {
            if p == path {
                info.errors += 1
            }
            continue;
        };
        if m.file_attributes() & (0x400 | 0x4) != 0 {
            continue;
        }
        let dir = m.is_dir();
        if dir {
            match fs::read_dir(&p) {
                Ok(items) => stack.extend(items.flatten().map(|d| d.path())),
                Err(_) => info.errors += 1,
            };
        }
        if let Some(node) = file_node(&p, &m, apps) {
            out.insert(Arc::from(key), Arc::new(node));
        }
    }
}

pub(super) fn skip_path(key: &str, exclude: &[String]) -> bool {
    key.ends_with("launcher.sqlite")
        || key.ends_with("launcher.sqlite-wal")
        || key.ends_with("launcher.sqlite-shm")
        || excluded(Path::new(key), exclude)
}

pub(super) fn file_node(path: &Path, m: &fs::Metadata, apps: bool) -> Option<Node> {
    let target = path.to_str()?;
    let app = !m.is_dir()
        && path
            .extension()
            .is_some_and(|v| v.eq_ignore_ascii_case("lnk") || v.eq_ignore_ascii_case("exe"));
    if apps && !app {
        return None;
    }
    let name = if app {
        path.file_stem()
    } else {
        path.file_name()
    }?
    .to_str()?;
    if name.eq_ignore_ascii_case("desktop.ini") {
        return None;
    }
    let kind = if app {
        "app"
    } else if m.is_dir() {
        "folder"
    } else {
        "file"
    };
    let normalized = target.replace('/', "\\").to_lowercase();
    Some(Node::new(Entry {
        id: Some(format!("{kind}:{normalized}")),
        kind: kind.into(),
        target: target.into(),
        name: name.into(),
        sources: Some(vec!["local".into()]),
        size: m.len(),
        modified: now_secs(m.modified()),
        ..Default::default()
    }))
}

fn db_open(path: &Path) -> rusqlite::Result<Connection> {
    let db = Connection::open(path)?;
    db.execute_batch("PRAGMA journal_mode=WAL;PRAGMA secure_delete=ON;CREATE TABLE IF NOT EXISTS paths(k TEXT PRIMARY KEY,v TEXT NOT NULL);CREATE TABLE IF NOT EXISTS metadata(cfg TEXT);")?;
    Ok(db)
}

fn persist(
    db: &mut Connection,
    entries: &BTreeMap<Arc<str>, Arc<Node>>,
    paths: &[PathBuf],
    cfg: &str,
) -> rusqlite::Result<()> {
    let tx = db.transaction()?;
    if paths.is_empty() {
        tx.execute_batch("DELETE FROM paths;DELETE FROM metadata;")?;
        tx.execute("INSERT INTO metadata VALUES(?)", [cfg])?;
    } else {
        for p in paths {
            let k = p.to_string_lossy().replace('/', "\\").to_lowercase();
            tx.execute(
                "DELETE FROM paths WHERE k=?1 OR substr(k,1,length(?1)+1)=?1||'\\'",
                [k],
            )?;
        }
    }
    {
        let mut stmt = tx.prepare("INSERT OR REPLACE INTO paths VALUES(?,?)")?;
        for (k, v) in entries {
            stmt.execute(params![
                k.as_ref(),
                serde_json::to_string(&v.entry).unwrap_or_default()
            ])?;
        }
    }
    tx.commit()
}

fn restore(db: &Connection, idx: &Index, cfg: &str) -> rusqlite::Result<()> {
    if !db.query_row(
        "SELECT EXISTS(SELECT 1 FROM metadata WHERE cfg=?)",
        [cfg],
        |r| r.get::<_, bool>(0),
    )? {
        return Ok(());
    }
    let mut stmt = db.prepare("SELECT k,v FROM paths LIMIT 350000")?;
    let mut restored = BTreeMap::new();
    for pair in stmt
        .query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))?
        .flatten()
    {
        if let Ok(mut item) = serde_json::from_str::<Entry>(&pair.1) {
            if pair.0 == item.target.replace('/', "\\").to_lowercase()
                && (local(&item.target) || pair.0.starts_with("shell:appsfolder\\"))
            {
                if item.id.is_none() {
                    item.id = Some(stable_id(&item));
                }
                if item.sources.is_none() {
                    item.sources = Some(vec!["local".into()]);
                }
                restored.insert(Arc::from(pair.0), Arc::new(Node::new(item)));
            }
        }
    }
    let rev = idx.revision.fetch_add(1, Ordering::Relaxed) + 1;
    let built = IndexData::from_entries(restored, rev);
    if let Ok(mut data) = idx.data.write() {
        *data = built;
    }
    Ok(())
}

fn disk_usage(path: &Path) -> u64 {
    [
        path.to_path_buf(),
        path.with_extension("sqlite-wal"),
        path.with_extension("sqlite-shm"),
    ]
    .iter()
    .filter_map(|p| fs::metadata(p).ok())
    .map(|m| m.len())
    .sum()
}

pub fn worker(
    app: tauri::AppHandle,
    rx: mpsc::Receiver<Job>,
    tx: mpsc::Sender<Job>,
    path: PathBuf,
) {
    let idx = app.state::<Index>();
    let mut db = db_open(&path)
        .or_else(|err| {
            if matches!(
                err.sqlite_error_code(),
                Some(rusqlite::ErrorCode::DatabaseCorrupt | rusqlite::ErrorCode::NotADatabase)
            ) {
                let old = path.with_extension("sqlite.bad");
                std::fs::rename(&path, old).map_err(|_| err)?;
                db_open(&path)
            } else {
                Err(err)
            }
        })
        .ok();
    let mut first = true;
    let mut watcher = None;
    while let Ok(mut job) = rx.recv() {
        let cfg = prefs(&app);
        let roots = roots(&cfg);
        let exclude = exclusions(&cfg);
        let key = serde_json::to_string(&(&roots, &exclude)).unwrap_or_default();
        if first {
            first = false;
            if let Some(d) = db.as_ref() {
                let _ = restore(d, &idx, &key);
            }
        }
        let generation = idx.epoch.load(Ordering::Relaxed);
        let mut info = Status {
            busy: true,
            paused: cfg["paused"] == true,
            ..Default::default()
        };
        if let Job::Change(delta) = &mut job {
            std::thread::sleep(Duration::from_millis(175));
            while let Ok(next) = rx.try_recv() {
                match next {
                    Job::Change(paths) => delta.extend(paths),
                    other => {
                        job = other;
                        break;
                    }
                }
            }
        }
        if matches!(job, Job::Clear) {
            watcher = None;
            let revision = idx.revision.fetch_add(1, Ordering::Relaxed) + 1;
            if let Ok(mut data) = idx.data.write() {
                data.clear(revision);
            }
            if let Ok(mut remote) = idx.external.lock() {
                remote.clear()
            }
            let cleared = db.as_mut().is_some_and(|db| {
                db.execute_batch(
                    "DELETE FROM paths;DELETE FROM metadata;VACUUM;PRAGMA wal_checkpoint(TRUNCATE);",
                )
                .is_ok()
            });
            if let Ok(mut status) = idx.status.lock() {
                *status = Status {
                    paused: true,
                    revision,
                    bytes: disk_usage(&path),
                    errors: usize::from(!cleared),
                    ..Default::default()
                }
            }
            continue;
        }
        if info.paused {
            watcher = None;
            let total = idx.data.read().map(|m| m.entries.len()).unwrap_or_default();
            if let Ok(mut s) = idx.status.lock() {
                s.count = total;
                s.bytes = disk_usage(&path);
                s.busy = false;
                s.paused = true;
            }
            continue;
        }
        let paths = match job {
            Job::Change(mut paths) if paths.len() <= 2048 => {
                paths.sort();
                paths.dedup();
                paths
            }
            _ => vec![],
        };
        if let Ok(mut s) = idx.status.lock() {
            s.busy = true;
            s.paused = false;
        }
        let mut next = BTreeMap::new();
        if paths.is_empty() {
            let send = tx.clone();
            let cache = path.to_string_lossy().to_lowercase();
            let skipped = exclude.clone();
            watcher = notify::recommended_watcher(move |res: notify::Result<Event>| {
                let msg = match res {
                    Ok(e) if e.need_rescan() => Job::Lost,
                    Ok(e)
                        if matches!(
                            e.kind,
                            EventKind::Create(_) | EventKind::Modify(_) | EventKind::Remove(_)
                        ) && !e.paths.is_empty() =>
                    {
                        let paths = e
                            .paths
                            .into_iter()
                            .filter(|p| {
                                let s = p.to_string_lossy().to_lowercase();
                                !s.starts_with(&cache) && !excluded(Path::new(&s), &skipped)
                            })
                            .collect::<Vec<_>>();
                        if paths.is_empty() {
                            return;
                        }
                        Job::Change(paths)
                    }
                    Ok(_) => return,
                    Err(_) => Job::Lost,
                };
                let _ = send.send(msg);
            })
            .ok();
            for (p, a) in &roots {
                if !watcher
                    .as_mut()
                    .is_some_and(|w| w.watch(p, RecursiveMode::Recursive).is_ok())
                {
                    info.errors += 1
                }
                scan(p, *a, &exclude, &mut next, &mut info, &idx, generation);
            }
            for p in launcher::registered() {
                if p.is_file() {
                    scan(&p, true, &exclude, &mut next, &mut info, &idx, generation)
                }
            }
            for (name, target) in launcher::packaged() {
                let lower = target.to_lowercase();
                next.insert(
                    Arc::from(lower.as_str()),
                    Arc::new(Node::new(Entry {
                        id: Some(format!("app:{lower}")),
                        name,
                        target,
                        kind: "app".into(),
                        sources: Some(vec!["local".into()]),
                        ..Default::default()
                    })),
                );
            }
        } else {
            if let Ok(s) = idx.status.lock() {
                info.errors = s.errors;
                info.capped = s.capped
            }
            for p in &paths {
                if p.starts_with(&path) {
                    continue;
                }
                if let Some((_, apps)) = roots.iter().find(|(root, _)| p.starts_with(root)) {
                    if p.exists() {
                        scan(p, *apps, &exclude, &mut next, &mut info, &idx, generation)
                    }
                }
            }
        }
        if generation != idx.epoch.load(Ordering::Relaxed) {
            continue;
        }
        if !db
            .as_mut()
            .is_some_and(|d| persist(d, &next, &paths, &key).is_ok())
        {
            info.errors += 1
        }
        let revision = idx.revision.fetch_add(1, Ordering::Relaxed) + 1;
        if paths.is_empty() {
            // Build secondary tables off-lock so readers keep using the previous snapshot.
            let rebuilt = IndexData::from_entries(next, revision);
            info.count = rebuilt.entries.len();
            if let Ok(mut data) = idx.data.write() {
                *data = rebuilt;
            }
        } else if let Ok(mut data) = idx.data.write() {
            data.apply_delta(&paths, next, revision);
            info.count = data.entries.len();
        }
        info.bytes = disk_usage(&path);
        info.revision = revision;
        info.busy = false;
        if let Ok(mut s) = idx.status.lock() {
            *s = info
        }
    }
    drop(watcher);
}

#[cfg(test)]
mod tests {
    use super::*;

    fn assert_secondary_consistent(data: &IndexData) {
        let rebuilt = IndexData::from_entries(data.entries.clone(), data.revision);
        let mut a_apps = data.app_keys.clone();
        let mut b_apps = rebuilt.app_keys.clone();
        a_apps.sort();
        b_apps.sort();
        assert_eq!(a_apps, b_apps);
        assert_eq!(data.by_ext.len(), rebuilt.by_ext.len());
        for (ext, keys) in &rebuilt.by_ext {
            let mut got = data.by_ext.get(ext).cloned().unwrap_or_default();
            let mut exp = keys.clone();
            got.sort();
            exp.sort();
            assert_eq!(got, exp, "ext bucket mismatch for {ext}");
        }
        assert_eq!(data.by_name.len(), rebuilt.by_name.len());
        for (name, keys) in &rebuilt.by_name {
            let mut got = data.by_name.get(name).cloned().unwrap_or_default();
            let mut exp = keys.clone();
            got.sort();
            exp.sort();
            assert_eq!(got, exp, "name bucket mismatch for {name}");
        }
    }

    #[test]
    fn accepts_only_absolute_drive_paths() {
        for s in [
            r"\\share\file",
            r"\\?\C:\File",
            r"C:\a\..\b",
            r"C:\a:ads",
            "https://example.org",
            "cmd /c echo",
            "C:\\a\0.exe",
        ] {
            assert!(!local(s))
        }
        assert!(local(r"C:\工作\demo.rs"));
    }

    #[test]
    fn durable_index_filters_and_removes_directory_descendants(
    ) -> Result<(), Box<dyn std::error::Error>> {
        let temp = tempfile::tempdir()?;
        let root = temp.path().join("work");
        let folder = root.join("src");
        let skip = root.join("node_modules");
        fs::create_dir_all(&folder)?;
        fs::create_dir(&skip)?;
        fs::write(folder.join("微信.txt"), "works")?;
        fs::write(skip.join("bad.txt"), "ignore")?;
        fs::write(root.join("src-copy.txt"), "keep")?;
        let state = Index::default();
        let mut map = BTreeMap::new();
        let mut info = Status::default();
        scan(
            &root,
            false,
            &["node_modules".into()],
            &mut map,
            &mut info,
            &state,
            0,
        );
        assert_eq!(info.errors, 0);
        assert_eq!(map.len(), 4);
        assert!(map.values().any(|n| n.initials.starts_with("wx")));
        let file = temp.path().join("test.sqlite");
        let mut db = db_open(&file)?;
        persist(&mut db, &map, &[], "a")?;
        assert!(disk_usage(&file) > fs::metadata(&file)?.len());
        restore(&db, &state, "b")?;
        assert!(state.data.read().map_err(|_| "lock")?.entries.is_empty());
        persist(&mut db, &BTreeMap::new(), &[folder], "a")?;
        restore(&db, &state, "a")?;
        let stored = state.data.read().map_err(|_| "lock")?;
        assert_eq!(stored.entries.len(), 2);
        assert!(stored.entries.values().any(|n| n.lower == "src-copy.txt"));
        assert_secondary_consistent(&stored);
        Ok(())
    }

    #[test]
    fn incremental_delta_add_modify_rename_delete_stays_consistent(
    ) -> Result<(), Box<dyn std::error::Error>> {
        let temp = tempfile::tempdir()?;
        let root = temp.path().join("proj");
        let sub = root.join("sub");
        fs::create_dir_all(&sub)?;
        let f1 = sub.join("report.pdf");
        let f2 = root.join("tool.exe");
        fs::write(&f1, "v1")?;
        fs::write(&f2, "bin")?;

        let state = Index::default();
        let mut initial = BTreeMap::new();
        let mut info = Status::default();
        scan(&root, false, &[], &mut initial, &mut info, &state, 0);
        let mut data = IndexData::from_entries(initial, 1);
        assert_secondary_consistent(&data);
        assert_eq!(data.app_keys.len(), 1);
        assert_eq!(data.by_ext.get(".pdf").map(Vec::len), Some(1));

        // Modify + rename inside sub
        let f1_renamed = sub.join("final.docx");
        fs::rename(&f1, &f1_renamed)?;
        fs::write(&f2, "bin-updated")?;
        let mut delta = BTreeMap::new();
        scan(&sub, false, &[], &mut delta, &mut info, &state, 0);
        scan(&f2, false, &[], &mut delta, &mut info, &state, 0);
        data.apply_delta(&[sub.clone(), f2.clone()], delta, 2);
        assert_secondary_consistent(&data);
        assert!(!data.by_ext.contains_key(".pdf"));
        assert_eq!(data.by_ext.get(".docx").map(Vec::len), Some(1));
        assert_eq!(data.app_keys.len(), 1);

        // Delete subdirectory
        fs::remove_dir_all(&sub)?;
        data.apply_delta(&[sub], BTreeMap::new(), 3);
        assert_secondary_consistent(&data);
        assert!(!data.by_ext.contains_key(".docx"));
        assert_eq!(data.app_keys.len(), 1);

        // Cancelled rebuild leaves previous snapshot intact
        state.epoch.fetch_add(1, Ordering::Relaxed);
        let mut aborted = BTreeMap::new();
        scan(&root, false, &[], &mut aborted, &mut info, &state, 0);
        assert!(aborted.is_empty());
        assert_eq!(data.entries.len(), 2);
        Ok(())
    }
}
