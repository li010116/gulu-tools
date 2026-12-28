use super::*;
use std::collections::HashMap;
#[derive(Deserialize, Default)]
#[serde(default)]
pub struct Query {
    pub text: String,

    pub rows: Option<Vec<Entry>>,
    pub scope: String,
    #[serde(rename = "pidOnly")]
    pub pid_only: bool,
    pub ext: String,
    pub directory: String,
    pub shallow: bool,
    pub category: String,
    pub min: u64,
    pub max: u64,
    pub after: u64,
    pub before: u64,
    pub exact: bool,
    pub limit: usize,
    pub marks: HashMap<String, Value>,
    pub id: u64,
}
fn matches_type(p: &str, category: &str) -> bool {
    let ext = p.rsplit('.').next().unwrap_or("");
    let group = match ext {
        "doc" | "docx" | "xls" | "xlsx" | "ppt" | "pptx" | "pdf" | "txt" | "md" | "csv" => "doc",
        "png" | "bmp" | "jpg" | "jpeg" | "gif" | "webp" | "svg" => "image",
        "mp4" | "flv" | "mkv" | "avi" | "mov" | "webm" => "video",
        "mp3" | "aac" | "wav" | "ogg" | "flac" | "m4a" => "audio",
        "zip" | "rar" | "7z" | "gz" | "bz2" | "tar" | "xz" => "archive",
        "exe" | "msi" | "com" => "exe",
        "rs" | "js" | "ts" | "py" | "c" | "cpp" | "h" | "go" | "java" | "cs" | "vue" | "tsx"
        | "jsx" | "html" | "css" | "sql" | "ps1" | "sh" => "code",
        "ini" | "conf" | "json" | "toml" | "xml" | "yaml" | "yml" | "env" | "config" => "config",
        _ => "other",
    };
    group == category
}
fn inside(path: &str, directory: &str, shallow: bool) -> bool {
    let root = Path::new(directory);
    let Some(parent) = Path::new(path).parent() else {
        return false;
    };
    if shallow {
        parent == root
    } else {
        parent.starts_with(root)
    }
}
fn score(
    n: &Node,
    path: &str,
    q: &Query,
    words: &[&str],
    alias: &str,
    pinyin: bool,
    fuzzy: bool,
) -> Option<i64> {
    let e = &n.entry;
    let file = matches!(e.kind.as_str(), "file" | "app" | "folder");
    if !q.scope.is_empty()
        && q.scope != e.kind
        && !(q.scope == "file" && e.kind == "app" && index::local(&e.target))
    {
        return None;
    }
    if (q.pid_only || q.scope == "port")
        && !q.text.is_empty()
        && q.text.bytes().all(|c| c.is_ascii_digit())
    {
        let expected = if q.pid_only {
            e.detail.strip_prefix("PID ")
        } else {
            Some(e.name.as_str())
        };
        if expected != Some(&q.text) {
            return None;
        }
    }
    if (!q.ext.is_empty() && (!file || !path.ends_with(&q.ext)))
        || (!q.directory.is_empty() && (!file || !inside(path, &q.directory, q.shallow)))
        || (!q.category.is_empty() && (!file || !matches_type(path, &q.category)))
        || e.size < q.min
        || q.max != 0 && e.size > q.max
        || e.modified < q.after
        || q.before != 0 && e.modified >= q.before
    {
        return None;
    }
    if q.exact && n.lower != q.text && alias != q.text {
        return None;
    }
    if words.is_empty() {
        return Some(0);
    }
    let term = q.text.as_str();
    if !term.is_empty() {
        if alias == term {
            return Some(940);
        }
        if n.lower == term
            || (e.kind == "app"
                && term.ends_with(".exe")
                && path.rsplit(['\\', '/']).next() == Some(term))
        {
            return Some(840);
        }
        if e.kind == "file"
            && n.lower
                .rsplit_once('.')
                .is_some_and(|(stem, _)| stem == term)
        {
            return Some(750);
        }
        if (pinyin || n.lower.is_ascii()) && n.phonetic == term {
            return Some(770);
        }
        if pinyin && n.initials == term {
            return Some(735);
        }
        if synonyms(e, &n.lower).contains(&term) {
            return Some(740);
        }
    }

    // Compare whole queries on the same scale regardless of the number of words.
    let mut points = 0;
    for &word in words {
        points += if alias == word {
            590
        } else if n.lower.starts_with(word) {
            540
        } else if alias.starts_with(word) {
            530
        } else if n.lower.contains(word) {
            if token(&n.lower, word) {
                510
            } else {
                425
            }
        } else if alias.contains(word) {
            415
        } else if (pinyin || n.lower.is_ascii()) && n.phonetic.starts_with(word) {
            500
        } else if pinyin && n.initials.starts_with(word) {
            475
        } else if (pinyin || n.lower.is_ascii()) && n.phonetic.contains(word) {
            390
        } else if pinyin && n.initials.contains(word) {
            360
        } else if n.hint.contains(word) {
            if token(&n.hint, word) {
                315
            } else {
                230
            }
        } else if file && path.contains(word) {
            150
        } else if fuzzy
            && word.chars().take(3).count() == 3
            && !word.bytes().all(|b| b.is_ascii_digit())
            && {
                let mut it = n.lower.chars();
                word.chars().all(|c| it.any(|v| v == c))
            }
        {
            70
        } else {
            return None;
        };
    }
    let phrase = if words.len() > 1 && n.lower.contains(term) {
        55
    } else {
        0
    };
    Some(points / words.len() as i64 + phrase)
}

