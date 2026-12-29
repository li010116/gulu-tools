use super::*;
use index::{stable_id, IndexData};
use std::cmp::Ordering as CmpOrdering;
use std::collections::{BinaryHeap, HashMap, HashSet};
use std::ops::Bound;
use std::sync::Arc;

const CHUNK_SIZE: usize = 2048;

#[derive(Deserialize, Default, Clone)]
#[serde(default)]
pub struct Query {
    pub text: String,
    pub rows: Option<Vec<Entry>>,
    pub scope: String,
    #[serde(rename = "pidOnly")]
    pub pid_only: bool,
    #[serde(rename = "appsOnly")]
    pub apps_only: bool,
    #[serde(rename = "namesOnly")]
    pub names_only: bool,
    pub ext: String,
    pub exts: Vec<String>,
    pub directory: String,
    #[serde(rename = "excludeDirs")]
    pub exclude_dirs: Vec<String>,
    pub shallow: bool,
    #[serde(rename = "nameOnly")]
    pub name_only: bool,
    pub category: String,
    pub min: u64,
    pub max: u64,
    #[serde(rename = "maxExclusive")]
    pub max_exclusive: u64,
    pub after: u64,
    pub before: u64,
    pub exact: bool,
    pub limit: usize,
    pub marks: HashMap<String, Value>,
    pub id: u64,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct MatchScore {
    pub tier: u8,
    pub relevance: i64,
    pub reason: &'static str,
}

#[derive(Clone)]
pub struct RankedHit {
    pub id: String,
    pub tier: u8,
    pub score: i64,
    pub relevance: i64,
    pub pref_boost: i64,
    pub reason: &'static str,
    pub external: bool,
    pub name_chars: usize,
    pub lower_name: String,
    pub entry: Entry,
}

fn cmp_best_first(a: &RankedHit, b: &RankedHit) -> CmpOrdering {
    a.tier
        .cmp(&b.tier)
        .then_with(|| b.score.cmp(&a.score))
        .then_with(|| b.relevance.cmp(&a.relevance))
        .then_with(|| a.external.cmp(&b.external))
        .then_with(|| a.name_chars.cmp(&b.name_chars))
        .then_with(|| a.lower_name.cmp(&b.lower_name))
        .then_with(|| a.entry.name.cmp(&b.entry.name))
        .then_with(|| a.id.cmp(&b.id))
}

impl PartialEq for RankedHit {
    fn eq(&self, other: &Self) -> bool {
        cmp_best_first(self, other).is_eq()
    }
}

impl Eq for RankedHit {}

impl PartialOrd for RankedHit {
    fn partial_cmp(&self, other: &Self) -> Option<CmpOrdering> {
        Some(self.cmp(other))
    }
}

impl Ord for RankedHit {
    fn cmp(&self, other: &Self) -> CmpOrdering {
        cmp_best_first(self, other)
    }
}

fn is_external_entry(entry: &Entry) -> bool {
    matches!(entry.kind.as_str(), "file" | "folder")
        && matches!(entry.detail.as_str(), "Windows Search" | "Everything")
}

fn entry_source(entry: &Entry) -> &'static str {
    match entry.detail.as_str() {
        "Windows Search" => "Windows Search",
        "Everything" => "Everything",
        "area" => "area",
        _ => match entry.kind.as_str() {
            "app" | "file" | "folder" => "local",
            "command" => "command",
            "setting" => "setting",
            "process" => "process",
            "port" => "port",
            "api" => "api",
            "frp" => "frp",
            "clip" => "clip",
            "calc" => "calc",
            "web" => "web",
            "custom" => "custom",
            _ => "local",
        },
    }
}

