//! Optional local Everything HTTP adapter. Never consult system proxies, follow
//! redirects, or send a general-purpose query to a network service.
use super::*;

fn unavailable() -> AppError {
    AppError::new(ErrorCode::NetworkError)
}
pub async fn query(port: u16, q: &str) -> AppResult<Vec<PathBuf>> {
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
    let mut rows = vec![];
    for hit in hits.iter().take(100) {
        let (Some(name), Some(dir)) = (hit["name"].as_str(), hit["path"].as_str()) else {
            continue;
        };
        if name.contains(['\\', '/', ':']) || name.is_empty() {
            continue;
        }
        rows.push(Path::new(dir).join(name));
    }
    Ok(rows)
}
