use std::collections::{HashMap, HashSet};

use serde_json::json;

use super::models::{BodyKind, Execution, Field};
use crate::core::error::{AppError, AppResult, ErrorCode};

pub fn valid_id(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= 96
        && id
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
}

#[cfg(target_os = "windows")]
fn credential_target(id: &str) -> AppResult<String> {
    if !valid_id(id) {
        return Err(AppError::new(ErrorCode::InvalidArgument));
    }
    Ok(format!("DesktopTools/api/{id}"))
}

pub fn read_secret(id: &str) -> AppResult<String> {
    #[cfg(target_os = "windows")]
    {
        use crate::platform::windows::frp_credentials::read_windows_credential;
        read_windows_credential(&credential_target(id)?)
            .map_err(|_| AppError::new(ErrorCode::StorageError))?
            .ok_or_else(|| AppError::new(ErrorCode::NotFound).with_message_key("api:errors.secret"))
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = id;
        Err(AppError::new(ErrorCode::NotSupported))
    }
}

pub fn update_secret(id: &str, value: Option<&str>) -> AppResult<()> {
    #[cfg(target_os = "windows")]
    {
        use crate::platform::windows::frp_credentials::{
            delete_windows_credential, write_windows_credential,
        };
        let target = credential_target(id)?;
        match value {
            Some(value) if !value.is_empty() && value.len() <= 2560 => {
                write_windows_credential(&target, "desktop-tools-api", value)
            }
            Some(_) => return Err(AppError::new(ErrorCode::InvalidArgument)),
            None => delete_windows_credential(&target),
        }
        .map_err(|_| AppError::new(ErrorCode::StorageError))
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (id, value);
        Err(AppError::new(ErrorCode::NotSupported))
    }
}

pub fn is_reference(value: &str) -> bool {
    value
        .strip_prefix("{{")
        .and_then(|rest| rest.strip_suffix("}}"))
        .is_some_and(|key| !key.trim().is_empty() && !key.contains(['{', '}']))
}

fn next_reference(input: &str) -> Option<(&str, &str, &str)> {
    let mut offset = 0;
    while let Some(start) = input[offset..].find("{{") {
        offset += start + 2;
        let end = offset + input[offset..].find("}}")?;
        let key = input[offset..end].trim();
        // Adjacent braces are legal in JSON and GraphQL.
        if !key.is_empty() && !key.contains(['{', '}', '"', ':', '\n', '\r']) {
            return Some((&input[..offset - 2], key, &input[end + 2..]));
        }
    }
    None
}

pub struct Resolver<'a> {
    fields: HashMap<&'a str, &'a Field>,
    private_fields: HashSet<&'a str>,
}

impl<'a> Resolver<'a> {
    pub fn new(exec: &'a Execution) -> Self {
        let collection = exec
            .collection
            .as_ref()
            .map(|item| item.variables.as_slice());
        let mut fields = HashMap::new();
        for layer in [
            exec.global.as_slice(),
            exec.workspace.as_slice(),
            collection.unwrap_or_default(),
            exec.environment.as_slice(),
            exec.request.variables.as_slice(),
            exec.temporary.as_slice(),
        ] {
            fields.extend(
                layer
                    .iter()
                    .filter(|row| row.enabled)
                    .map(|row| (row.key.as_str(), row)),
            );
        }
        Self {
            fields,
            private_fields: HashSet::new(),
        }
    }

    // Discover aliases before rendering any field, regardless of the order in the request.
    // This pass only inspects references and never reads stored credentials.
    pub fn for_http(exec: &'a Execution) -> Self {
        let mut resolver = Self::new(exec);
        let spec = &exec.request;
        let inherited = exec.collection.iter().flat_map(|c| &c.headers);
        let form = matches!(spec.body.kind, BodyKind::Form | BodyKind::Multipart);
        let mut pending: Vec<_> = inherited
            .chain(&spec.headers)
            .chain(&spec.query)
            .chain(spec.body.fields.iter().filter(|_| form))
            .filter(|row| {
                row.enabled && !row.key.is_empty() && (row.sensitive || sensitive_key(&row.key))
            })
            .map(|row| row.value.as_str())
            .collect();
        while let Some(mut input) = pending.pop() {
            while let Some((_, key, rest)) = next_reference(input) {
                input = rest;
                if let Some(row) = resolver.fields.get(key) {
                    if !row.sensitive && resolver.private_fields.insert(key) {
                        pending.push(&row.value);
                    }
                }
            }
        }
        resolver
    }

    pub fn expand(&self, input: &str) -> AppResult<(String, bool)> {
        self.expand_inner(input, &mut HashSet::new(), &mut 0, false)
    }

    // A sensitive name also masks the display, but cannot satisfy credential authentication.
    pub fn expand_for_display(&self, input: &str) -> AppResult<(String, bool)> {
        self.expand_inner(input, &mut HashSet::new(), &mut 0, true)
    }

    fn expand_inner(
        &self,
        mut input: &str,
        visiting: &mut HashSet<String>,
        expansions: &mut usize,
        for_display: bool,
    ) -> AppResult<(String, bool)> {
        let mut output = String::new();
        let mut sensitive = false;
        while let Some((prefix, key, rest)) = next_reference(input) {
            output.push_str(prefix);
            input = rest;
            *expansions += 1;
            if *expansions > 1024 || visiting.len() > 32 || output.len() > 2 * 1024 * 1024 {
                return Err(AppError::invalid_argument("api:errors.limit"));
            }
            let row = self.fields.get(key).ok_or_else(|| {
                AppError::invalid_argument("api:errors.variable")
                    .with_params(json!({ "name": key.chars().take(80).collect::<String>() }))
            })?;
            if !visiting.insert(key.to_owned()) {
                return Err(AppError::invalid_argument("api:errors.cycle"));
            }
            let (value, secret) = if row.sensitive {
                (read_secret(&row.value)?, true)
            } else {
                self.expand_inner(&row.value, visiting, expansions, for_display)?
            };
            visiting.remove(key);
            output.push_str(&value);
            sensitive |= secret
                || (for_display && (sensitive_key(key) || self.private_fields.contains(key)));
        }
        output.push_str(input);
        if output.len() > 2 * 1024 * 1024 {
            return Err(AppError::invalid_argument("api:errors.limit"));
        }
        Ok((output, sensitive))
    }
}

pub fn sensitive_key(key: &str) -> bool {
    let key = key.to_ascii_lowercase().replace('_', "-");
    key.contains("token")
        || key.contains("secret")
        || key.contains("password")
        || key.contains("api-key")
        || matches!(
            key.as_str(),
            "apikey"
                | "key"
                | "authorization"
                | "proxy-authorization"
                | "cookie"
                | "set-cookie"
                | "signature"
        )
}