fn valid_category(category: &str) -> bool {
    matches!(
        category,
        "doc" | "image" | "video" | "audio" | "archive" | "exe" | "code" | "config" | "other"
    )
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

fn excluded_by_query(path: &str, exclude_dirs: &[String]) -> bool {
    if exclude_dirs.is_empty() {
        return false;
    }
    let p = Path::new(path);
    exclude_dirs.iter().any(|dir| p.starts_with(Path::new(dir)))
}

fn extract_pid(e: &Entry) -> Option<&str> {
    e.detail
        .strip_prefix("PID ")
        .and_then(|rest| rest.split_whitespace().next())
}

fn is_subsequence(needle: &str, haystack: &str) -> bool {
    let mut it = haystack.chars();
    needle.chars().all(|c| it.any(|v| v == c))
}

fn evaluate(
    n: &Node,
    path: &str,
    q: &Query,
    words: &[&str],
    alias: &str,
    pinyin: bool,
    fuzzy: bool,
) -> Option<MatchScore> {
    let e = &n.entry;
    let file = matches!(e.kind.as_str(), "file" | "app" | "folder");
    if q.apps_only && e.kind != "app" {
        return None;
    }
    if !q.scope.is_empty()
        && q.scope != e.kind
        && !(q.scope == "file" && e.kind == "app" && index::local(&e.target))
    {
        return None;
    }
    let digits = !q.text.is_empty() && q.text.bytes().all(|c| c.is_ascii_digit());
    if (q.pid_only || q.scope == "port") && digits {
        let expected = if q.pid_only {
            extract_pid(e)
        } else {
            Some(e.name.as_str())
        };
        if expected != Some(&q.text) {
            return None;
        }
    }
    let has_exts = !q.exts.is_empty() || !q.ext.is_empty();
    let ext_ok = if !has_exts {
        true
    } else if !file {
        false
    } else if !q.exts.is_empty() {
        q.exts.iter().any(|ext| path.ends_with(ext))
    } else {
        path.ends_with(&q.ext)
    };
    if (has_exts && e.kind == "folder")
        || !ext_ok
        || (!q.directory.is_empty() && (!file || !inside(path, &q.directory, q.shallow)))
        || (!q.exclude_dirs.is_empty() && (!file || excluded_by_query(path, &q.exclude_dirs)))
        || (!q.category.is_empty() && (!file || !matches_type(path, &q.category)))
        || e.size < q.min
        || (q.max != 0 && e.size > q.max)
        || (q.max_exclusive != 0 && e.size >= q.max_exclusive)
        || e.modified < q.after
        || (q.before != 0 && e.modified >= q.before)
    {
        return None;
    }
    if q.exact && n.lower != q.text && alias != q.text {
        return None;
    }
    if words.is_empty() {
        return Some(MatchScore {
            tier: 0,
            relevance: 0,
            reason: "home",
        });
    }
    let term = q.text.as_str();
    if !term.is_empty() {
        if !alias.is_empty() && alias == term {
            return Some(MatchScore {
                tier: 1,
                relevance: 940,
                reason: "exactAlias",
            });
        }
        if q.pid_only && digits {
            return Some(MatchScore {
                tier: 2,
                relevance: 845,
                reason: "exactPid",
            });
        }
        if e.kind == "port" && digits && n.lower == term {
            return Some(MatchScore {
                tier: 2,
                relevance: 845,
                reason: "exactPort",
            });
        }
        if n.lower == term {
            return Some(MatchScore {
                tier: 2,
                relevance: 840,
                reason: "exactName",
            });
        }
        if e.kind == "app"
            && term.ends_with(".exe")
            && path.rsplit(['\\', '/']).next() == Some(term)
        {
            return Some(MatchScore {
                tier: 2,
                relevance: 840,
                reason: "exactExe",
            });
        }
        if (pinyin || n.lower.is_ascii()) && !n.phonetic.is_empty() && n.phonetic == term {
            return Some(MatchScore {
                tier: 3,
                relevance: 770,
                reason: "fullPinyin",
            });
        }
        if e.kind == "file"
            && n.lower
                .rsplit_once('.')
                .is_some_and(|(stem, _)| stem == term)
        {
            return Some(MatchScore {
                tier: 3,
                relevance: 750,
                reason: "fileStem",
            });
        }
        if synonyms(e, &n.lower).contains(&term) {
            return Some(MatchScore {
                tier: 3,
                relevance: 740,
                reason: "synonym",
            });
        }
        if pinyin && !n.initials.is_empty() && n.initials == term {
            return Some(MatchScore {
                tier: 3,
                relevance: 735,
                reason: "fullInitials",
            });
        }
    }

    // Compare whole queries on the same scale regardless of the number of words.
    // Mixed-field multi-word queries inherit the weakest word tier.
    let mut points = 0i64;
    let mut worst_tier = 0u8;
    let mut weakest_reason = "";
    let mut name_positions = Vec::new();

    for &word in words {
        let (word_tier, word_points, word_reason, name_pos) = if !alias.is_empty() && alias == word
        {
            (4u8, 590i64, "aliasWord", None)
        } else if n.lower.starts_with(word) {
            (4, 540, "namePrefix", Some(0))
        } else if !alias.is_empty() && alias.starts_with(word) {
            (4, 530, "aliasPrefix", None)
        } else if let Some(pos) = n.lower.find(word) {
            if token(&n.lower, word) {
                (4, 510, "nameWord", Some(pos))
            } else {
                (5, 425, "nameContains", Some(pos))
            }
        } else if !alias.is_empty() && alias.contains(word) {
            (5, 415, "aliasContains", None)
        } else if (pinyin || n.lower.is_ascii()) && n.phonetic.starts_with(word) {
            (4, 500, "pinyinPrefix", None)
        } else if pinyin && n.initials.starts_with(word) {
            (4, 475, "initialsPrefix", None)
        } else if (pinyin || n.lower.is_ascii()) && n.phonetic.contains(word) {
            (5, 390, "pinyinContains", None)
        } else if pinyin && n.initials.contains(word) {
            (5, 360, "initialsContains", None)
        } else if !q.name_only && n.hint.contains(word) {
            if token(&n.hint, word) {
                (6, 315, "detailMatch", None)
            } else {
                (6, 230, "detailMatch", None)
            }
        } else if !q.name_only && file && path.contains(word) {
            (6, 150, "pathMatch", None)
        } else if fuzzy
            && word.chars().take(3).count() == 3
            && !word.bytes().all(|b| b.is_ascii_digit())
            && is_subsequence(word, &n.lower)
        {
            (6, 70, "fuzzy", None)
        } else {
            return None;
        };
        points += word_points;
        if words.len() > 1 {
            name_positions.push(name_pos);
        }
        if word_tier > worst_tier || (word_tier == worst_tier && weakest_reason.is_empty()) {
            worst_tier = word_tier;
            weakest_reason = word_reason;
        }
    }

    let mut relevance = points / words.len() as i64;
    let mut reason = weakest_reason;
    if words.len() > 1 {
        let phrase = if n.lower.contains(term) { 55 } else { 0 };
        let mut order_bonus = 0;
        let mut pos_bonus = 0;
        if name_positions.iter().all(Option::is_some) {
            let pos: Vec<usize> = name_positions.into_iter().flatten().collect();
            if pos.windows(2).all(|w| w[0] <= w[1]) {
                order_bonus = 15;
            }
            if let Some(&first) = pos.first() {
                pos_bonus = 10i64.saturating_sub(first.min(10) as i64);
            }
        }
        relevance += phrase + order_bonus + pos_bonus;
        if phrase > 0 && worst_tier <= 4 {
            reason = "phrase";
        }
    }

    Some(MatchScore {
        tier: worst_tier,
        relevance,
        reason,
    })
}

#[cfg(test)]
fn score(
    n: &Node,
    path: &str,
    q: &Query,
    words: &[&str],
    alias: &str,
    pinyin: bool,
    fuzzy: bool,
) -> Option<i64> {
    evaluate(n, path, q, words, alias, pinyin, fuzzy).map(|m| m.relevance)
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
    if mark.is_null() {
        return base;
    }
    let last = mark["last"].as_u64().unwrap_or(0) / 1000;
    let age = (now.saturating_sub(last) / 86400).min(30) as i64;
    let count = mark["count"].as_i64().unwrap_or(0).clamp(0, 30);
    let order = mark["order"].as_i64().unwrap_or(0).clamp(-30, 30);
    // Keep the full manual ordering on the home screen. In ranked searches
    // the combined preference boost is capped at 48 and only breaks ties within the same tier.
    let mut boost = 0;
    if mark["pin"] == true {
        boost += if base == 0 { 1000 } else { 24 };
    }
    if favorites && mark["fav"] == true {
        boost += if base == 0 { 65 + order } else { 12 };
    }
    if recent && last > 0 {
        let usage = 30 - age + count;
        boost += if base == 0 {
            usage
        } else {
            (usage / 5).min(12)
        };
    }
    base + boost
}

struct RankOptions<'a> {
    disabled: &'a [&'a str],
    pinyin: bool,
    fuzzy: bool,
    favorites: bool,
    recent: bool,
    incognito: bool,
    now: u64,
    limit: usize,
}

