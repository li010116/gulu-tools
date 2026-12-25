use std::collections::HashMap;
use std::error::Error;
use std::fs::File;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use reqwest::header::{HeaderMap, HeaderName, HeaderValue, ACCEPT, CONTENT_TYPE};
use reqwest::{Client, Method, RequestBuilder, Url};
use sha2::{Digest, Sha256};
use tokio::io::AsyncWriteExt;
use tokio_util::io::ReaderStream;

use super::cookies::CookieJar;
use super::models::{Attachment, AuthKind, BodyKind, Execution, Header, Response};
use super::storage::now_ms;
use super::variables::{is_reference, sensitive_key, Resolver};
use crate::core::error::{AppError, AppResult, ErrorCode};

pub const RESPONSE_LIMIT: u64 = 128 * 1024 * 1024;
const UPLOAD_LIMIT: u64 = 2 * 1024 * 1024 * 1024;

pub fn file_error(err: std::io::Error) -> AppError {
    let code = if err.kind() == std::io::ErrorKind::PermissionDenied {
        ErrorCode::PermissionDenied
    } else {
        ErrorCode::StorageError
    };
    AppError::new(code)
        .with_message_key("api:errors.file")
        .with_source(err)
}

fn network_error(err: reqwest::Error) -> AppError {
    let (code, key) = if err.is_timeout() {
        (
            ErrorCode::Timeout,
            if err.is_connect() {
                "api:errors.connectTimeout"
            } else {
                "api:errors.requestTimeout"
            },
        )
    } else if err.is_redirect() {
        (ErrorCode::NetworkError, "api:errors.redirect")
    } else {
        let mut source = err.source();
        while let Some(cause) = source {
            if let Some(io) = cause.downcast_ref::<std::io::Error>() {
                if io.kind() == std::io::ErrorKind::ConnectionRefused {
                    return AppError::new(ErrorCode::NetworkError)
                        .with_message_key("api:errors.refused");
                }
            }
            let reason = cause.to_string().to_ascii_lowercase();
            #[cfg(target_os = "windows")]
            if crate::platform::windows::network::is_certificate_error(&reason) {
                return AppError::new(ErrorCode::NetworkError)
                    .with_message_key("api:errors.certificate");
            }
            let recognized = if reason.contains("certificate") {
                Some("api:errors.certificate")
            } else if reason.contains("dns") || reason.contains("lookup address information") {
                Some("api:errors.dns")
            } else if reason.contains("tls") || reason.contains("schannel") {
                Some("api:errors.tls")
            } else if reason.contains("proxy") {
                Some("api:errors.proxy")
            } else {
                None
            };
            if let Some(key) = recognized {
                return AppError::new(ErrorCode::NetworkError).with_message_key(key);
            }
            source = cause.source();
        }
        (ErrorCode::NetworkError, "api:errors.connection")
    };
    // reqwest errors may include resolved URLs. Keep the classification only.
    AppError::new(code)
        .with_message_key(key)
        .with_retryable(true)
}

pub type Uploads = HashMap<String, Arc<File>>;

