mod assertions;
pub mod commands;
mod cookies;
mod grpc;
mod http;
mod models;
mod oauth;
mod runner;
mod storage;
#[cfg(test)]
mod tests;
mod timing;
mod variables;
mod websocket;

use std::collections::{HashMap, VecDeque};
use std::fs::File;
use std::sync::{Arc, Mutex};

use models::Response;
use tempfile::NamedTempFile;
use tokio::sync::oneshot;

#[derive(Clone)]
struct CachedResponse {
    file: Arc<NamedTempFile>,
    progress: Arc<Mutex<Option<Response>>>,
}

#[derive(Default)]
struct Runtime {
    active: HashMap<String, Option<oneshot::Sender<()>>>,
    responses: HashMap<String, CachedResponse>,
    completed: VecDeque<String>,
    uploads: HashMap<String, Arc<File>>,
    clients: HashMap<u32, reqwest::Client>,
    sockets: HashMap<String, websocket::Session>,
}

#[derive(Default)]
pub struct ApiDebuggerState {
    runtime: Mutex<Runtime>,
    workspace_io: Mutex<()>,
    cookies: Arc<cookies::CookieJar>,
    oauth: Mutex<Option<oneshot::Sender<()>>>,
    runner: Mutex<Option<runner::Runner>>,
    drops: Mutex<Option<(std::time::Instant, Vec<std::path::PathBuf>)>>,
}

impl ApiDebuggerState {
    pub(crate) fn note_drop(&self, paths: &[std::path::PathBuf]) {
        if let Ok(mut drop) = self.drops.lock() {
            *drop = Some((
                std::time::Instant::now(),
                paths.iter().take(16).cloned().collect(),
            ));
        }
    }
}