fn normalize_query(q: &mut Query) -> AppResult<()> {
    if q.text.len() > 1024
        || q.rows.as_ref().is_some_and(|r| r.len() > 20000)
        || q.exts.len() > 32
        || q.exclude_dirs.len() > 32
    {
        return Err(invalid());
    }
    if !q.category.is_empty() && !valid_category(&q.category) {
        return Err(invalid());
    }
    if (q.max != 0 && q.min > q.max)
        || (q.max_exclusive != 0 && q.min >= q.max_exclusive)
        || (q.before != 0 && q.after >= q.before)
    {
        return Err(invalid());
    }
    if !q.directory.is_empty() {
        q.directory = area::normalize_dir_for_prefix(&q.directory);
        if !index::local(&q.directory) {
            return Err(invalid());
        }
    }
    if !q.exclude_dirs.is_empty() {
        if q.directory.is_empty() {
            return Err(invalid());
        }
        q.exclude_dirs = area::validate_excludes(&q.directory, &q.exclude_dirs)?;
    }
    if q.exts.is_empty() && !q.ext.is_empty() {
        q.exts.push(q.ext.clone());
    }
    if !q.exts.is_empty() {
        let mut normalized = Vec::with_capacity(q.exts.len());
        for raw in &q.exts {
            let trimmed = raw.trim().to_lowercase();
            let suffix = if trimmed.starts_with('.') {
                trimmed
            } else {
                format!(".{trimmed}")
            };
            if suffix.len() <= 1
                || suffix.len() > 40
                || suffix.contains(['\\', '/', ':', '*', '?', '"', '<', '>', '|', '\0'])
            {
                return Err(invalid());
            }
            if !normalized.contains(&suffix) {
                normalized.push(suffix);
            }
        }
        q.exts = normalized;
        q.ext = q.exts[0].clone();
    }
    q.text = q.text.to_lowercase();
    Ok(())
}

fn is_home_query(q: &Query) -> bool {
    q.text.is_empty()
        && q.scope.is_empty()
        && !q.apps_only
        && q.ext.is_empty()
        && q.exts.is_empty()
        && q.category.is_empty()
        && q.directory.is_empty()
        && q.exclude_dirs.is_empty()
        && q.min == 0
        && q.max == 0
        && q.max_exclusive == 0
        && q.before == 0
        && q.after == 0
}

fn push_candidate(
    heaps: &mut HashMap<String, BinaryHeap<RankedHit>>,
    k: &str,
    n: &Node,
    q: &Query,
    words: &[&str],
    opts: &RankOptions<'_>,
) {
    let e = &n.entry;
    if opts.disabled.contains(&e.kind.as_str()) || e.name.trim().is_empty() {
        return;
    }
    let mark = q.marks.get(&e.target).unwrap_or(&Value::Null);
    if !mark.is_null() && mark["hidden"] == true {
        return;
    }
    if is_home_query(q)
        && !(mark["pin"] == true
            || (mark["fav"] == true && opts.favorites)
            || (mark["last"].as_u64().unwrap_or(0) >= 1000 && opts.recent)
            || matches!(e.kind.as_str(), "command" | "custom"))
    {
        return;
    }
    let alias = if q.name_only || mark.is_null() {
        String::new()
    } else {
        mark["alias"].as_str().unwrap_or("").to_lowercase()
    };
    let Some(matched) = evaluate(n, k, q, words, &alias, opts.pinyin, opts.fuzzy) else {
        return;
    };
    let score_val = ranked_score(
        matched.relevance,
        mark,
        opts.now,
        opts.favorites,
        opts.recent && !opts.incognito,
    );
    let pref_boost = score_val - matched.relevance;
    let external = is_external_entry(e);
    let name_chars = e.name.chars().count();
    let heap = match heaps.get_mut(&e.kind) {
        Some(heap) => heap,
        None => heaps
            .entry(e.kind.clone())
            .or_insert_with(|| BinaryHeap::with_capacity(opts.limit + 1)),
    };

    if heap.len() >= opts.limit
        && heap.peek().is_some_and(|worst| {
            matched
                .tier
                .cmp(&worst.tier)
                .then_with(|| worst.score.cmp(&score_val))
                .then_with(|| worst.relevance.cmp(&matched.relevance))
                .then_with(|| external.cmp(&worst.external))
                .then_with(|| name_chars.cmp(&worst.name_chars))
                .then_with(|| n.lower.cmp(&worst.lower_name))
                .then_with(|| e.name.cmp(&worst.entry.name))
                .is_gt()
        })
    {
        return;
    }

    let id = stable_id(e);
    let mut entry = e.clone();
    if entry.id.is_none() {
        entry.id = Some(id.clone());
    }
    let candidate = RankedHit {
        id,
        tier: matched.tier,
        score: score_val,
        relevance: matched.relevance,
        pref_boost,
        reason: matched.reason,
        external,
        name_chars,
        lower_name: n.lower.clone(),
        entry,
    };

    if heap.len() < opts.limit {
        heap.push(candidate);
    } else if heap
        .peek()
        .is_some_and(|worst| cmp_best_first(&candidate, worst).is_lt())
    {
        heap.pop();
        heap.push(candidate);
    }
}