fn token(text: &str, word: &str) -> bool {
    text.split(|c: char| !c.is_alphanumeric())
        .any(|s| s == word)
}

// Match alternate names only on existing entries. Never create a launch target from text.
fn synonyms(e: &Entry, name: &str) -> &'static [&'static str] {
    match e.kind.as_str() {
        "command" => match e.target.as_str() {
            "cmd:frp.open" => &["frp", "frpc", "frp管理", "frp 管理"],
            "cmd:api.open" => &["api", "api调试", "api 调试"],
            "cmd:clipboard.open" => &[
                "clipboard",
                "剪贴板",
                "剪切板",
                "剪貼簿",
                "剪貼板",
                "剪切板管理",
            ],
            "cmd:module.openMonitor" => &["monitor", "监控", "監控"],
            "cmd:process.open" => &["process", "进程", "處理程序"],
            "cmd:port.lookup" => &["port", "端口", "連接埠"],
            _ => &[],
        },
        "app" => match name {
            "微信" | "wechat" | "weixin" => &["wechat", "weixin", "微信"],
            "计算器" | "小算盤" | "calculator" => &["calc", "calculator", "计算器", "小算盤"],
            "命令提示符" | "命令提示字元" | "command prompt" => &[
                "cmd",
                "cmd.exe",
                "命令提示符",
                "命令提示字元",
                "command prompt",
            ],
            "记事本" | "記事本" | "notepad" => &["notepad", "记事本", "記事本"],
            "visual studio code" => &["vscode", "vs code"],
            "microsoft edge" => &["edge", "msedge"],
            "google chrome" => &["chrome", "谷歌浏览器", "谷歌瀏覽器"],
            _ => &[],
        },
        _ => &[],
    }
}

fn ranked_score(base: i64, mark: &Value, now: u64, favorites: bool, recent: bool) -> i64 {
    let last = mark["last"].as_u64().unwrap_or(0) / 1000;
    let age = (now.saturating_sub(last) / 86400).min(30) as i64;
    let count = mark["count"].as_i64().unwrap_or(0).clamp(0, 30);
    let order = mark["order"].as_i64().unwrap_or(0).clamp(-30, 30);
    // Keep the full manual ordering on the home screen. In ranked searches
    // the combined preference boost is capped at 48, below the exact-match gap.
    let mut boost = 0;
    if mark["pin"] == true {
        boost += if base == 0 { 1000 } else { 24 };
    }
    if favorites && mark["fav"] == true {
        boost += if base == 0 { 65 + order } else { 12 };
    }
    if recent && last > 0 {
        let usage = 30 - age + count;
        boost += if base == 0 { usage } else { usage / 5 };
    }
    base + boost
}

