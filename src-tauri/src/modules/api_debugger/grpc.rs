use std::{
    io::Read,
    time::{Duration, Instant},
};

use prost::Message;
use prost_reflect::{DescriptorPool, DynamicMessage, MessageDescriptor};
use reqwest::header::{CONTENT_LENGTH, CONTENT_TYPE};
use serde::Serialize;
use tonic::{
    client::Grpc,
    codec::{Codec, DecodeBuf, Decoder, EncodeBuf, Encoder},
    metadata::MetadataMap,
    transport::{ClientTlsConfig, Endpoint},
    Status,
};

use super::{
    http,
    models::{Body, Execution, Header},
    variables::Resolver,
};
use crate::core::error::{AppError, AppResult, ErrorCode};

const MESSAGE_LIMIT: usize = 4 * 1024 * 1024;

struct DynamicCodec(MessageDescriptor);

impl Codec for DynamicCodec {
    type Encode = DynamicMessage;
    type Decode = DynamicMessage;
    type Encoder = DynamicEncoder;
    type Decoder = DynamicDecoder;

    fn encoder(&mut self) -> Self::Encoder {
        DynamicEncoder
    }
    fn decoder(&mut self) -> Self::Decoder {
        DynamicDecoder(self.0.clone())
    }
}

struct DynamicEncoder;
impl Encoder for DynamicEncoder {
    type Item = DynamicMessage;
    type Error = Status;

    fn encode(&mut self, value: Self::Item, bytes: &mut EncodeBuf<'_>) -> Result<(), Status> {
        value
            .encode(bytes)
            .map_err(|_| Status::internal("protobuf encode"))
    }
}

struct DynamicDecoder(MessageDescriptor);
impl Decoder for DynamicDecoder {
    type Item = DynamicMessage;
    type Error = Status;