pub fn make_client(
    redirects: u32,
    cookies: Option<Arc<CookieJar>>,
    network: Option<(&Execution, &Uploads)>,
) -> AppResult<Client> {
    let limit = redirects.min(10) as usize;
    let policy = reqwest::redirect::Policy::custom(move |attempt| {
        if limit == 0 {
            return attempt.stop();
        }
        // Auth can be present in any header or URL parameter. Follow only same-origin URLs.
        if attempt.previous().len() > limit
            || attempt
                .previous()
                .first()
                .is_some_and(|source| source.origin() != attempt.url().origin())
            || !attempt.url().username().is_empty()
            || attempt.url().password().is_some()
        {
            return attempt.error("redirect boundary");
        }
        super::timing::redirected();
        attempt.follow()
    });
    let mut builder = Client::builder()
        .redirect(policy)
        .connect_timeout(Duration::from_secs(15))
        .pool_max_idle_per_host(2)
        .tls_info(true);
    if let Some(cookies) = cookies {
        builder = builder.cookie_provider(cookies);
    }
    if let Some((execution, uploads)) = network {
        let options = &execution.request.network;
        let resolve = Resolver::new(execution);
        builder = builder.connect_timeout(Duration::from_millis(
            options.connect_timeout_ms.clamp(100, 120_000),
        ));
        match options.proxy.as_str() {
            "system" => {}
            "direct" => builder = builder.no_proxy(),
            "custom" => {
                let mut url = Url::parse(&resolve.expand(&options.proxy_url)?.0)
                    .map_err(|_| AppError::invalid_argument("api:errors.proxy"))?;
                if !matches!(url.scheme(), "http" | "https" | "socks5" | "socks5h")
                    || url.host_str().is_none()
                    || url.path() != "/" && !url.path().is_empty()
                    || !url.username().is_empty()
                    || url.password().is_some()
                    || url.query().is_some()
                    || url.fragment().is_some()
                {
                    return Err(AppError::invalid_argument("api:errors.proxy"));
                }
                if !options.proxy_user.is_empty() {
                    let user = resolve.expand(&options.proxy_user)?.0;
                    let secret = credential_value(&resolve, &options.proxy_secret)?;
                    url.set_username(&user)
                        .map_err(|_| AppError::invalid_argument("api:errors.proxy"))?;
                    url.set_password(Some(&secret))
                        .map_err(|_| AppError::invalid_argument("api:errors.proxy"))?;
                }
                builder = builder.proxy(reqwest::Proxy::all(url).map_err(network_error)?);
            }
            _ => return Err(AppError::invalid_argument("api:errors.proxy")),
        }
        if let Some(attachment) = &options.ca {
            let bytes = certificate_bytes(uploads, attachment)?;
            if bytes.starts_with(b"-----BEGIN") {
                for certificate in
                    reqwest::Certificate::from_pem_bundle(&bytes).map_err(certificate_error)?
                {
                    builder = builder.add_root_certificate(certificate);
                }
            } else {
                builder = builder.add_root_certificate(
                    reqwest::Certificate::from_der(&bytes).map_err(certificate_error)?,
                );
            }
        }
        if let Some(attachment) = &options.identity {
            let bytes = certificate_bytes(uploads, attachment)?;
            let secret = if options.identity_secret.is_empty() {
                String::new()
            } else {
                credential_value(&resolve, &options.identity_secret)?
            };
            builder = builder.identity(
                reqwest::Identity::from_pkcs12_der(&bytes, &secret).map_err(certificate_error)?,
            );
        }
    }
    let proxy = network.map_or("system", |(exec, _)| exec.request.network.proxy.as_str());
    super::timing::instrument(builder, proxy)
        .build()
        .map_err(network_error)
}

fn certificate_error(_: reqwest::Error) -> AppError {
    AppError::invalid_argument("api:errors.certificate")
}

fn certificate_bytes(uploads: &Uploads, attachment: &Attachment) -> AppResult<Vec<u8>> {
    use std::io::Read;
    let source = uploads.get(&attachment.id).ok_or_else(|| {
        AppError::new(ErrorCode::NotFound).with_message_key("api:errors.attachment")
    })?;
    let file =
        crate::platform::windows::dialog::reopen_selected_file(source).map_err(file_error)?;
    let mut bytes = Vec::new();
    file.take(1024 * 1024 + 1)
        .read_to_end(&mut bytes)
        .map_err(file_error)?;
    if bytes.len() > 1024 * 1024 {
        return Err(AppError::invalid_argument("api:errors.limit"));
    }
    Ok(bytes)
}

fn credential_value(resolver: &Resolver<'_>, reference: &str) -> AppResult<String> {
    if !is_reference(reference) {
        return Err(AppError::invalid_argument("api:errors.auth"));
    }
    let (value, sensitive) = resolver.expand(reference)?;
    if value.is_empty() || !sensitive {
        return Err(AppError::invalid_argument("api:errors.auth"));
    }
    Ok(value)
}