pub fn find(w: &WebviewWindow, mut q: Query) -> AppResult<Value> {
    if q.text.len() > 1024 || q.rows.as_ref().is_some_and(|r| r.len() > 20000) {
        return Err(invalid());
    }
    if !q.directory.is_empty() {
        q.directory = q.directory.replace('/', "\\").to_lowercase();
        if !index::local(&q.directory) {
            return Err(invalid());
        }
    }
    let cfg = prefs(w.app_handle());
    let disabled = strings(&cfg, "disabled").collect::<Vec<_>>();
    let idx = w.state::<Index>();
    let slot = if w.label() == "main" { 0 } else { 1 };
    let order = &idx.latest[slot];
    if q.rows.is_none() {
        order.fetch_max(q.id, Ordering::Relaxed);
    }
    let own = q.rows.take().map(|r| {
        r.into_iter()
            .map(|e| (e.target.to_lowercase(), Node::new(e)))
            .collect::<Vec<_>>()
    });
    let db = if own.is_none() {
        Some(idx.entries.read().map_err(|_| AppError::internal())?)
    } else {
        None
    };
    let area = if db.is_some() && !q.directory.is_empty() {
        Some(
            idx.areas[slot]
                .data
                .read()
                .map_err(|_| AppError::internal())?,
        )
    } else {
        None
    };
    let iter: Box<dyn Iterator<Item = (&String, &Node)>> = match (own.as_ref(), db.as_ref()) {
        (Some(v), _) => Box::new(v.iter().map(|(k, n)| (k, n))),
        (_, Some(m)) if q.directory.is_empty() => Box::new(m.iter()),
        (_, Some(m)) => {
            // Seek to the directory in the ordered index rather than walking unrelated drives.
            let prefix = format!("{}\\", q.directory.trim_end_matches('\\'));
            let local = m
                .range(prefix.clone()..)
                .take_while(move |(key, _)| key.starts_with(&prefix));
            if let Some(data) = area.as_ref().filter(|a| a.directory == q.directory) {
                Box::new(local.chain(data.rows.iter().filter(|(k, _)| !m.contains_key(*k))))
            } else {
                Box::new(local)
            }
        }
        _ => return Err(invalid()),
    };
    q.text = q.text.to_lowercase();
    let words = q.text.split_whitespace().take(24).collect::<Vec<_>>();
    let limit = q.limit.clamp(5, 300);
    let mut hits: HashMap<&str, Vec<(i64, &Entry)>> = HashMap::new();
    let pin = cfg["pinyin"] != false;
    let fuzzy = cfg["fuzzy"] != false;
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs();
    for (i, (k, n)) in iter.enumerate() {
        if i % 512 == 0 && own.is_none() && order.load(Ordering::Relaxed) > q.id {
            return Err(AppError::new(ErrorCode::Cancelled));
        }
        let e = &n.entry;
        if disabled.contains(&e.kind.as_str()) || e.name.trim().is_empty() {
            continue;
        }
        let mark = q.marks.get(&e.target).unwrap_or(&Value::Null);
        if mark["hidden"] == true {
            continue;
        }
        let pinned = mark["pin"] == true;
        let fav = mark["fav"] == true;
        let last = mark["last"].as_u64().unwrap_or(0) / 1000;
        if q.text.is_empty()
            && q.scope.is_empty()
            && q.ext.is_empty()
            && q.category.is_empty()
            && q.directory.is_empty()
            && q.min == 0
            && q.max == 0
            && q.before == 0
            && q.after == 0
            && !(pinned
                || fav && cfg["favorites"] != false
                || last > 0 && cfg["recent"] != false
                || matches!(e.kind.as_str(), "command" | "custom"))
        {
            continue;
        }
        let alias = mark["alias"].as_str().unwrap_or("").to_lowercase();
        if let Some(base) = score(n, k, &q, &words, &alias, pin, fuzzy) {
            let s = ranked_score(
                base,
                mark,
                now,
                cfg["favorites"] != false,
                cfg["recent"] != false && cfg["incognito"] != true,
            );
            let list = hits.entry(&e.kind).or_default();
            list.push((s, e));
            if list.len() >= 2 * limit {
                list.sort_unstable_by_key(|(s, e)| (-s, e.name.len(), &e.name));
                list.truncate(limit)
            }
        }
    }
    let mut result = vec![];
    for mut list in hits.into_values() {
        list.sort_by_key(|(s, e)| (-s, e.name.len(), &e.name));
        for (s, e) in list.into_iter().take(limit) {
            result.push(json!({"score":s,"entry":e}))
        }
    }
    Ok(json!(result))
}

#[cfg(test)]
mod tests {
    use super::*;
    fn lookup(kind: &str, name: &str, target: &str, term: &str) -> Option<i64> {
        let n = Node::new(row(kind, name.into(), "".into(), target.into()));
        let q = Query {
            text: term.into(),
            ..Default::default()
        };
        score(
            &n,
            target,
            &q,
            &term.split_whitespace().collect::<Vec<_>>(),
            "",
            true,
            true,
        )
    }