    fn decode(&mut self, bytes: &mut DecodeBuf<'_>) -> Result<Option<Self::Item>, Status> {
        DynamicMessage::decode(self.0.clone(), bytes)
            .map(Some)
            .map_err(|_| Status::data_loss("protobuf decode"))
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GrpcResult {
    code: i32,
    status: String,
    description: String,
    elapsed_ms: f64,
    message: String,
    metadata: Vec<Header>,
}

fn invalid() -> AppError {
    AppError::invalid_argument("api:errors.grpcSchema")
}

fn descriptor(files: &http::Uploads, id: &str) -> AppResult<DescriptorPool> {
    let file = files
        .get(id)
        .ok_or_else(|| AppError::invalid_argument("api:errors.attachment"))?;
    let file =
        crate::platform::windows::dialog::reopen_selected_file(file).map_err(http::file_error)?;
    let mut bytes = Vec::new();
    file.take(8 * 1024 * 1024 + 1)
        .read_to_end(&mut bytes)
        .map_err(http::file_error)?;
    if bytes.len() > 8 * 1024 * 1024 {
        return Err(invalid());
    }
    DescriptorPool::decode(bytes.as_slice()).map_err(|_| invalid())
}

pub fn methods(files: &http::Uploads, id: &str) -> AppResult<Vec<String>> {
    let pool = descriptor(files, id)?;
    Ok(pool
        .services()
        .flat_map(|service| service.methods().collect::<Vec<_>>())
        .filter(|method| !method.is_client_streaming() && !method.is_server_streaming())
        .map(|method| format!("/{}/{}", method.parent_service().full_name(), method.name()))
        .take(1500)
        .collect())
}

pub async fn execute(execution: Execution, files: http::Uploads) -> AppResult<GrpcResult> {
    let mut execution = execution;
    let source = execution.request.grpc_schema.as_ref().ok_or_else(invalid)?;
    let pool = descriptor(&files, &source.id)?;
    let path = &execution.request.grpc_method;
    let (service, name) = path
        .strip_prefix('/')
        .and_then(|name| name.split_once('/'))
        .ok_or_else(invalid)?;
    let method = pool
        .get_service_by_name(service)
        .and_then(|service| service.methods().find(|method| method.name() == name))
        .filter(|method| !method.is_client_streaming() && !method.is_server_streaming())
        .ok_or_else(invalid)?;
    let route = path.parse().map_err(|_| invalid())?;
    let resolved = Resolver::new(&execution)
        .expand(&execution.request.body.text)?
        .0;
    let json = if resolved.trim().is_empty() {
        "{}"
    } else {
        resolved.as_str()
    };
    let mut deserializer = serde_json::Deserializer::from_str(json);
    let message = DynamicMessage::deserialize(method.input(), &mut deserializer)
        .map_err(|_| AppError::invalid_argument("api:errors.grpcMessage"))?;
    deserializer
        .end()
        .map_err(|_| AppError::invalid_argument("api:errors.grpcMessage"))?;
    if message.encoded_len() > MESSAGE_LIMIT {
        return Err(AppError::invalid_argument("api:errors.limit"));
    }
    execution.request.body = Body::default();
    execution.request.method = "POST".into();
    execution.request.event_stream = false;
    execution.request.query.clear();
    let helper = http::make_client(0, None, None)?;
    let (request, _) = http::prepare(&helper, &execution, &files).await?;
    if request.url().query().is_some() || request.url().path() != "/" {
        return Err(AppError::invalid_argument("api:errors.grpcUrl"));
    }
    let timeout = Duration::from_millis(execution.request.timeout_ms.clamp(100, 600_000));
    let mut endpoint = Endpoint::from_shared(request.url().to_string())
        .map_err(|_| AppError::invalid_argument("api:errors.grpcUrl"))?
        .connect_timeout(Duration::from_millis(
            execution
                .request
                .network
                .connect_timeout_ms
                .clamp(100, 120_000),
        ))
        .timeout(timeout);
    if request.url().scheme() == "https" {
        endpoint = endpoint
            .tls_config(ClientTlsConfig::new().with_native_roots())
            .map_err(|_| AppError::invalid_argument("api:errors.certificate"))?;
    }
    let mut headers = request.headers().clone();
    headers.remove(CONTENT_LENGTH);
    headers.remove(CONTENT_TYPE);
    headers.remove("te");
    let mut message = tonic::Request::new(message);
    *message.metadata_mut() = MetadataMap::from_headers(headers);
    message.set_timeout(timeout);

    let start = Instant::now();
    let channel = endpoint.connect().await.map_err(|_| {
        AppError::new(ErrorCode::NetworkError).with_message_key("api:errors.connection")
    })?;
    let mut client = Grpc::new(channel)
        .max_decoding_message_size(MESSAGE_LIMIT)
        .max_encoding_message_size(MESSAGE_LIMIT);
    client.ready().await.map_err(|_| {
        AppError::new(ErrorCode::NetworkError).with_message_key("api:errors.connection")
    })?;
    let result = client
        .unary(message, route, DynamicCodec(method.output()))
        .await;
    let elapsed_ms = start.elapsed().as_secs_f64() * 1000.0;
    match result {
        Ok(response) => {
            let (metadata, message, _) = response.into_parts();
            let message =
                serde_json::to_string_pretty(&message).map_err(|_| AppError::internal())?;
            if message.len() > 8 * 1024 * 1024 {
                return Err(AppError::invalid_argument("api:errors.responseLimit"));
            }
            Ok(GrpcResult {
                code: 0,
                status: "OK".to_owned(),
                description: String::new(),
                elapsed_ms,
                message,
                metadata: http::headers_view(&metadata.into_headers(), false),
            })
        }
        Err(error) => Ok(GrpcResult {
            code: error.code() as i32,
            status: format!("{:?}", error.code()),
            description: error.message().chars().take(500).collect(),
            elapsed_ms,
            message: String::new(),
            metadata: http::headers_view(&error.metadata().clone().into_headers(), false),
        }),
    }
}
