use std::{
    fs::File,
    io::Read,
    sync::{Arc, Mutex},
    time::Duration,
};

use reqwest::cookie::CookieStore;
use tokio::{
    io::{AsyncReadExt, AsyncWriteExt},
    net::TcpListener,
};

use super::{
    cookies::CookieJar,
    http,
    models::{Execution, Field, HistoryItem, HistoryQuery, Preferences, Request, Tab, Workspace},
    storage,
    timing::ConnectionTiming,
    variables::Resolver,
};
use crate::core::error::{AppError, AppResult};

#[test]
fn response_search_handles_split_unicode_and_literal_patterns() -> AppResult<()> {
    use super::commands::search_block;
    use std::io::Cursor;

    let start = 4 * 1024 * 1024 - 2;
    let query = "中.*🙂";
    let body = format!("{}{query}中xyz🙂{query}", "a".repeat(start));
    let file = || Cursor::new(body.as_bytes());
    let size = body.len() as u64;
    let (first, next) = search_block(file(), size, 0, query)?;
    assert_eq!(first, vec![start as u64]);
    let next = next.ok_or_else(AppError::internal)?;
    assert_eq!(next, (start + query.len()) as u64);
    let (second, end) = search_block(file(), size, next, query)?;
    assert_eq!(second, vec![size - query.len() as u64]);
    assert!(end.is_none());
    assert!(search_block(file(), size, 0, "").is_err());
    assert!(search_block(file(), size, 0, &"x".repeat(1025)).is_err());
    assert!(search_block(file(), size, size + 1, "a").is_err());
    assert_eq!(search_block(file(), size, 0, "a")?.0.len(), 1001);
    Ok(())
}

fn field(key: &str, value: &str) -> Field {
    Field {
        key: key.into(),
        value: value.into(),
        enabled: true,
        ..Field::default()
    }
}

#[test]
fn variable_resolution_applies_precedence_and_rejects_cycles() -> AppResult<()> {
    let mut execution = Execution {
        global: vec![field("name", "global"), field("route", "/{{name}}")],
        environment: vec![field("name", "environment")],
        temporary: vec![field("name", "temporary")],
        ..Execution::default()
    };
    assert_eq!(
        Resolver::new(&execution).expand("{{route}}")?.0,
        "/temporary"
    );
    execution.temporary[0].value = "{{route}}".into();
    assert!(Resolver::new(&execution).expand("{{route}}").is_err());
    assert!(Resolver::new(&execution).expand("{{undefined}}").is_err());
    Ok(())
}

#[test]
fn history_filters_failures_and_favorites_before_paging() -> AppResult<()> {
    let mut conn = storage::open(std::path::Path::new(":memory:"))?;
    let request = Request::default();
    let now = storage::now_ms();
    for n in 0..52 {
        let status = match n {
            0 => None,
            1 => Some(404),
            2 => Some(503),
            _ => Some(200),
        };
        let item = HistoryItem {
            id: format!("req-{n}"),
            method: "POST".into(),
            url: format!("https://localhost/items/{n}"),
            environment: "Test".into(),
            status,
            total_ms: 1.0,
            received_at: now + n,
            favorite: false,
            has_body: false,
        };
        storage::record(
            &mut conn,
            &item,
            &Preferences::default(),
            storage::HistoryPayload {
                request: &request,
                response: None,
                content_type: "",
            },
        )?;
    }
    storage::change_history(
        &mut conn,
        &["req-0".into(), "req-51".into()],
        Some(true),
        false,
    )?;
    let page = storage::history(&conn, HistoryQuery::default())?;
    assert_eq!(page.len(), storage::PAGE_SIZE as usize + 1);
    assert_eq!(page[0].id, "req-51");
    let last = storage::history(
        &conn,
        HistoryQuery {
            offset: 50,
            ..Default::default()
        },
    )?;
    assert_eq!(last.len(), 2);
    assert_eq!(last[1].status, None);
    let mut query = HistoryQuery {
        failures_only: true,
        method: "post".into(),
        environment: "test".into(),
        url: "ITEMS".into(),
        ..Default::default()
    };
    assert_eq!(storage::history(&conn, query.clone())?.len(), 3);
    query.favorites_only = true;
    let starred = storage::history(&conn, query.clone())?;
    assert_eq!(starred.len(), 1);
    assert_eq!(starred[0].id, "req-0");
    query.favorites_only = false;
    query.status = "4xx".into();
    let client_errors = storage::history(&conn, query.clone())?;
    assert_eq!(client_errors.len(), 1);
    assert_eq!(client_errors[0].status, Some(404));
    query.status = "%".into();
    assert!(storage::history(&conn, query)?.is_empty());
    Ok(())
}

