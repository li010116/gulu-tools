//! Observe the real connector future. No probe, second DNS lookup or global log handler.
use std::{
    cell::RefCell,
    fmt,
    future::Future,
    sync::{Arc, OnceLock},
    time::Instant,
};

use hyper_util::client::{
    legacy::connect::{dns::GaiResolver, Connection, HttpInfo},
    proxy::matcher::Matcher,
};
use reqwest::{
    dns::{Addrs, Name, Resolve, Resolving},
    Client, ClientBuilder, Request, Response,
};
use serde::Serialize;
use tower::Service;
use tracing::{
    field::{Field, Visit},
    instrument::WithSubscriber,
    span::{Attributes, Id, Record},
    Dispatch, Event, Level, Metadata, Subscriber,
};

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Phase {
    pub offset_ms: f64,
    pub duration_ms: f64,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase", tag = "kind")]
pub enum ConnectionTiming {
    Fresh {
        dns: Option<Phase>,
        tcp: Option<Phase>,
        tls: Option<Phase>,
        setup: Phase,
    },
    Proxy {
        setup: Phase,
    },
    Reused,
    Redirected,
    Unavailable,
}

struct Trace {
    start: Instant,
    origin: String,
    https: bool,
    redirected: bool,
    dns: Option<Phase>,
    connecting: Option<Instant>,
    connected: Option<Instant>,
    completed: Option<(HttpInfo, ConnectionTiming)>,
}

tokio::task_local! {
    static CURRENT: RefCell<Trace>;
}

impl Trace {
    fn phase(&self, begin: Instant, end: Instant) -> Phase {
        Phase {
            offset_ms: begin.duration_since(self.start).as_secs_f64() * 1000.0,
            duration_ms: end.duration_since(begin).as_secs_f64() * 1000.0,
        }
    }

    fn finish(&mut self, response: &Response) -> ConnectionTiming {
        if self.redirected {
            return ConnectionTiming::Redirected;
        }
        let Some(actual) = response.extensions().get::<HttpInfo>() else {
            return ConnectionTiming::Unavailable;
        };
        // An idle checkout can win while another socket is being opened in the background.
        // Never attribute that other socket's timing to the response.
        match self.completed.take() {
            Some((socket, phases))
                if socket.local_addr() == actual.local_addr()
                    && socket.remote_addr() == actual.remote_addr() =>
            {
                phases
            }
            _ => ConnectionTiming::Reused,
        }
    }
}

pub fn redirected() {
    let _ = CURRENT.try_with(|cell| cell.borrow_mut().redirected = true);
}

pub async fn execute(
    client: &Client,
    request: Request,
    start: Instant,
) -> reqwest::Result<(Response, Instant, ConnectionTiming)> {
    let trace = Trace {
        start,
        origin: request.url().origin().ascii_serialization(),
        https: request.url().scheme() == "https",
        redirected: false,
        dns: None,
        connecting: None,
        connected: None,
        completed: None,
    };
    CURRENT
        .scope(RefCell::new(trace), async {
            let response = client.execute(request).await?;
            let headers_at = Instant::now();
            let timing = CURRENT.with(|cell| cell.borrow_mut().finish(&response));
            Ok((response, headers_at, timing))
        })
        .await
}

// Use the same system resolver as reqwest's GAI implementation, including cancellation.
struct TimedResolver;
impl Resolve for TimedResolver {
    fn resolve(&self, name: Name) -> Resolving {
        Box::pin(async move {
            let start = Instant::now();
            let addresses = GaiResolver::new().call(name.as_str().parse()?).await?;
            let end = Instant::now();
            let _ = CURRENT.try_with(|cell| {
                let mut trace = cell.borrow_mut();
                trace.dns = Some(trace.phase(start, end));
            });
            Ok(Box::new(addresses) as Addrs)
        })
    }
}

pub fn instrument(builder: ClientBuilder, proxy: &str) -> ClientBuilder {
    // reqwest uses this same matcher when building its system proxy configuration.
    let system = (proxy == "system").then(|| Arc::new(Matcher::from_system()));
    let custom = proxy == "custom";
    builder
        .dns_resolver(Arc::new(TimedResolver))
        .connector_layer(tower::ServiceBuilder::new().map_future(move |future| {
            let proxied = custom
                || system.as_ref().is_some_and(|matcher| {
                    CURRENT
                        .try_with(|cell| {
                            cell.borrow()
                                .origin
                                .parse()
                                .map_or(true, |uri| matcher.intercept(&uri).is_some())
                        })
                        .unwrap_or(true)
                });
            connect(future, proxied)
        }))
}

async fn connect<C: Connection, E>(
    future: impl Future<Output = Result<C, E>>,
    proxied: bool,
) -> Result<C, E> {
    static DISPATCH: OnceLock<Dispatch> = OnceLock::new();
    // Retries must not inherit a previous connection's timestamps.
    let _ = CURRENT.try_with(|cell| {
        let mut trace = cell.borrow_mut();
        trace.dns = None;
        trace.connecting = None;
        trace.connected = None;
    });
    let dispatch = DISPATCH.get_or_init(|| Dispatch::new(TcpEvents));
    let begin = Instant::now();
    let connection = future.with_subscriber(dispatch.clone()).await?;
    let ready = Instant::now();
    let mut extras = Default::default();
    connection.connected().get_extras(&mut extras);
    if let Some(socket) = extras.remove::<HttpInfo>() {
        let _ = CURRENT.try_with(|cell| {
            let mut trace = cell.borrow_mut();
            let setup = trace.phase(begin, ready);
            let timing = if proxied {
                ConnectionTiming::Proxy { setup }
            } else {
                let end = trace.connected.filter(|at| *at >= begin && *at <= ready);
                let tcp = trace
                    .connecting
                    .zip(end)
                    .filter(|(a, b)| *a >= begin && a <= b)
                    .map(|(a, b)| trace.phase(a, b));
                // Direct HTTPS: socket established -> native TLS connector ready.
                let tls = end.filter(|_| trace.https).map(|at| trace.phase(at, ready));
                ConnectionTiming::Fresh {
                    dns: trace.dns.take(),
                    tcp,
                    tls,
                    setup,
                }
            };
            trace.completed = Some((socket, timing));
        });
    }
    Ok(connection)
}

// hyper-util 0.1.22 emits these two DEBUG events immediately around socket connect.
// Scope the subscriber to polling the connector. Never log or retain event payloads.
// If these markers change, leave the stages unavailable instead of guessing a split.
struct TcpEvents;
impl Subscriber for TcpEvents {
    fn enabled(&self, meta: &Metadata<'_>) -> bool {
        meta.is_event()
            && meta.target() == "hyper_util::client::legacy::connect::http"
            && *meta.level() == Level::DEBUG
    }
    fn event(&self, event: &Event<'_>) {
        event.record(&mut TcpEvents);
    }
    fn new_span(&self, _: &Attributes<'_>) -> Id {
        Id::from_u64(1)
    }
    fn record(&self, _: &Id, _: &Record<'_>) {}
    fn record_follows_from(&self, _: &Id, _: &Id) {}
    fn enter(&self, _: &Id) {}
    fn exit(&self, _: &Id) {}
}

impl Visit for TcpEvents {
    fn record_debug(&mut self, field: &Field, value: &dyn fmt::Debug) {
        if field.name() != "message" {
            return;
        }
        let now = Instant::now();
        let message = format!("{value:?}");
        let _ = CURRENT.try_with(|cell| {
            let mut trace = cell.borrow_mut();
            if message.starts_with("connecting to ") {
                trace.connecting.get_or_insert(now);
            } else if message.starts_with("connected to ") {
                trace.connected = Some(now);
            }
        });
    }
}
