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
        || (!q.directory.is_empty() && (!file || !Path::new(path).starts_with(&q.directory)))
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
    let mut points = if n.lower == q.text { 110 } else { 0 };
    for word in words {
        points += if alias == *word {
            300
        } else if n.lower.starts_with(word) {
            145
        } else if alias.contains(word) {
            135
        } else if n.lower.contains(word) {
            112
        } else if pinyin && (n.phonetic.starts_with(word) || n.initials.starts_with(word)) {
            106
        } else if pinyin && (n.phonetic.contains(word) || n.initials.contains(word)) {
            85
        } else if n.hint.contains(word) {
            80
        } else if file && path.contains(word) {
            48
        } else if fuzzy && word.len() >= 3 && {
            let mut it = n.lower.chars();
            word.chars().all(|c| it.any(|v| v == c))
        } {
            22
        } else {
            return None;
        };
    }
    Some(points)
}
pub fn find(w: &WebviewWindow, mut q: Query) -> AppResult<Value> {
    if q.text.len() > 1024 || q.rows.as_ref().is_some_and(|r| r.len() > 20000) {
        return Err(invalid());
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
    let iter: Box<dyn Iterator<Item = (&String, &Node)>> = match (own.as_ref(), db.as_ref()) {
        (Some(v), _) => Box::new(v.iter().map(|(k, n)| (k, n))),
        (_, Some(m)) => Box::new(m.iter()),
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
        if let Some(mut s) = score(n, k, &q, &words, &alias, pin, fuzzy) {
            if pinned {
                s += 1000
            }
            if fav {
                s += 65 + mark["order"].as_i64().unwrap_or(0).clamp(-30, 30)
            }
            if last > 0 {
                s += 30i64.saturating_sub((now.saturating_sub(last) / 86400).min(30) as i64)
                    + mark["count"].as_i64().unwrap_or(0).min(30)
            }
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