#[test]
fn sqlite_workspace_and_history_remove_credential_literals() -> AppResult<()> {
    let mut conn = storage::open(std::path::Path::new(":memory:"))?;
    let request = Request {
        url: "https://user:secret@example.com/path?token=raw-token&flag=1".into(),
        headers: vec![
            field("Authorization", "Bearer credential"),
            field("Accept", "application/json"),
        ],
        ..Request::default()
    };
    let workspace = Workspace {
        side_by_side: true,
        request_width: 54.0,
        tabs: vec![Tab {
            id: "tab".into(),
            request: request.clone(),
            pinned: false,
            saved_id: String::new(),
        }],
        ..Workspace::default()
    };
    storage::put_workspace(&conn, workspace)?;
    let loaded = storage::get_workspace(&conn)?;
    assert!(loaded.side_by_side);
    assert_eq!(loaded.request_width, 54.0);
    assert_eq!(
        loaded.tabs[0].request.url,
        "https://example.com/path?flag=1"
    );
    assert_eq!(loaded.tabs[0].request.headers[0].value, "");
    assert_eq!(loaded.tabs[0].request.headers[1].value, "application/json");
    let item = HistoryItem {
        id: "example".into(),
        method: "GET".into(),
        url: "https://example.com/path".into(),
        environment: String::new(),
        status: Some(200),
        total_ms: 1.0,
        received_at: storage::now_ms(),
        favorite: false,
        has_body: false,
    };
    let payload = || storage::HistoryPayload {
        request: &request,
        response: Some(b"hello"),
        content_type: "text/plain",
    };
    storage::record(
        &mut conn,
        &item,
        &Preferences {
            private_history: true,
            ..Preferences::default()
        },
        payload(),
    )?;
    assert!(storage::history(&conn, HistoryQuery::default())?.is_empty());
    storage::record(&mut conn, &item, &Preferences::default(), payload())?;
    assert!(storage::history(&conn, HistoryQuery::default())?[0].has_body);
    let restored = storage::restore(&conn, "example")?.ok_or_else(AppError::internal)?;
    assert!(restored.headers[0].value.is_empty());
    let (_, body, size) =
        storage::recorded_body(&conn, "example", 1)?.ok_or_else(AppError::internal)?;
    assert_eq!(body, b"ello");
    assert_eq!(size, 5);
    storage::change_history(&mut conn, &[], None, true)?;
    assert!(storage::recorded_body(&conn, "example", 0)?.is_none());
    assert!(!storage::allowed_recorded_response(
        b"{\"nested\":{\"password\":\"value\"}}"
    ));
    Ok(())
}

#[tokio::test]
async fn preview_masks_reused_authorization_variables_even_in_earlier_fields() -> AppResult<()> {
    let exec = Execution {
        environment: vec![field("alias", "{{raw}}"), field("raw", "private-example")],
        request: Request {
            url: "https://example.com/".into(),
            query: vec![field("q", "{{alias}}")],
            headers: vec![
                field("X-Debug", "{{raw}}"),
                field("Authorization", "Bearer {{alias}}"),
            ],
            ..Request::default()
        },
        ..Default::default()
    };
    let files = Default::default();
    let client = http::make_client(0, None, None)?;
    let view = http::preview(&client, &exec, &files, &CookieJar::default()).await?;
    assert_eq!(view.address.as_deref(), Some("https://example.com/?q=***"));
    for name in ["x-debug", "authorization"] {
        assert!(view
            .headers
            .iter()
            .any(|h| h.name == name && h.masked && h.value.is_empty()));
    }
    let (request, _) = http::prepare(&client, &exec, &files).await?;
    assert_eq!(request.headers()["x-debug"], "private-example");
    assert_eq!(request.url().query(), Some("q=private-example"));
    Ok(())
}