pub fn parse_url(raw: &str) -> AppResult<Url> {
    let url = Url::parse(raw.trim()).map_err(|_| AppError::invalid_argument("api:errors.url"))?;
    if !matches!(url.scheme(), "http" | "https")
        || url.host_str().is_none()
        || !url.username().is_empty()
        || url.password().is_some()
    {
        return Err(AppError::invalid_argument("api:errors.url"));
    }
    Ok(url)
}

fn header_name(value: &str) -> AppResult<HeaderName> {
    let name = HeaderName::from_bytes(value.as_bytes())
        .map_err(|_| AppError::invalid_argument("api:errors.header"))?;
    if matches!(
        name.as_str(),
        "host" | "content-length" | "transfer-encoding" | "proxy-authorization"
    ) {
        return Err(AppError::invalid_argument("api:errors.header"));
    }
    Ok(name)
}

fn header_value(value: &str, sensitive: bool) -> AppResult<HeaderValue> {
    let mut result = HeaderValue::from_str(value)
        .map_err(|_| AppError::invalid_argument("api:errors.header"))?;
    result.set_sensitive(sensitive);
    Ok(result)
}

pub(super) fn headers_view(headers: &HeaderMap, generated: bool) -> Vec<Header> {
    headers
        .iter()
        .map(|(name, value)| {
            let masked = value.is_sensitive() || sensitive_key(name.as_str());
            Header {
                name: name.to_string(),
                value: if masked {
                    String::new()
                } else {
                    String::from_utf8_lossy(value.as_bytes()).into_owned()
                },
                generated,
                masked,
            }
        })
        .collect()
}

async fn open_upload(
    files: &HashMap<String, Arc<File>>,
    attachment: &Attachment,
) -> AppResult<(tokio::fs::File, u64)> {
    let file = files
        .get(&attachment.id)
        .ok_or_else(|| {
            AppError::new(ErrorCode::NotFound).with_message_key("api:errors.attachment")
        })?
        .as_ref();
    // Each upload gets its own cursor while the original selection is kept open.
    // Windows ReOpenFile also keeps the request bound to the originally selected file.
    let reopened =
        crate::platform::windows::dialog::reopen_selected_file(file).map_err(file_error)?;
    let len = reopened.metadata().map_err(file_error)?.len();
    if len > UPLOAD_LIMIT {
        return Err(AppError::invalid_argument("api:errors.limit"));
    }
    Ok((tokio::fs::File::from_std(reopened), len))
}

