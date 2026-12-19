use std::collections::{HashMap, HashSet};

use serde_json::json;

use super::models::{Execution, Field};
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

pub struct Resolver<'a> {
    fields: HashMap<&'a str, &'a Field>,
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
        Self { fields }
    }

    pub fn expand(&self, input: &str) -> AppResult<(String, bool)> {
        self.expand_inner(input, &mut HashSet::new(), &mut 0)
    }

    fn expand_inner(
        &self,
        mut input: &str,
        visiting: &mut HashSet<String>,
        expansions: &mut usize,
    ) -> AppResult<(String, bool)> {
        let mut output = String::new();
        let mut sensitive = false;
        while let Some(start) = input.find("{{") {
            let Some(end) = input[start + 2..].find("}}") else {
                break;
            };
            let key = input[start + 2..start + 2 + end].trim();
            // Adjacent braces are legal in JSON and GraphQL.
            if key.contains(['{', '}', '"', ':', '\n', '\r']) || key.is_empty() {
                output.push_str(&input[..start + 2]);
                input = &input[start + 2..];
                continue;
            }
            output.push_str(&input[..start]);
            input = &input[start + end + 4..];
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
                self.expand_inner(&row.value, visiting, expansions)?
            };
            visiting.remove(key);
            output.push_str(&value);
            sensitive |= secret;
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