#[tokio::test]
async fn preview_resolves_the_destination_but_never_sends_or_returns_sensitive_fields(
) -> AppResult<()> {
    let listener = TcpListener::bind(("127.0.0.1", 0))
        .await
        .map_err(http::file_error)?;
    let root = format!(
        "http://{}",
        listener.local_addr().map_err(http::file_error)?
    );
    let mut exec = Execution {
        environment: vec![
            field("base", &root),
            field("token", "private-example"),
            field("alias", "{{token}}"),
        ],
        request: Request {
            url: "{{base}}/items?api_key=hidden#fragment".into(),
            query: vec![
                field("page", "1"),
                field("page", "2"),
                field("session", "{{alias}}"),
                Field {
                    sensitive: true,
                    ..field("user", "hidden")
                },
            ],
            headers: vec![field("X-Alias", "{{alias}}"), field("X-Debug", "ready")],
            ..Request::default()
        },
        ..Default::default()
    };
    let files = Default::default();
    let cookies = CookieJar::default();
    let client = http::make_client(0, None, None)?;
    let view = http::preview(&client, &exec, &files, &cookies).await?;
    assert_eq!(
        view.address,
        Some(format!(
            "{root}/items?api_key=***&page=1&page=2&session=***&user=***"
        ))
    );
    assert!(view
        .headers
        .iter()
        .any(|h| h.name == "x-alias" && h.masked && h.value.is_empty()));
    assert!(view
        .headers
        .iter()
        .any(|h| h.name == "x-debug" && h.value == "ready"));
    let (request, _) = http::prepare(&client, &exec, &files).await?;
    assert_eq!(request.headers()["x-alias"], "private-example");
    assert!(request.url().as_str().contains("session=private-example"));
    assert!(!Resolver::new(&exec).expand("{{alias}}")?.1);
    exec.request.url = "{{base}}/{{alias}}".into();
    assert!(http::preview(&client, &exec, &files, &cookies)
        .await?
        .address
        .is_none());
    assert!(
        tokio::time::timeout(Duration::from_millis(30), listener.accept())
            .await
            .is_err()
    );
    Ok(())
}

#[tokio::test]
async fn http_proxy_reports_only_aggregate_connection_setup() -> AppResult<()> {
    let listener = TcpListener::bind(("127.0.0.1", 0))
        .await
        .map_err(http::file_error)?;
    let proxy = listener.local_addr().map_err(http::file_error)?;
    let server = tokio::spawn(async move {
        let (mut socket, _) = listener.accept().await?;
        let mut request = Vec::new();
        while !request.ends_with(b"\r\n\r\n") && request.len() < 16384 {
            request.push(socket.read_u8().await?);
        }
        socket
            .write_all(b"HTTP/1.1 204 No Content\r\nConnection: close\r\n\r\n")
            .await?;
        Ok::<_, std::io::Error>(request)
    });
    let mut exec = Execution::default();
    exec.request.url = "http://example.invalid/test".into();
    exec.request.network.proxy = "custom".into();
    exec.request.network.proxy_url = format!("http://{proxy}");
    let files = Default::default();
    let client = http::make_client(0, None, Some((&exec, &files)))?;
    let (request, headers) = http::prepare(&client, &exec, &files).await?;
    let info = http::send(
        client,
        request,
        headers,
        "proxy".into(),
        tempfile::tempfile().map_err(http::file_error)?,
        Arc::new(Mutex::new(None)),
    )
    .await?;
    assert_eq!(info.status, 204);
    assert!(matches!(info.connection, ConnectionTiming::Proxy { .. }));
    let bytes = server
        .await
        .map_err(|_| AppError::internal())?
        .map_err(http::file_error)?;
    assert!(bytes.starts_with(b"GET http://example.invalid/test HTTP/1.1"));
    Ok(())
}