async fn body(
    mut builder: RequestBuilder,
    exec: &Execution,
    resolver: &Resolver<'_>,
    files: &HashMap<String, Arc<File>>,
    has_content_type: bool,
) -> AppResult<RequestBuilder> {
    let body = &exec.request.body;
    let mut default_content_type = None;
    match body.kind {
        BodyKind::None => {}
        BodyKind::Binary => {
            let attachment = body
                .files
                .first()
                .ok_or_else(|| AppError::invalid_argument("api:errors.attachment"))?;
            let (file, len) = open_upload(files, attachment).await?;
            builder = builder
                .header(reqwest::header::CONTENT_LENGTH, len)
                .body(reqwest::Body::wrap_stream(ReaderStream::new(file)));
            default_content_type = Some("application/octet-stream");
        }
        BodyKind::Multipart => {
            if body.files.len() > 16 {
                return Err(AppError::invalid_argument("api:errors.limit"));
            }
            let mut form = reqwest::multipart::Form::new();
            for row in body
                .fields
                .iter()
                .filter(|row| row.enabled && !row.key.is_empty())
            {
                form = form.text(resolver.expand(&row.key)?.0, resolver.expand(&row.value)?.0);
            }
            let mut bytes = 0;
            for attachment in &body.files {
                let (file, len) = open_upload(files, attachment).await?;
                bytes += len;
                if bytes > UPLOAD_LIMIT {
                    return Err(AppError::invalid_argument("api:errors.limit"));
                }
                let part = reqwest::multipart::Part::stream_with_length(
                    reqwest::Body::wrap_stream(ReaderStream::new(file)),
                    len,
                )
                .file_name(attachment.name.clone());
                form = form.part(resolver.expand(&attachment.field)?.0, part);
            }
            builder = builder.multipart(form);
        }
        BodyKind::Form => {
            let rows = body
                .fields
                .iter()
                .filter(|row| row.enabled && !row.key.is_empty())
                .map(|row| Ok((resolver.expand(&row.key)?.0, resolver.expand(&row.value)?.0)))
                .collect::<AppResult<Vec<_>>>()?;
            builder = builder.form(&rows);
        }
        BodyKind::Graphql => {
            let query = resolver.expand(&body.text)?.0;
            let variables = if body.variables.trim().is_empty() {
                serde_json::json!({})
            } else {
                let value: serde_json::Value =
                    serde_json::from_str(&resolver.expand(&body.variables)?.0)
                        .map_err(|_| AppError::invalid_argument("api:errors.json"))?;
                if !value.is_object() {
                    return Err(AppError::invalid_argument("api:errors.json"));
                }
                value
            };
            let mut data = serde_json::json!({ "query": query, "variables": variables });
            if !body.operation.trim().is_empty() {
                data["operationName"] = resolver.expand(&body.operation)?.0.into();
            }
            builder = builder.json(&data);
        }
        kind => {
            let text = resolver.expand(&body.text)?.0;
            default_content_type = Some(match kind {
                BodyKind::Json => {
                    serde_json::from_str::<serde_json::Value>(&text)
                        .map_err(|_| AppError::invalid_argument("api:errors.json"))?;
                    "application/json"
                }
                BodyKind::Xml => "application/xml",
                BodyKind::Html => "text/html; charset=utf-8",
                BodyKind::Javascript => "application/javascript",
                _ => "text/plain; charset=utf-8",
            });
            builder = builder.body(text);
        }
    }
    if let Some(value) = default_content_type.filter(|_| !has_content_type) {
        builder = builder.header(CONTENT_TYPE, value);
    }
    Ok(builder)
}

pub async fn prepare(
    client: &Client,
    exec: &Execution,
    files: &HashMap<String, Arc<File>>,
) -> AppResult<(reqwest::Request, Vec<Header>)> {
    build_request(client, exec, files, None).await
}

#[derive(Default, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RequestPreview {
    pub address: Option<String>,
    pub headers: Vec<Header>,
}

pub async fn preview(
    client: &Client,
    exec: &Execution,
    files: &HashMap<String, Arc<File>>,
    cookies: &CookieJar,
) -> AppResult<RequestPreview> {
    use reqwest::cookie::CookieStore;
    let mut preview = RequestPreview::default();
    let (request, mut headers) = build_request(client, exec, files, Some(&mut preview)).await?;
    if !request.headers().contains_key(reqwest::header::COOKIE)
        && cookies.cookies(request.url()).is_some()
    {
        headers.push(Header {
            name: "cookie".into(),
            value: String::new(),
            generated: true,
            masked: true,
        });
    }
    preview.headers = headers;
    Ok(preview)
}