fn required_mask(q: &Query) -> u64 {
    // Each word can match a different field, including a dynamic alias.
    // Do not demand bytes for words an alias could supply, or count digits
    // across words. Keep the same word limit as evaluate().
    let aliases: Vec<_> = q
        .marks
        .values()
        .filter_map(|mark| mark["alias"].as_str())
        .map(str::to_lowercase)
        .collect();
    q.text
        .split_whitespace()
        .take(24)
        .filter(|word| q.name_only || !aliases.iter().any(|alias| alias.contains(word)))
        .fold(0, |mask, word| mask | index::search_mask(word))
}

enum CursorPlan {
    Static(Vec<(Arc<str>, Arc<Node>)>),
    KeyList {
        keys: Vec<Arc<str>>,
        offset: usize,
    },
    DirRange {
        prefix: String,
        cursor: Option<Arc<str>>,
        dir_done: bool,
        area_cursor: Option<Arc<str>>,
    },
    FullScan {
        cursor: Option<Arc<str>>,
        required: u64,
    },
}

impl CursorPlan {
    fn is_large_scan(&self, data: &IndexData) -> bool {
        data.entries.len() >= 100_000 && matches!(self, Self::FullScan { .. })
    }

    fn create(data: &IndexData, q: &Query, use_fast_path: bool) -> Self {
        if !use_fast_path {
            return Self::FullScan {
                cursor: None,
                required: 0,
            };
        }
        if is_home_query(q) {
            let mut batch = Vec::with_capacity(q.marks.len());
            for key in q.marks.keys() {
                let lower = key.replace('/', "\\").to_lowercase();
                if let Some((k, n)) = data.entries.get_key_value(lower.as_str()) {
                    batch.push((Arc::clone(k), Arc::clone(n)));
                }
            }
            return Self::Static(batch);
        }
        if !q.names_only && !q.directory.is_empty() {
            let prefix = format!("{}\\", q.directory.trim_end_matches('\\'));
            return Self::DirRange {
                prefix,
                cursor: None,
                dir_done: false,
                area_cursor: None,
            };
        }
        if q.apps_only || q.scope == "app" {
            return Self::KeyList {
                keys: data.app_keys.clone(),
                offset: 0,
            };
        }
        if (q.exact || q.names_only) && !q.text.is_empty() {
            let mut seen = HashSet::new();
            let mut keys = Vec::new();
            if let Some(bucket) = data.by_name.get(&q.text) {
                for k in bucket {
                    if seen.insert(Arc::clone(k)) {
                        keys.push(Arc::clone(k));
                    }
                }
            }
            // The first batch seeks names and stems. The ordinary search still
            // covers substrings, pinyin, fuzzy matches and temporary rows.
            if q.names_only && !q.exact {
                let prefix = format!("{}.", q.text);
                for (name, bucket) in data.by_name.range(prefix.clone()..) {
                    let Some(suffix) = name.strip_prefix(&prefix) else {
                        break;
                    };
                    if suffix.contains('.') {
                        continue;
                    }
                    for k in bucket {
                        if seen.insert(Arc::clone(k)) {
                            keys.push(Arc::clone(k));
                        }
                    }
                }
            }
            for (target, mark) in &q.marks {
                if !mark["alias"]
                    .as_str()
                    .is_some_and(|a| a.to_lowercase() == q.text)
                {
                    continue;
                }
                let lower = target.replace('/', "\\").to_lowercase();
                let Some((k, _)) = data.entries.get_key_value(lower.as_str()) else {
                    continue;
                };
                if seen.insert(Arc::clone(k)) {
                    keys.push(Arc::clone(k));
                }
            }
            return Self::KeyList { keys, offset: 0 };
        }
        if !q.exts.is_empty() {
            let mut keys = Vec::new();
            let mut ext_buckets = HashSet::new();
            for ext in &q.exts {
                let last = format!(".{}", ext.rsplit('.').next().unwrap_or(""));
                if !ext_buckets.insert(last.clone()) {
                    continue;
                }
                let Some(bucket) = data.by_ext.get(&last) else {
                    continue;
                };
                keys.extend(bucket.iter().cloned());
            }
            return Self::KeyList { keys, offset: 0 };
        }
        Self::FullScan {
            cursor: None,
            required: required_mask(q),
        }
    }