    #[test]
    fn complete_spelling_beats_even_a_pinned_partial_match() {
        let favorite = json!({"pin":true, "fav":true, "order":30, "last":1_000_000,"count":50});
        for (term, name, other) in [
            ("wx", "微信", "微信样例.txt"),
            ("weixin", "微信", "微信开发者工具"),
            ("jsq", "计算器", "计算器帮助"),
            ("cmd", "Command Prompt", "Git CMD"),
            ("vs code", "Visual Studio Code", "VS Code Installer"),
        ] {
            let best = lookup("app", name, "", term).unwrap_or_default();
            let partial = lookup("file", other, "", term).unwrap_or_default();
            assert!(
                partial > 0 && best > ranked_score(partial, &favorite, 1000, true, true),
                "{term}"
            );
        }
        assert_eq!(ranked_score(0, &favorite, 1000, true, true), 1155);
        assert_eq!(ranked_score(540, &favorite, 1000, false, false), 564);
        assert_eq!(
            lookup("file", "texture-lab-1781062585002.png", "", "8080"),
            None
        );
        assert!(lookup("app", "微信", "", "wechat").is_some());
    }

    #[test]
    fn prefer_entry_points_and_name_matches_over_incidental_text() {
        let open = lookup("command", "打开 FRP 管理", "cmd:frp.open", "frp").unwrap_or_default();
        let logs =
            lookup("command", "FRP：查看实时日志", "cmd:frp.openLogs", "frp").unwrap_or_default();
        assert!(logs > 0 && open > logs);
        assert!(
            lookup("command", "剪贴板管理", "cmd:clipboard.open", "剪切板")
                .is_some_and(|s| s > logs)
        );
        assert!(
            lookup("file", "report.pdf", "", "report")
                > lookup("file", "notes.pdf", "c:/report/notes.pdf", "report")
        );
        assert!(
            lookup("file", "draft report.pdf", "", "draft report")
                > lookup("file", "report draft.pdf", "", "draft report")
        );
        let n = Node::new(row("app", "微信".into(), "".into(), "".into()));
        let q = Query {
            text: "wx".into(),
            exact: true,
            ..Default::default()
        };
        assert_eq!(score(&n, "", &q, &["wx"], "", true, true), None);
        assert!(score(&n, "", &q, &["wx"], "wx", true, true).is_some_and(|s| s > open));
    }

    #[test]
    fn directory_boundaries() {
        assert!(inside(r"g:\work\a.txt", r"g:\work", true));
        assert!(!inside(r"g:\work\src\a.txt", r"g:\work", true));
        assert!(inside(r"g:\work\src\a.txt", r"g:\work\", false));
        assert!(!inside(r"g:\work-copy\a.txt", r"g:\work", false));
        assert!(!inside(r"d:\work\a.txt", r"g:\", false));
        assert!(!inside(r"g:\work", r"g:\work", false));
        assert!(inside(r"g:\a.txt", r"g:\", true));
    }
    #[test]
    fn numeric_filters_avoid_partial_matches() {
        for (kind, name, detail) in [("port", "8080", "TCP"), ("process", "editor", "PID 8080")] {
            let n = Node::new(row(kind, name.into(), detail.into(), String::new()));
            for term in ["80", "8080"] {
                let q = Query {
                    scope: kind.into(),
                    pid_only: kind == "process",
                    text: term.into(),
                    ..Default::default()
                };
                assert_eq!(
                    score(&n, "", &q, &[term], "", true, true).is_some(),
                    term == "8080"
                );
            }
        }
    }
    #[test]
    fn matches_chinese_mixed_spelling_and_filters() {
        let n = Node::new(row(
            "app",
            "微信 Code".into(),
            "".into(),
            r"C:\app\wx.exe".into(),
        ));
        for word in ["微信", "weixin", "wx", "wxcode", "weixincode", "wxc"] {
            assert!(score(&n, "", &Query::default(), &[word], "", true, true).is_some())
        }
        assert!(score(&n, "", &Query::default(), &["wx"], "", false, true).is_none());
        assert!(matches_type("main.rs", "code"));
        assert!(!matches_type("main.rs", "doc"));
    }
}