async fn build_request(
    client: &Client,
    exec: &Execution,
    files: &HashMap<String, Arc<File>>,
    preview: Option<&mut RequestPreview>,
) -> AppResult<(reqwest::Request, Vec<Header>)> {
    let spec = &exec.request;
    if spec.url.len() > 32_768
        || spec.headers.len() > 128
        || spec.query.len() > 256
        || spec.body.fields.len() > 256
    {
        return Err(AppError::invalid_argument("api:errors.limit"));
    }
    let resolver = Resolver::for_http(exec);
    let method = Method::from_bytes(spec.method.trim().as_bytes())
        .map_err(|_| AppError::invalid_argument("api:errors.method"))?;
    let (address, private_address) = resolver.expand_for_display(&spec.url)?;
    let mut url = parse_url(&address)?;
    url.set_fragment(None);
    // Build the display URL separately. Never serialize the outgoing request or its credentials.
    let mut display = if preview.is_some() && !private_address {
        let mut safe = url.clone();
        if url.query().is_some() {
            safe.set_query(None);
            for (key, value) in url.query_pairs() {
                safe.query_pairs_mut()
                    .append_pair(&key, if sensitive_key(&key) { "***" } else { &value });
            }
        }
        Some(safe)
    } else {
        None
    };
    for row in spec
        .query
        .iter()
        .filter(|row| row.enabled && !row.key.is_empty())
    {
        let (key, private_key) = resolver.expand_for_display(&row.key)?;
        let (value, private_value) = resolver.expand_for_display(&row.value)?;
        url.query_pairs_mut().append_pair(&key, &value);
        if let Some(safe) = &mut display {
            let masked = row.sensitive || private_key || private_value || sensitive_key(&key);
            safe.query_pairs_mut().append_pair(
                if private_key { "***" } else { &key },
                if masked { "***" } else { &value },
            );
        }
    }
    let mut headers = HeaderMap::new();
    let mut owned = HeaderMap::new();
    let mut private_names = Vec::new();
    for (target, rows) in [
        (
            &mut headers,
            exec.collection
                .as_ref()
                .map(|c| c.headers.as_slice())
                .unwrap_or_default(),
        ),
        (&mut owned, spec.headers.as_slice()),
    ] {
        if rows.len() > 128 {
            return Err(AppError::invalid_argument("api:errors.limit"));
        }
        for row in rows.iter().filter(|row| row.enabled && !row.key.is_empty()) {
            let (key, private_key) = resolver.expand_for_display(&row.key)?;
            let name = header_name(&key)?;
            if private_key {
                private_names.push(name.clone());
            }
            let (value, sensitive) = resolver.expand_for_display(&row.value)?;
            target.append(
                name.clone(),
                header_value(
                    &value,
                    row.sensitive || sensitive || sensitive_key(name.as_str()),
                )?,
            );
        }
    }
    headers.extend(owned);
    if spec.body.kind == BodyKind::Multipart {
        headers.remove(CONTENT_TYPE);
    }
    let input_names: Vec<HeaderName> = headers.keys().cloned().collect();
    let auth = if spec.auth.kind == AuthKind::Inherit {
        exec.collection
            .as_ref()
            .map(|c| &c.auth)
            .unwrap_or(&spec.auth)
    } else {
        &spec.auth
    };
    let mut authentication = None;
    if !matches!(auth.kind, AuthKind::Inherit | AuthKind::None) {
        if auth.kind == AuthKind::Oauth
            && auth
                .oauth
                .expires_at
                .is_some_and(|expires| expires <= now_ms())
        {
            return Err(AppError::invalid_argument("api:errors.oauthExpired"));
        }
        let secret = credential_value(&resolver, &auth.reference)?;
        let (key, private_key) = resolver.expand_for_display(&auth.key)?;
        match auth.kind {
            AuthKind::Query if !key.is_empty() => {
                url.query_pairs_mut().append_pair(&key, &secret);
                if let Some(safe) = &mut display {
                    safe.query_pairs_mut()
                        .append_pair(if private_key { "***" } else { &key }, "***");
                }
            }
            AuthKind::Header => {
                let name = header_name(&key)?;
                if private_key {
                    private_names.push(name.clone());
                }
                authentication = Some(name.clone());
                headers.insert(name, header_value(&secret, true)?);
            }
            AuthKind::Basic | AuthKind::Bearer | AuthKind::Oauth => {
                use base64::{engine::general_purpose::STANDARD, Engine};
                let value = if auth.kind == AuthKind::Basic {
                    format!("Basic {}", STANDARD.encode(format!("{key}:{secret}")))
                } else {
                    format!("Bearer {secret}")
                };
                authentication = Some(reqwest::header::AUTHORIZATION);
                headers.insert(reqwest::header::AUTHORIZATION, header_value(&value, true)?);
            }
            _ => return Err(AppError::invalid_argument("api:errors.auth")),
        }
    }
    if spec.event_stream && !headers.contains_key(ACCEPT) {
        headers.insert(ACCEPT, HeaderValue::from_static("text/event-stream"));
    }
    let has_content_type = headers.contains_key(CONTENT_TYPE);
    let builder = client
        .request(method, url)
        .headers(headers)
        .timeout(Duration::from_millis(spec.timeout_ms.clamp(100, 3_600_000)));
    let request = body(builder, exec, &resolver, files, has_content_type)
        .await?
        .build()
        .map_err(network_error)?;
    let mut view = headers_view(request.headers(), false);
    for header in &mut view {
        header.generated = !input_names.iter().any(|key| key.as_str() == header.name)
            || authentication
                .as_ref()
                .is_some_and(|key| key.as_str() == header.name);
        if private_names
            .iter()
            .any(|name| name.as_str() == header.name)
        {
            header.name = "***".into();
            header.value.clear();
            header.masked = true;
        }
    }
    if let Some(preview) = preview {
        preview.address = display.map(String::from);
    }
    Ok((request, view))
}

