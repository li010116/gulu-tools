use serde::{Deserialize, Serialize};

#[derive(Clone, Default, Deserialize, Serialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Field {
    pub key: String,
    pub value: String,
    pub description: String,
    pub enabled: bool,
    pub sensitive: bool,
}

#[derive(Clone, Default, Deserialize, Serialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Auth {
    pub kind: AuthKind,
    pub key: String,
    pub reference: String,
    pub oauth: super::oauth::OAuthConfig,
}

#[derive(Clone, Copy, Default, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum AuthKind {
    #[default]
    Inherit,
    None,
    Bearer,
    Oauth,
    Basic,
    Header,
    Query,
}

#[derive(Clone, Default, Deserialize, Serialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Body {
    pub kind: BodyKind,
    pub text: String,
    pub fields: Vec<Field>,
    pub files: Vec<Attachment>,
    pub variables: String,
    pub operation: String,
}

#[derive(Clone, Copy, Default, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum BodyKind {
    #[default]
    None,
    Json,
    Xml,
    Text,
    Html,
    Javascript,
    Form,
    Multipart,
    Binary,
    Graphql,
}

#[derive(Clone, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Attachment {
    pub id: String,
    pub name: String,
    pub field: String,
}

#[derive(Clone, Deserialize, PartialEq, Serialize)]
#[serde(default, rename_all = "camelCase")]
pub struct NetworkOptions {
    pub proxy: String,
    pub proxy_url: String,
    pub proxy_user: String,
    pub proxy_secret: String,
    pub connect_timeout_ms: u64,
    pub ca: Option<Attachment>,
    pub identity: Option<Attachment>,
    pub identity_secret: String,
}

impl Default for NetworkOptions {
    fn default() -> Self {
        Self {
            proxy: "system".into(),
            proxy_url: String::new(),
            proxy_user: String::new(),
            proxy_secret: String::new(),
            connect_timeout_ms: 15_000,
            ca: None,
            identity: None,
            identity_secret: String::new(),
        }
    }
}

#[derive(Clone, Deserialize, Serialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Request {
    pub name: String,
    pub method: String,
    pub url: String,
    pub query: Vec<Field>,
    pub headers: Vec<Field>,
    pub variables: Vec<Field>,
    pub auth: Auth,
    pub body: Body,
    pub collection_id: String,
    pub folder_id: String,
    pub timeout_ms: u64,
    pub redirects: u32,
    pub event_stream: bool,
    pub websocket: bool,
    pub grpc: bool,
    pub grpc_schema: Option<Attachment>,
    pub grpc_method: String,
    pub network: NetworkOptions,
    pub assertions: Vec<super::assertions::Assertion>,
    pub extractions: Vec<super::assertions::Extraction>,
}

impl Default for Request {
    fn default() -> Self {
        Self {
            name: String::new(),
            method: "GET".into(),
            url: String::new(),
            query: vec![],
            headers: vec![],
            variables: vec![],
            auth: Auth::default(),
            body: Body::default(),
            collection_id: String::new(),
            folder_id: String::new(),
            timeout_ms: 30_000,
            redirects: 0,
            event_stream: false,
            websocket: false,
            grpc: false,
            grpc_schema: None,
            grpc_method: String::new(),
            network: NetworkOptions::default(),
            assertions: vec![],
            extractions: vec![],
        }
    }
}

#[derive(Clone, Default, Deserialize, Serialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Collection {
    pub id: String,
    pub name: String,
    pub description: String,
    pub variables: Vec<Field>,
    pub headers: Vec<Field>,
    pub auth: Auth,
    pub folders: Vec<Folder>,
}

#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Folder {
    pub id: String,
    pub name: String,
    pub parent_id: String,
}

#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Environment {
    pub id: String,
    pub name: String,
    pub variables: Vec<Field>,
}

#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Tab {
    pub id: String,
    pub request: Request,
    pub saved_id: String,
    pub pinned: bool,
}

#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SavedRequest {
    pub id: String,
    pub request: Request,
    pub favorite: bool,
    pub used_at: i64,
}

#[derive(Clone, Deserialize, Serialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Workspace {
    pub tabs: Vec<Tab>,
    pub closed: Vec<Tab>,
    pub active_id: String,
    pub saved: Vec<SavedRequest>,
    pub collections: Vec<Collection>,
    pub environments: Vec<Environment>,
    pub environment_id: String,
    pub global: Vec<Field>,
    pub variables: Vec<Field>,
    pub sidebar_size: f64,
    pub request_size: f64,
    pub request_width: f64,
    pub side_by_side: bool,
}

impl Default for Workspace {
    fn default() -> Self {
        Self {
            tabs: vec![],
            closed: vec![],
            active_id: String::new(),
            saved: vec![],
            collections: vec![],
            environments: vec![],
            environment_id: String::new(),
            global: vec![],
            variables: vec![],
            sidebar_size: 26.0,
            request_size: 49.0,
            request_width: 50.0,
            side_by_side: false,
        }
    }
}

#[derive(Clone, Deserialize, Serialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Preferences {
    pub private_history: bool,
    pub history_days: u32,
    pub history_limit: u32,
    pub history_megabytes: u32,
    pub history_body: bool,
    pub history_body_kib: u32,
}

impl Default for Preferences {
    fn default() -> Self {
        Self {
            private_history: false,
            history_days: 30,
            history_limit: 2_000,
            history_megabytes: 8,
            history_body: false,
            history_body_kib: 128,
        }
    }
}

#[derive(Clone, Default, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Execution {
    pub request: Request,
    pub collection: Option<Collection>,
    pub global: Vec<Field>,
    pub workspace: Vec<Field>,
    pub environment: Vec<Field>,
    pub temporary: Vec<Field>,
    pub environment_name: String,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Header {
    pub name: String,
    pub value: String,
    pub generated: bool,
    pub masked: bool,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Response {
    pub id: String,
    pub status: u16,
    pub reason: String,
    pub protocol: String,
    pub url: String,
    pub remote_address: Option<String>,
    pub certificate_sha256: Option<String>,
    pub received_at: i64,
    pub connection: super::timing::ConnectionTiming,
    pub headers_ms: f64,
    pub download_ms: f64,
    pub total_ms: f64,
    pub headers: Vec<Header>,
    pub request_headers: Vec<Header>,
    pub content_type: String,
    pub bytes: u64,
    pub checks: Vec<super::assertions::CheckResult>,
    pub extracted: Vec<(String, String)>,
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HistoryItem {
    pub id: String,
    pub method: String,
    pub url: String,
    pub environment: String,
    pub status: Option<u16>,
    pub total_ms: f64,
    pub received_at: i64,
    pub favorite: bool,
    pub has_body: bool,
}

#[derive(Clone, Default, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct HistoryQuery {
    pub url: String,
    pub method: String,
    pub status: String,
    pub environment: String,
    pub favorites_only: bool,
    pub failures_only: bool,
    pub offset: u32,
}