    fn next_chunk(
        &mut self,
        data: &IndexData,
        area: Option<&super::area::Data>,
        directory: &str,
    ) -> Option<Vec<(Arc<str>, Arc<Node>)>> {
        match self {
            Self::Static(items) => {
                if items.is_empty() {
                    None
                } else {
                    Some(std::mem::take(items))
                }
            }
            Self::KeyList { keys, offset } => {
                if *offset >= keys.len() {
                    return None;
                }
                let end = (*offset + CHUNK_SIZE).min(keys.len());
                let mut chunk = Vec::with_capacity(end - *offset);
                for key in &keys[*offset..end] {
                    if let Some((k, n)) = data.entries.get_key_value(key.as_ref()) {
                        chunk.push((Arc::clone(k), Arc::clone(n)));
                    }
                }
                *offset = end;
                Some(chunk)
            }
            Self::DirRange {
                prefix,
                cursor,
                dir_done,
                area_cursor,
            } => {
                if !*dir_done {
                    let mut chunk = Vec::with_capacity(CHUNK_SIZE);
                    let iter = match cursor.as_ref() {
                        None => data
                            .entries
                            .range::<str, _>((Bound::Included(prefix.as_str()), Bound::Unbounded)),
                        Some(last) => data
                            .entries
                            .range::<str, _>((Bound::Excluded(last.as_ref()), Bound::Unbounded)),
                    };
                    for (k, n) in iter.take(CHUNK_SIZE) {
                        if !k.starts_with(prefix.as_str()) {
                            *dir_done = true;
                            break;
                        }
                        chunk.push((Arc::clone(k), Arc::clone(n)));
                    }
                    if chunk.len() < CHUNK_SIZE {
                        *dir_done = true;
                    }
                    if let Some((last_k, _)) = chunk.last() {
                        *cursor = Some(Arc::clone(last_k));
                    }
                    if !chunk.is_empty() {
                        return Some(chunk);
                    }
                }
                let area = area.filter(|a| a.directory == directory)?;
                let start = area_cursor
                    .as_deref()
                    .map_or(Bound::Unbounded, Bound::Excluded);
                let mut chunk = Vec::with_capacity(CHUNK_SIZE);
                let mut last = None;
                for (k, n) in area
                    .rows
                    .range::<str, _>((start, Bound::Unbounded))
                    .take(CHUNK_SIZE)
                {
                    last = Some(k);
                    if !data.entries.contains_key(k.as_ref()) {
                        chunk.push((Arc::clone(k), Arc::clone(n)));
                    }
                }
                *area_cursor = Some(Arc::clone(last?));
                Some(chunk)
            }
            Self::FullScan { cursor, required } => {
                let start = cursor.as_deref().map_or(Bound::Unbounded, Bound::Excluded);
                let mut chunk = Vec::new();
                let mut last = None;
                for (k, n) in data
                    .entries
                    .range::<str, _>((start, Bound::Unbounded))
                    .take(CHUNK_SIZE)
                {
                    last = Some(k);
                    if n.search_mask & *required == *required {
                        chunk.push((Arc::clone(k), Arc::clone(n)));
                    }
                }
                // Advance even if all entries failed the mask. The caller checks
                // cancellation and index revision between bounded chunks.
                *cursor = Some(Arc::clone(last?));
                Some(chunk)
            }
        }
    }
}

type Chunk = Vec<(Arc<str>, Arc<Node>)>;
type TopHits = HashMap<String, BinaryHeap<RankedHit>>;

// One cursor owns the traversal. Each worker ranks outside the index lock and
// retains only its own top K. A hit outside both local top K sets cannot win.
fn rank_chunks(
    q: &Query,
    words: &[&str],
    opts: &RankOptions<'_>,
    large_scan: bool,
    mut read: impl FnMut() -> AppResult<Option<Chunk>> + Send,
    check: impl Fn() -> AppResult<()> + Sync,
) -> AppResult<TopHits> {
    check()?;
    let Some(first) = read()? else {
        return Ok(TopHits::new());
    };
    let dense = large_scan && first.len() >= CHUNK_SIZE / 4;
    let cursor = Mutex::new(read);
    let rank = |mut chunk: Option<Chunk>| -> AppResult<TopHits> {
        let mut heaps = TopHits::new();
        loop {
            if let Some(batch) = chunk {
                for (i, (k, n)) in batch.into_iter().enumerate() {
                    if i % 512 == 0 {
                        check()?;
                    }
                    push_candidate(&mut heaps, &k, &n, q, words, opts);
                }
            }
            check()?;
            chunk = {
                let mut next = cursor.lock().map_err(|_| AppError::internal())?;
                next()?
            };
            if chunk.is_none() {
                break;
            }
        }
        Ok(heaps)
    };
    if !dense || std::thread::available_parallelism().map_or(true, |n| n.get() < 4) {
        return rank(Some(first));
    }
    std::thread::scope(|scope| {
        let Ok(worker) = std::thread::Builder::new().spawn_scoped(scope, || rank(None)) else {
            return rank(Some(first));
        };
        let mut heaps = rank(Some(first))?;
        for (kind, hits) in worker.join().map_err(|_| AppError::internal())?? {
            let heap = heaps.entry(kind).or_default();
            heap.extend(hits);
            while heap.len() > opts.limit {
                heap.pop();
            }
        }
        check()?;
        Ok(heaps)
    })
}

