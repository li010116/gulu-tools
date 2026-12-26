//! Optional local Everything HTTP adapter. Never consult system proxies, follow
//! redirects, or send a general-purpose query to a network service.
use super::*;

fn unavailable() -> AppError {
    AppError::new(ErrorCode::NetworkError)
}
pub async fn query(w: &WebviewWindow, q: &str) -> AppResult<Vec<Entry>> {
    let cfg = prefs(w.app_handle());
    let port = cfg["everything"]
        .as_u64()
        .filter(|n| *n > 0 && *n <= 65535)
        .ok_or_else(denied)?;
    let client = reqwest::Client::builder()
        .redirect(reqwest::redirect::Policy::none())
        .no_proxy()
        .timeout(std::time::Duration::from_millis(950))
        .build()
        .map_err(|_| unavailable())?;
    let mut response = client
        .get(format!("http://127.0.0.1:{port}/"))
        .query(&[
            ("search", q),
            ("json", "1"),
            ("count", if q.is_empty() { "0" } else { "100" }),
            ("path_column", "1"),
        ])
        .send()
        .await
        .map_err(|_| unavailable())?;
    if !response.status().is_success() {
        return Err(unavailable());
    }
    let mut buf = vec![];
    while let Some(chunk) = response.chunk().await.map_err(|_| unavailable())? {
        if buf.len() + chunk.len() > 524288 {
            return Err(unavailable());
        }
        buf.extend(chunk)
    }
    let data: Value = serde_json::from_slice(&buf).map_err(|_| unavailable())?;
    let hits = data["results"].as_array().ok_or_else(unavailable)?;
    if q.is_empty() {
        return Ok(vec![]);
    }
    let exclude = strings(&cfg, "exclude")
        .map(str::to_lowercase)
        .collect::<Vec<_>>();
    let mut rows = vec![];
    for hit in hits.iter().take(100) {
        let (Some(name), Some(dir)) = (hit["name"].as_str(), hit["path"].as_str()) else {
            continue;
        };
        if name.contains(['\\', '/', ':']) || name.is_empty() {
            continue;
        }
        let path = Path::new(dir).join(name);
        let Some(target) = path.to_str() else {
            continue;
        };
        if !index::local(target) || index::excluded(Path::new(&target.to_lowercase()), &exclude) {
            continue;
        }
        let Ok(m) = path.symlink_metadata() else {
            continue;
        };
        if m.is_symlink() {
            continue;
        }
        let mut e = row(
            if m.is_dir() { "folder" } else { "file" },
            name.into(),
            "Everything".into(),
            target.into(),
        );
        e.size = m.len();
        e.modified = index::now_secs(m.modified());
        rows.push(e)
    }
    let idx = w.state::<Index>();
    let mut recent = idx.external.lock().map_err(|_| AppError::internal())?;
    for e in &rows {
        if recent.len() >= 300 {
            recent.pop_front();
        }
        recent.push_back(e.target.clone());
    }
    Ok(rows)
}
