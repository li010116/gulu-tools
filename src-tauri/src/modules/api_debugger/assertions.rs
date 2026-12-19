use std::io::Read;

use serde::{Deserialize, Serialize};
use serde_json::Value;

use super::{models::Response, variables::sensitive_key};

#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Assertion {
    pub kind: Check,
    pub key: String,
    pub expected: String,
    pub enabled: bool,
}

#[derive(Clone, Copy, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Check {
    Status,
    MaxTime,
    Header,
    JsonExists,
    JsonEquals,
    JsonType,
    Contains,
    Matches,
    MaxBytes,
}

#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Extraction {
    pub name: String,
    pub pointer: String,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CheckResult {
    pub index: usize,
    pub kind: Check,
    pub passed: bool,
    pub expected: String,
    pub actual: Option<String>,
}

pub fn evaluate(
    response: &Response,
    body: impl Read,
    assertions: &[Assertion],
    extraction: &[Extraction],
) -> (Vec<CheckResult>, Vec<(String, String)>) {
    if assertions.is_empty() && extraction.is_empty() {
        return (Vec::new(), Vec::new());
    }
    let need_text = !extraction.is_empty()
        || assertions.iter().any(|item| {
            item.enabled
                && matches!(
                    item.kind,
                    Check::JsonExists
                        | Check::JsonEquals
                        | Check::JsonType
                        | Check::Contains
                        | Check::Matches
                )
        });
    let mut text = String::new();
    let body_text = (need_text
        && response.bytes <= 4 * 1024 * 1024
        && body.take(4 * 1024 * 1024).read_to_string(&mut text).is_ok())
    .then_some(text.as_str());
    let json = body_text.and_then(|text| serde_json::from_str::<Value>(text).ok());
    let results = assertions
        .iter()
        .enumerate()
        .take(100)
        .filter(|(_, row)| row.enabled)
        .map(|(index, row)| {
            let field = json.as_ref().and_then(|json| json.pointer(&row.key));
            let sensitive = row.key.split('/').any(sensitive_key);
            let (passed, actual) = match row.kind {
                Check::Status => (
                    row.expected.parse::<u16>() == Ok(response.status),
                    Some(response.status.to_string()),
                ),
                Check::MaxTime => (
                    row.expected
                        .parse::<f64>()
                        .is_ok_and(|limit| response.total_ms <= limit),
                    Some(format!("{:.3}", response.total_ms)),
                ),
                Check::MaxBytes => (
                    row.expected
                        .parse::<u64>()
                        .is_ok_and(|limit| response.bytes <= limit),
                    Some(response.bytes.to_string()),
                ),
                Check::Header => {
                    let values: Vec<_> = response
                        .headers
                        .iter()
                        .filter(|item| item.name.eq_ignore_ascii_case(&row.key))
                        .collect();
                    let passed = values.iter().any(|item| {
                        row.expected.is_empty() || !item.masked && item.value == row.expected
                    });
                    (
                        passed,
                        (!values.is_empty() && !values.iter().any(|item| item.masked)).then(|| {
                            values
                                .iter()
                                .map(|item| item.value.as_str())
                                .collect::<Vec<_>>()
                                .join(", ")
                        }),
                    )
                }
                Check::JsonExists => (field.is_some(), None),
                Check::JsonEquals => {
                    let expected = serde_json::from_str::<Value>(&row.expected).ok();
                    (
                        field.is_some() && field == expected.as_ref(),
                        field.filter(|_| !sensitive).map(Value::to_string),
                    )
                }
                Check::JsonType => {
                    let kind = field.map(|value| match value {
                        Value::Null => "null",
                        Value::Bool(_) => "boolean",
                        Value::Number(_) => "number",
                        Value::String(_) => "string",
                        Value::Array(_) => "array",
                        Value::Object(_) => "object",
                    });
                    (kind == Some(row.expected.as_str()), kind.map(str::to_owned))
                }
                Check::Contains => (
                    body_text.is_some_and(|text| text.contains(&row.expected)),
                    None,
                ),
                Check::Matches => (
                    body_text.is_some_and(|text| {
                        row.expected.len() <= 2048
                            && regex::RegexBuilder::new(&row.expected)
                                .size_limit(256 * 1024)
                                .build()
                                .is_ok_and(|regex| regex.is_match(text))
                    }),
                    None,
                ),
            };
            CheckResult {
                index,
                kind: row.kind,
                passed,
                expected: if sensitive {
                    String::new()
                } else {
                    row.expected.chars().take(256).collect()
                },
                actual: actual.map(|text| text.chars().take(256).collect()),
            }
        })
        .collect();
    let values = extraction
        .iter()
        .take(32)
        .filter_map(|row| {
            let key = row.name.trim();
            if !super::variables::valid_id(key)
                || sensitive_key(key)
                || row.pointer.split('/').any(sensitive_key)
            {
                return None;
            }
            let value = json.as_ref()?.pointer(&row.pointer)?;
            let text = value
                .as_str()
                .map(str::to_owned)
                .unwrap_or_else(|| value.to_string());
            (text.len() <= 8192).then(|| (key.to_owned(), text))
        })
        .collect();
    (results, values)
}