pub fn find(w: &WebviewWindow, mut q: Query) -> AppResult<Value> {
    normalize_query(&mut q)?;
    let cfg = prefs(w.app_handle());
    let disabled = strings(&cfg, "disabled").collect::<Vec<_>>();
    let idx = w.state::<Index>();
    let slot = usize::from(w.label() != "main");
    let order = &idx.latest[slot];
    if q.rows.is_none() && !q.apps_only {
        order.fetch_max(q.id, Ordering::Relaxed);
    }
    let words = q.text.split_whitespace().take(24).collect::<Vec<_>>();
    let limit = q.limit.clamp(5, 300);
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs();
    let opts = RankOptions {
        disabled: &disabled,
        pinyin: cfg["pinyin"] != false,
        fuzzy: cfg["fuzzy"] != false,
        favorites: cfg["favorites"] != false,
        recent: cfg["recent"] != false,
        incognito: cfg["incognito"] == true,
        now,
        limit,
    };

    let mut heaps: HashMap<String, BinaryHeap<RankedHit>> = HashMap::new();

    if let Some(rows) = q.rows.take() {
        for e in rows {
            let k = e.target.replace('/', "\\").to_lowercase();
            let node = Node::new(e);
            push_candidate(&mut heaps, &k, &node, &q, &words, &opts);
        }
    } else {
        let (snap_rev, mut plan, large_scan) = {
            let data = idx.data.read().map_err(|_| AppError::internal())?;
            let plan = CursorPlan::create(&data, &q, true);
            let large = plan.is_large_scan(&data);
            (data.revision, plan, large)
        };
        let check = || {
            if (!q.apps_only && order.load(Ordering::Relaxed) > q.id)
                || idx.revision.load(Ordering::Relaxed) != snap_rev
            {
                return Err(AppError::new(ErrorCode::Cancelled));
            }
            Ok(())
        };
        heaps = rank_chunks(
            &q,
            &words,
            &opts,
            large_scan,
            || {
                let data = idx.data.read().map_err(|_| AppError::internal())?;
                if data.revision != snap_rev {
                    return Err(AppError::new(ErrorCode::Cancelled));
                }
                let area_guard = if !q.directory.is_empty() {
                    Some(
                        idx.areas[slot]
                            .data
                            .read()
                            .map_err(|_| AppError::internal())?,
                    )
                } else {
                    None
                };
                Ok(plan.next_chunk(&data, area_guard.as_deref(), &q.directory))
            },
            check,
        )?;
    }

    let mut result = Vec::new();
    for heap in heaps.into_values() {
        for hit in heap.into_sorted_vec() {
            let source = entry_source(&hit.entry);
            result.push(json!({
                "id": hit.id,
                "score": hit.score,
                "tier": hit.tier,
                "relevance": hit.relevance,
                "prefBoost": hit.pref_boost,
                "reason": hit.reason,
                "source": source,
                "entry": hit.entry,
            }));
        }
    }
    Ok(json!(result))
}