#[tokio::test]
async fn http_timing_distinguishes_dns_keep_alive_and_redirects() -> AppResult<()> {
    let listener = TcpListener::bind(("127.0.0.1", 0))
        .await
        .map_err(http::file_error)?;
    let port = listener.local_addr().map_err(http::file_error)?.port();
    let server = tokio::spawn(async move {
        let (mut socket, _) = listener.accept().await?;
        for round in 0..4 {
            let mut request = Vec::new();
            while !request.ends_with(b"\r\n\r\n") && request.len() < 16384 {
                request.push(socket.read_u8().await?);
            }
            if round == 2 {
                socket
                    .write_all(
                        b"HTTP/1.1 302 Found\r\nLocation: /next\r\nContent-Length: 0\r\n\r\n",
                    )
                    .await?;
            } else {
                socket
                    .write_all(b"HTTP/1.1 200 OK\r\nContent-Length: 2\r\n\r\n")
                    .await?;
                tokio::time::sleep(Duration::from_millis(20)).await;
                socket.write_all(b"ok").await?;
            }
        }
        Ok::<_, std::io::Error>(())
    });
    let mut exec = Execution::default();
    exec.request.url = format!("http://localhost:{port}/");
    exec.request.timeout_ms = 4000;
    exec.request.network.proxy = "direct".into();
    let files = Default::default();
    let client = http::make_client(1, None, Some((&exec, &files)))?;
    for round in 0..3 {
        let (request, headers) = http::prepare(&client, &exec, &files).await?;
        let info = http::send(
            client.clone(),
            request,
            headers,
            format!("timing-{round}"),
            tempfile::tempfile().map_err(http::file_error)?,
            Arc::new(Mutex::new(None)),
        )
        .await?;
        assert_eq!(info.status, 200);
        assert!(info.download_ms >= 10.0);
        assert!((info.headers_ms + info.download_ms - info.total_ms).abs() < 0.001);
        match (round, info.connection) {
            (
                0,
                ConnectionTiming::Fresh {
                    dns: Some(dns),
                    tcp: Some(tcp),
                    tls: None,
                    setup,
                },
            ) => {
                assert!(dns.offset_ms + dns.duration_ms <= tcp.offset_ms + 0.001);
                assert!(tcp.duration_ms > 0.0);
                assert!(
                    tcp.offset_ms + tcp.duration_ms <= setup.offset_ms + setup.duration_ms + 0.001
                );
                assert!(setup.offset_ms + setup.duration_ms <= info.headers_ms + 0.001);
            }
            (1, ConnectionTiming::Reused) | (2, ConnectionTiming::Redirected) => {}
            _ => panic!("unexpected connection timing on round {round}"),
        }
    }
    server
        .await
        .map_err(|_| AppError::internal())?
        .map_err(http::file_error)?;
    Ok(())
}

#[tokio::test]
async fn http_loopback_streams_real_response_and_handles_cookies() -> AppResult<()> {
    let listener = TcpListener::bind(("127.0.0.1", 0))
        .await
        .map_err(http::file_error)?;
    let url = format!(
        "http://{}/test",
        listener.local_addr().map_err(http::file_error)?
    );
    let server = tokio::spawn(async move {
        let (mut socket, _) = listener.accept().await?;
        let mut request = Vec::new();
        while !request.ends_with(b"\r\n\r\n") && request.len() < 16_384 {
            request.push(socket.read_u8().await?);
        }
        socket.write_all(b"HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nSet-Cookie: sid=123; Path=/; HttpOnly\r\nContent-Length: 11\r\nConnection: close\r\n\r\n").await?;
        socket.write_all(b"{\"ok\":").await?;
        socket.write_all(b"true}").await?;
        Ok::<_, std::io::Error>(request)
    });
    let mut exec = Execution {
        request: Request {
            url,
            query: vec![field("q", "one"), field("q", "two")],
            headers: vec![field("X-Tenant", "alpha"), field("X-Tenant", "beta")],
            ..Request::default()
        },
        ..Execution::default()
    };
    exec.request.network.proxy = "direct".into();
    let files = Default::default();
    let cookies = Arc::new(CookieJar::default());
    let client = http::make_client(0, Some(cookies.clone()), Some((&exec, &files)))?;
    let (request, headers) = http::prepare(&client, &exec, &files).await?;
    let target = request.url().clone();
    let temp = tempfile::NamedTempFile::new().map_err(http::file_error)?;
    let output: File = temp.reopen().map_err(http::file_error)?;
    let info = http::send(
        client,
        request,
        headers,
        "loopback".into(),
        output,
        Arc::new(Mutex::new(None)),
    )
    .await?;
    let sent = tokio::time::timeout(Duration::from_secs(3), server)
        .await
        .map_err(|_| AppError::internal())?
        .map_err(|_| AppError::internal())?
        .map_err(http::file_error)?;
    let sent = String::from_utf8_lossy(&sent);
    assert!(sent.starts_with("GET /test?q=one&q=two HTTP/1.1"));
    assert!(sent.contains("x-tenant: alpha\r\nx-tenant: beta"));
    assert_eq!(info.status, 200);
    assert_eq!(info.bytes, 11);
    assert!(matches!(
        info.connection,
        ConnectionTiming::Fresh {
            dns: None,
            tcp: Some(_),
            tls: None,
            ..
        }
    ));
    assert!(info.total_ms >= info.headers_ms);
    assert!(info
        .headers
        .iter()
        .any(|row| row.name == "set-cookie" && row.masked));
    assert_eq!(
        cookies
            .cookies(&target)
            .and_then(|value| value.to_str().ok().map(str::to_owned))
            .as_deref(),
        Some("sid=123")
    );
    let mut data = String::new();
    temp.reopen()
        .map_err(http::file_error)?
        .read_to_string(&mut data)
        .map_err(http::file_error)?;
    assert_eq!(data, "{\"ok\":true}");
    Ok(())
}
