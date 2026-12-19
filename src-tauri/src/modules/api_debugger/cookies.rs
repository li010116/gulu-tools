use std::{collections::HashMap, sync::Mutex};

use cookie_store::{CookieDomain, CookieExpiration, CookieStore, RawCookie};
use reqwest::{header::HeaderValue, Url};
use serde::{Deserialize, Serialize};

use super::http::parse_url;
use crate::core::error::{AppError, AppResult};

const MAX_HOSTS: usize = 64;
const MAX_COOKIES: usize = 100;

#[derive(Default)]
pub struct CookieJar(Mutex<HashMap<String, CookieStore>>);

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CookieInfo {
    origin_host: String,
    name: String,
    domain: String,
    path: String,
    host_only: bool,
    secure: bool,
    http_only: bool,
    same_site: String,
    expires_at: Option<i64>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CookieKey {
    origin_host: String,
    name: String,
    domain: String,
    path: String,
}

impl CookieJar {
    pub fn list(&self) -> AppResult<Vec<CookieInfo>> {
        let jar = self.0.lock().map_err(|_| AppError::internal())?;
        let mut rows: Vec<_> = jar
            .iter()
            .flat_map(|(host, store)| {
                store.iter_unexpired().map(move |cookie| CookieInfo {
                    origin_host: host.clone(),
                    name: cookie.name().to_owned(),
                    domain: (&cookie.domain).into(),
                    path: (&cookie.path).into(),
                    host_only: matches!(cookie.domain, CookieDomain::HostOnly(_)),
                    secure: cookie.secure().unwrap_or(false),
                    http_only: cookie.http_only().unwrap_or(false),
                    same_site: cookie
                        .same_site()
                        .map(|value| value.to_string())
                        .unwrap_or_default(),
                    expires_at: match cookie.expires {
                        CookieExpiration::SessionEnd => None,
                        CookieExpiration::AtUtc(value) => Some(value.unix_timestamp() * 1000),
                    },
                })
            })
            .collect();
        rows.sort_by(|a, b| {
            (&a.origin_host, &a.domain, &a.path, &a.name).cmp(&(
                &b.origin_host,
                &b.domain,
                &b.path,
                &b.name,
            ))
        });
        Ok(rows)
    }

    fn store_cookie(&self, url: &Url, raw: &str) -> AppResult<()> {
        if raw.len() > 4096 || HeaderValue::from_str(raw).is_err() {
            return Err(AppError::invalid_argument("api:errors.cookie"));
        }
        let cookie =
            RawCookie::parse(raw).map_err(|_| AppError::invalid_argument("api:errors.cookie"))?;
        if cookie.name().is_empty()
            || reqwest::header::HeaderName::from_bytes(cookie.name().as_bytes()).is_err()
        {
            return Err(AppError::invalid_argument("api:errors.cookie"));
        }
        let host = url
            .host_str()
            .ok_or_else(|| AppError::invalid_argument("api:errors.cookie"))?;
        let mut jar = self.0.lock().map_err(|_| AppError::internal())?;
        if jar.len() >= MAX_HOSTS && !jar.contains_key(host) {
            return Err(AppError::invalid_argument("api:errors.limit"));
        }
        let store = jar.entry(host.to_string()).or_default();
        if store.iter_any().count() >= MAX_COOKIES {
            let expired: Vec<_> = store
                .iter_any()
                .filter(|item| item.is_expired())
                .map(|item| {
                    (
                        String::from(&item.domain),
                        String::from(&item.path),
                        item.name().to_string(),
                    )
                })
                .collect();
            for (domain, path, name) in expired {
                store.remove(&domain, &path, &name);
            }
            if store.iter_any().count() >= MAX_COOKIES {
                return Err(AppError::invalid_argument("api:errors.limit"));
            }
        }
        store
            .insert_raw(&cookie, url)
            .map_err(|_| AppError::invalid_argument("api:errors.cookie"))?;
        Ok(())
    }

    pub fn edit(&self, url: &str, raw: &str) -> AppResult<()> {
        self.store_cookie(&parse_url(url)?, raw)
    }

    pub fn remove(&self, key: Option<CookieKey>) -> AppResult<()> {
        let mut jar = self.0.lock().map_err(|_| AppError::internal())?;
        if let Some(key) = key {
            if let Some(store) = jar.get_mut(&key.origin_host) {
                store.remove(&key.domain, &key.path, &key.name);
            }
        } else {
            jar.clear();
        }
        Ok(())
    }
}

impl reqwest::cookie::CookieStore for CookieJar {
    fn set_cookies(&self, headers: &mut dyn Iterator<Item = &HeaderValue>, url: &Url) {
        for header in headers.take(MAX_COOKIES) {
            if let Ok(raw) = header.to_str() {
                let _ = self.store_cookie(url, raw);
            }
        }
    }

    fn cookies(&self, url: &Url) -> Option<HeaderValue> {
        let jar = self.0.lock().ok()?;
        let values = jar
            .get(url.host_str()?)?
            .get_request_values(url)
            .map(|(name, value)| format!("{name}={value}"))
            .collect::<Vec<_>>()
            .join("; ");
        if values.is_empty() || values.len() > 16 * 1024 {
            return None;
        }
        let mut value = HeaderValue::from_str(&values).ok()?;
        value.set_sensitive(true);
        Some(value)
    }
}