#[cfg(test)]
fn search_in_memory(
    data: &IndexData,
    mut q: Query,
    use_fast_path: bool,
) -> AppResult<Vec<RankedHit>> {
    normalize_query(&mut q)?;
    let words = q.text.split_whitespace().take(24).collect::<Vec<_>>();
    let limit = q.limit.clamp(5, 300);
    let opts = RankOptions {
        disabled: &[],
        pinyin: true,
        fuzzy: true,
        favorites: true,
        recent: true,
        incognito: false,
        now: 1_750_000_000,
        limit,
    };
    let mut plan = CursorPlan::create(data, &q, use_fast_path);
    let large = use_fast_path && plan.is_large_scan(data);
    let heaps = rank_chunks(
        &q,
        &words,
        &opts,
        large,
        || Ok(plan.next_chunk(data, None, &q.directory)),
        || Ok(()),
    )?;
    let mut out = Vec::new();
    for heap in heaps.into_values() {
        out.extend(heap.into_sorted_vec());
    }
    out.sort_by(cmp_best_first);
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::BTreeMap;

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

    fn eval_entry(
        kind: &str,
        name: &str,
        target: &str,
        term: &str,
        alias: &str,
    ) -> Option<MatchScore> {
        let n = Node::new(row(kind, name.into(), "".into(), target.into()));
        let q = Query {
            text: term.into(),
            ..Default::default()
        };
        evaluate(
            &n,
            &target.replace('/', "\\").to_lowercase(),
            &q,
            &term.split_whitespace().collect::<Vec<_>>(),
            alias,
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
    fn tiered_ranking_reasons_and_mixed_field_weakest_tier() -> Result<(), &'static str> {
        let alias_hit = eval_entry("app", "微信", r"C:\Apps\WeChat.exe", "chat", "chat")
            .ok_or("missing expected ranked result")?;
        assert_eq!(alias_hit.tier, 1);
        assert_eq!(alias_hit.reason, "exactAlias");

        let exact_name = eval_entry("app", "微信", r"C:\Apps\WeChat.exe", "微信", "")
            .ok_or("missing expected ranked result")?;
        assert_eq!(exact_name.tier, 2);
        assert_eq!(exact_name.reason, "exactName");

        let initials = eval_entry("app", "微信", r"C:\Apps\WeChat.exe", "wx", "")
            .ok_or("missing expected ranked result")?;
        assert_eq!(initials.tier, 3);
        assert_eq!(initials.reason, "fullInitials");

        let path_only = eval_entry("file", "readme.txt", r"C:\wx\readme.txt", "wx", "")
            .ok_or("missing expected ranked result")?;
        assert_eq!(path_only.tier, 6);
        assert_eq!(path_only.reason, "pathMatch");
        assert!(initials.tier < path_only.tier);

        // Multi-word mixed field (name + path) inherits weakest tier (6)
        let mixed = eval_entry(
            "file",
            "notes.pdf",
            r"C:\draft\notes.pdf",
            "draft notes",
            "",
        )
        .ok_or("missing expected ranked result")?;
        assert_eq!(mixed.tier, 6);

        // Full file stems outrank a phrase embedded in a longer name.
        let stem = eval_entry(
            "file",
            "draft report.pdf",
            r"C:\a\draft report.pdf",
            "draft report",
            "",
        )
        .ok_or("missing expected ranked result")?;
        assert_eq!((stem.tier, stem.reason), (3, "fileStem"));
        let phrase = eval_entry(
            "file",
            "draft report final.pdf",
            r"C:\a\draft report final.pdf",
            "draft report",
            "",
        )
        .ok_or("missing expected ranked result")?;
        let reversed = eval_entry(
            "file",
            "report draft.pdf",
            r"C:\a\report draft.pdf",
            "draft report",
            "",
        )
        .ok_or("missing expected ranked result")?;
        assert_eq!(phrase.tier, 4);
        assert_eq!(phrase.reason, "phrase");
        assert!(phrase.relevance > reversed.relevance);
        Ok(())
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
    fn structured_filters_multi_ext_exclude_dirs_name_only_and_strict_bounds() -> AppResult<()> {
        let mut entries = BTreeMap::new();
        for (target, name, size, modified) in [
            (r"D:\项目\合同.pdf", "合同.pdf", 2_000_000, 1_767_225_600),
            (r"D:\项目\合同.docx", "合同.docx", 500_000, 1_767_225_600),
            (
                r"D:\项目\归档\合同.pdf",
                "合同.pdf",
                2_000_000,
                1_767_225_600,
            ),
            (
                r"D:\项目\归档副本\合同.pdf",
                "合同.pdf",
                2_000_000,
                1_767_225_600,
            ),
            (
                r"D:\项目\report\notes.pdf",
                "notes.pdf",
                2_000_000,
                1_767_225_600,
            ),
            (
                r"D:\项目\report.pdf",
                "report.pdf",
                1_048_576,
                1_767_225_600,
            ),
        ] {
            let mut e = row("file", name.into(), String::new(), target.into());
            e.size = size;
            e.modified = modified;
            entries.insert(Arc::from(target.to_lowercase()), Arc::new(Node::new(e)));
        }
        let data = IndexData::from_entries(entries, 1);

        let quick = |directory: &str, term: &str| {
            search_in_memory(
                &data,
                Query {
                    directory: directory.into(),
                    text: term.into(),
                    names_only: true,
                    scope: "file".into(),
                    ..Default::default()
                },
                true,
            )
        };
        assert_eq!(quick(r"D:\项目", "report")?.len(), 1);
        assert_eq!(quick(r"D:\项目", "report.pdf")?.len(), 1);
        assert!(quick(r"D:\别处", "report")?.is_empty());

        // Multi-ext + excludeDirs (keeps 归档副本, drops 归档)
        let q = Query {
            text: "合同".into(),
            scope: "file".into(),
            directory: r"D:\项目".into(),
            exclude_dirs: vec![r"D:\项目\归档".into()],
            exts: vec![".pdf".into(), ".docx".into()],
            limit: 50,
            ..Default::default()
        };
        let hits = search_in_memory(&data, q, true)?;
        let paths: Vec<&str> = hits.iter().map(|h| h.entry.target.as_str()).collect();
        assert_eq!(paths.len(), 3);
        assert!(!paths.contains(&r"D:\项目\归档\合同.pdf"));
        assert!(paths.contains(&r"D:\项目\归档副本\合同.pdf"));
        assert!(paths.contains(&r"D:\项目\合同.docx"));

        // nameOnly skips parent directory path matches
        let q_name = Query {
            text: "report".into(),
            scope: "file".into(),
            directory: r"D:\项目".into(),
            name_only: true,
            limit: 50,
            ..Default::default()
        };
        let hits_name = search_in_memory(&data, q_name, true)?;
        assert_eq!(hits_name.len(), 1);
        assert_eq!(hits_name[0].entry.name, "report.pdf");

        // Strict size bounds: size > 1MiB excludes exact 1MiB (1_048_576)
        let q_size = Query {
            scope: "file".into(),
            directory: r"D:\项目".into(),
            min: 1_048_577,
            max_exclusive: 2_000_000,
            limit: 50,
            ..Default::default()
        };
        assert!(search_in_memory(&data, q_size, true)?.is_empty());

        // Invalid exclude_dirs (outside root or equal to root) rejected by Rust
        let bad_exclude = Query {
            directory: r"D:\项目".into(),
            exclude_dirs: vec![r"D:\项目".into()],
            ..Default::default()
        };
        assert!(search_in_memory(&data, bad_exclude, true).is_err());

        let bad_range = Query {
            min: 500,
            max: 100,
            ..Default::default()
        };
        assert!(search_in_memory(&data, bad_range, true).is_err());
        Ok(())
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
                let res = evaluate(&n, "", &q, &[term], "", true, true);
                assert_eq!(res.is_some(), term == "8080");
                if term == "8080" {
                    assert_eq!(res.map(|hit| hit.tier), Some(2));
                }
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

    #[test]
    fn prefilter_preserves_matches_across_fields_and_empty_chunks() -> AppResult<()> {
        let mut entries = BTreeMap::new();
        for i in 0..CHUNK_SIZE + 1 {
            let e = row(
                "file",
                "a.txt".into(),
                String::new(),
                format!(r"C:\a\{i}\a.txt"),
            );
            entries.insert(Arc::from(e.target.to_lowercase()), Arc::new(Node::new(e)));
        }
        let target = r"D:\Projects\账单00042.pdf";
        let mut marks = HashMap::new();
        marks.insert(target.to_string(), json!({"alias": "Invoice", "fav": true}));
        for e in [
            row("file", "账单00042.pdf".into(), "报销".into(), target.into()),
            row("folder", "模板".into(), String::new(), r"D:\模板".into()),
            row("app", "计算器".into(), String::new(), r"D:\calc.exe".into()),
        ] {
            entries.insert(Arc::from(e.target.to_lowercase()), Arc::new(Node::new(e)));
        }
        let data = IndexData::from_entries(entries, 1);
        for term in [
            "账单",
            "zhangdan",
            "zd000",
            "账0p",
            "报销",
            "projects",
            "00042",
            "invoice",
            "invoi 账单",
            "42 42",
            "模板",
            "calculator",
        ] {
            let q = Query {
                text: term.into(),
                marks: marks.clone(),
                limit: 30,
                ..Default::default()
            };
            let full = search_in_memory(&data, q.clone(), false)?;
            let fast = search_in_memory(&data, q, true)?;
            assert!(!full.is_empty(), "no reference match for {term}");
            assert!(fast == full, "changed ranking for {term}");
        }
        Ok(())
    }

    #[test]
    fn fast_path_index_matches_full_scan_exactly_on_large_snapshot() -> AppResult<()> {
        let mut entries = BTreeMap::new();
        for i in 0..10_000usize {
            let ext = match i % 5 {
                0 => "pdf",
                1 => "docx",
                2 => "rs",
                3 => "json",
                _ => "tar.gz",
            };
            let dir = format!(r"D:\Bench\Group{:02}", i % 20);
            let name = format!("doc_{i:05}.{ext}");
            let target = format!(r"{dir}\{name}");
            let mut e = row("file", name, String::new(), target.clone());
            e.size = (i as u64 + 1) * 1024;
            e.modified = 1_750_000_000 + i as u64;
            entries.insert(Arc::from(target.to_lowercase()), Arc::new(Node::new(e)));
        }
        for i in 0..50usize {
            let name = if i == 0 {
                "微信".to_string()
            } else {
                format!("ToolApp{i}")
            };
            let target = format!(r"C:\Apps\v{i}\{name}.exe");
            let e = row("app", name, String::new(), target.clone());
            entries.insert(Arc::from(target.to_lowercase()), Arc::new(Node::new(e)));
        }
        let data = IndexData::from_entries(entries, 1);

        let mut marks = HashMap::new();
        marks.insert(r"C:\Apps\v0\微信.exe".to_string(), json!({"alias": "chat"}));

        let queries = vec![
            Query {
                text: "doc_".into(),
                limit: 30,
                ..Default::default()
            },
            Query {
                text: "0099".into(),
                limit: 30,
                ..Default::default()
            },
            Query {
                text: "not-present".into(),
                limit: 30,
                ..Default::default()
            },
            Query {
                text: "wx".into(),
                scope: "app".into(),
                limit: 30,
                ..Default::default()
            },
            Query {
                text: "doc_00420.pdf".into(),
                exact: true,
                limit: 30,
                ..Default::default()
            },
            Query {
                text: "chat".into(),
                exact: true,
                marks: marks.clone(),
                limit: 30,
                ..Default::default()
            },
            Query {
                text: "doc_004".into(),
                exts: vec![".pdf".into(), ".tar.gz".into()],
                limit: 30,
                ..Default::default()
            },
            Query {
                text: "doc_00".into(),
                directory: r"D:\Bench\Group05".into(),
                limit: 30,
                ..Default::default()
            },
        ];

        for q in queries {
            let fast = search_in_memory(&data, q.clone(), true)?;
            let full = search_in_memory(&data, q.clone(), false)?;
            let fast_ids: Vec<&str> = fast.iter().map(|h| h.id.as_str()).collect();
            let full_ids: Vec<&str> = full.iter().map(|h| h.id.as_str()).collect();
            assert_eq!(fast_ids, full_ids, "mismatch for query {:?}", q.text);
        }
        Ok(())
    }

    #[test]
    #[ignore = "reproducible large-scale latency benchmark (10k / 100k / 350k)"]
    fn reproducible_scale_benchmark() -> AppResult<()> {
        for scale in [10_000usize, 100_000, 350_000] {
            let mut entries = BTreeMap::new();
            for i in 0..scale {
                let ext = match i % 4 {
                    0 => "pdf",
                    1 => "docx",
                    2 => "ts",
                    _ => "json",
                };
                let target = format!(r"D:\Scale\Dir{:03}\item_{i:06}.{ext}", i % 200);
                let name = format!("item_{i:06}.{ext}");
                entries.insert(
                    Arc::from(target.to_lowercase()),
                    Arc::new(Node::new(row("file", name, String::new(), target))),
                );
            }
            for i in 0..100usize {
                let target = format!(r"C:\Program Files\App{i}\app{i}.exe");
                entries.insert(
                    Arc::from(target.to_lowercase()),
                    Arc::new(Node::new(row(
                        "app",
                        format!("App{i}"),
                        String::new(),
                        target,
                    ))),
                );
            }
            let data = IndexData::from_entries(entries, 1);

            let run_bench = |q: Query| -> AppResult<(u128, u128)> {
                if !q.names_only {
                    let reference = search_in_memory(&data, q.clone(), false)?;
                    let optimized = search_in_memory(&data, q.clone(), true)?;
                    assert!(optimized == reference, "ranking changed for {}", q.text);
                }
                for _ in 0..5 {
                    assert!(!search_in_memory(&data, q.clone(), true)?.is_empty());
                }
                let mut samples = Vec::with_capacity(50);
                for _ in 0..50 {
                    let start = std::time::Instant::now();
                    assert!(!search_in_memory(&data, q.clone(), true)?.is_empty());
                    samples.push(start.elapsed().as_micros());
                }
                samples.sort_unstable();
                Ok((samples[24], samples[47]))
            };

            let (app_p50, app_p95) = run_bench(Query {
                text: "app42".into(),
                scope: "app".into(),
                limit: 30,
                ..Default::default()
            })?;
            let (names_p50, names_p95) = run_bench(Query {
                text: "item_004200".into(),
                scope: "file".into(),
                names_only: true,
                limit: 30,
                ..Default::default()
            })?;
            let (file_p50, file_p95) = run_bench(Query {
                text: "item_004200".into(),
                scope: "file".into(),
                limit: 30,
                ..Default::default()
            })?;
            println!(
                "scale={scale} app_us(p50={app_p50},p95={app_p95}) first_names_us(p50={names_p50},p95={names_p95}) file_us(p50={file_p50},p95={file_p95})"
            );
            if scale == 350_000 && std::env::var_os("LAUNCHER_BENCH_EXTENDED").is_some() {
                for text in ["0042", "itm420", "item"] {
                    let (p50, p95) = run_bench(Query {
                        text: text.into(),
                        scope: "file".into(),
                        limit: 30,
                        ..Default::default()
                    })?;
                    println!("scale={scale} query={text} file_us(p50={p50},p95={p95})");
                }
            }
        }
        Ok(())
    }
}