pub async fn send(
    client: Client,
    request: reqwest::Request,
    request_headers: Vec<Header>,
    id: String,
    file: File,
    progress: Arc<Mutex<Option<Response>>>,
) -> AppResult<Response> {
    let start = Instant::now();
    let (mut reply, headers_at, connection) = super::timing::execute(&client, request, start)
        .await
        .map_err(network_error)?;
    let headers_ms = headers_at.duration_since(start).as_secs_f64() * 1000.0;
    if reply
        .content_length()
        .is_some_and(|size| size > RESPONSE_LIMIT)
    {
        return Err(AppError::invalid_argument("api:errors.responseLimit"));
    }
    let mut final_url = reply.url().clone();
    final_url.set_query(None);
    final_url.set_fragment(None);
    let mut info = Response {
        id,
        status: reply.status().as_u16(),
        reason: reply
            .status()
            .canonical_reason()
            .unwrap_or_default()
            .to_owned(),
        protocol: format!("{:?}", reply.version()),
        url: final_url.to_string(),
        remote_address: reply.remote_addr().map(|address| address.to_string()),
        certificate_sha256: reply
            .extensions()
            .get::<reqwest::tls::TlsInfo>()
            .and_then(reqwest::tls::TlsInfo::peer_certificate)
            .map(|bytes| format!("{:x}", Sha256::digest(bytes))),
        received_at: now_ms(),
        connection,
        headers_ms,
        download_ms: 0.0,
        total_ms: headers_ms,
        headers: headers_view(reply.headers(), false),
        request_headers,
        content_type: reply
            .headers()
            .get(CONTENT_TYPE)
            .and_then(|v| v.to_str().ok())
            .unwrap_or_default()
            .to_owned(),
        bytes: 0,
        checks: vec![],
        extracted: vec![],
    };
    let mut file = tokio::fs::File::from_std(file);
    let mut updated = headers_at;
    *progress.lock().map_err(|_| AppError::internal())? = Some(info.clone());
    while let Some(chunk) = reply.chunk().await.map_err(network_error)? {
        info.bytes += chunk.len() as u64;
        if info.bytes > RESPONSE_LIMIT {
            return Err(AppError::invalid_argument("api:errors.responseLimit"));
        }
        file.write_all(&chunk).await.map_err(file_error)?;
        if updated.elapsed() >= Duration::from_millis(75)
            || info.content_type.starts_with("text/event-stream")
        {
            file.flush().await.map_err(file_error)?;
            info.total_ms = start.elapsed().as_secs_f64() * 1000.0;
            info.download_ms = info.total_ms - headers_ms;
            *progress.lock().map_err(|_| AppError::internal())? = Some(info.clone());
            updated = Instant::now();
        }
    }
    file.flush().await.map_err(file_error)?;
    info.total_ms = start.elapsed().as_secs_f64() * 1000.0;
    info.download_ms = info.total_ms - headers_ms;
    *progress.lock().map_err(|_| AppError::internal())? = Some(info.clone());
    Ok(info)
}
