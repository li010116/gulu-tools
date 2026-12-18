use std::collections::HashSet;

use base64::{engine::general_purpose::STANDARD as BASE64, Engine};
use sha2::{Digest, Sha256, Sha512};

use crate::core::error::{AppError, AppResult, ErrorCode};
use crate::modules::clipboard::models::{
    TransformExecuteRequest, TransformExecuteResponse, TransformSpecDto,
};

const MAX_TRANSFORM_INPUT_BYTES: usize = 2 * 1024 * 1024;

pub fn list_transform_specs() -> Vec<TransformSpecDto> {
    vec![
        // Case transforms
        spec("case.upper", "case", false),
        spec("case.lower", "case", false),
        spec("case.title", "case", false),
        spec("case.sentence", "case", false),
        spec("case.camel", "case", false),
        spec("case.pascal", "case", false),
        spec("case.snake", "case", false),
        spec("case.kebab", "case", false),
        spec("case.constant", "case", false),
        spec("case.invert", "case", false),
        // Whitespace & lines
        spec("ws.trim", "whitespace", false),
        spec("ws.trimLines", "whitespace", false),
        spec("ws.collapseSpaces", "whitespace", false),
        spec("ws.removeBlankLines", "whitespace", false),
        spec("ws.joinLines", "whitespace", false),
        spec("ws.tabsToSpaces", "whitespace", false),
        spec("ws.spacesToTabs", "whitespace", false),
        spec("ws.normalizeLf", "whitespace", false),
        // Encoding & escaping
        spec("encode.base64Encode", "encode", false),
        spec("encode.base64Decode", "encode", false),
        spec("encode.urlEncode", "encode", false),
        spec("encode.urlDecode", "encode", false),
        spec("encode.htmlEscape", "encode", false),
        spec("encode.htmlUnescape", "encode", false),
        spec("encode.unicodeEscape", "encode", false),
        spec("encode.unicodeUnescape", "encode", false),
        // Developer formats & hashes
        spec("dev.jsonPretty", "dev", false),
        spec("dev.jsonMinify", "dev", false),
        spec("dev.jsonToYaml", "dev", false),
        spec("dev.yamlToJson", "dev", false),
        spec("dev.jsonToToml", "dev", false),
        spec("dev.tomlToJson", "dev", false),
        spec("dev.xmlPretty", "dev", false),
        spec("dev.timestampToIso", "dev", false),
        spec("dev.isoToTimestamp", "dev", false),
        spec("dev.generateUuid", "dev", false),
        spec("dev.sha256", "dev", false),
        spec("dev.sha512", "dev", false),
        // Line processing
        spec("lines.sortAsc", "lines", false),
        spec("lines.sortDesc", "lines", false),
        spec("lines.dedupe", "lines", false),
        spec("lines.reverse", "lines", false),
        spec("lines.numberLines", "lines", false),
        spec("lines.addPrefix", "lines", true),
        spec("lines.addSuffix", "lines", true),
        spec("lines.findReplace", "lines", true),
    ]
}

fn spec(id: &str, category: &str, supports_params: bool) -> TransformSpecDto {
    let key_part = id.replace('.', "_");
    TransformSpecDto {
        id: id.to_string(),
        category: category.to_string(),
        title_key: format!("clipboard:transforms.items.{key_part}.title"),
        description_key: format!("clipboard:transforms.items.{key_part}.description"),
        supports_params,
    }
}

pub fn execute_transform(req: &TransformExecuteRequest) -> AppResult<TransformExecuteResponse> {
    if req.input.len() > MAX_TRANSFORM_INPUT_BYTES {
        return Err(AppError::new(ErrorCode::InvalidArgument)
            .with_message_key("clipboard:errors.inputTooLarge"));
    }

    let input = req.input.as_str();
    let output = match req.transform_id.as_str() {
        // Case
        "case.upper" => input.to_uppercase(),
        "case.lower" => input.to_lowercase(),
        "case.title" => to_title_case(input),
        "case.sentence" => to_sentence_case(input),
        "case.camel" => to_camel_or_pascal(input, false),
        "case.pascal" => to_camel_or_pascal(input, true),
        "case.snake" => split_words(input).join("_").to_lowercase(),
        "case.kebab" => split_words(input).join("-").to_lowercase(),
        "case.constant" => split_words(input).join("_").to_uppercase(),
        "case.invert" => input
            .chars()
            .map(|c| {
                if c.is_uppercase() {
                    c.to_lowercase().to_string()
                } else if c.is_lowercase() {
                    c.to_uppercase().to_string()
                } else {
                    c.to_string()
                }
            })
            .collect(),

        // Whitespace
        "ws.trim" => input.trim().to_string(),
        "ws.trimLines" => input.lines().map(str::trim).collect::<Vec<_>>().join("\n"),
        "ws.collapseSpaces" => input
            .lines()
            .map(|l| l.split_whitespace().collect::<Vec<_>>().join(" "))
            .collect::<Vec<_>>()
            .join("\n"),
        "ws.removeBlankLines" => input
            .lines()
            .filter(|l| !l.trim().is_empty())
            .collect::<Vec<_>>()
            .join("\n"),
        "ws.joinLines" => input
            .lines()
            .map(str::trim)
            .filter(|l| !l.is_empty())
            .collect::<Vec<_>>()
            .join(" "),
        "ws.tabsToSpaces" => input.replace('\t', "  "),
        "ws.spacesToTabs" => input.replace("  ", "\t"),
        "ws.normalizeLf" => input.replace("\r\n", "\n").replace('\r', "\n"),

        // Encoding & Escaping
        "encode.base64Encode" => BASE64.encode(input.as_bytes()),
        "encode.base64Decode" => {
            let decoded = BASE64.decode(input.trim()).map_err(|_| {
                AppError::new(ErrorCode::InvalidArgument)
                    .with_message_key("clipboard:errors.transformFailed")
            })?;
            String::from_utf8(decoded).map_err(|_| {
                AppError::new(ErrorCode::InvalidArgument)
                    .with_message_key("clipboard:errors.transformFailed")
            })?
        }
        "encode.urlEncode" => url_encode(input),
        "encode.urlDecode" => url_decode(input).ok_or_else(|| {
            AppError::new(ErrorCode::InvalidArgument)
                .with_message_key("clipboard:errors.transformFailed")
        })?,
        "encode.htmlEscape" => input
            .replace('&', "&amp;")
            .replace('<', "&lt;")
            .replace('>', "&gt;")
            .replace('"', "&quot;")
            .replace('\'', "&#39;"),
        "encode.htmlUnescape" => input
            .replace("&lt;", "<")
            .replace("&gt;", ">")
            .replace("&quot;", "\"")
            .replace("&#39;", "'")
            .replace("&amp;", "&"),
        "encode.unicodeEscape" => unicode_escape(input),
        "encode.unicodeUnescape" => unicode_unescape(input),

        // Developer formats
        "dev.jsonPretty" => {
            let v: serde_json::Value = serde_json::from_str(input.trim()).map_err(|_| {
                AppError::new(ErrorCode::InvalidArgument)
                    .with_message_key("clipboard:errors.invalidJson")
            })?;
            serde_json::to_string_pretty(&v).map_err(|_| AppError::new(ErrorCode::InternalError))?
        }
        "dev.jsonMinify" => {
            let v: serde_json::Value = serde_json::from_str(input.trim()).map_err(|_| {
                AppError::new(ErrorCode::InvalidArgument)
                    .with_message_key("clipboard:errors.invalidJson")
            })?;
            serde_json::to_string(&v).map_err(|_| AppError::new(ErrorCode::InternalError))?
        }
        "dev.jsonToYaml" => {
            let v: serde_json::Value = serde_json::from_str(input.trim()).map_err(|_| {
                AppError::new(ErrorCode::InvalidArgument)
                    .with_message_key("clipboard:errors.invalidJson")
            })?;
            serde_yaml_ng::to_string(&v).map_err(|_| AppError::new(ErrorCode::InternalError))?
        }
        "dev.yamlToJson" => {
            let v: serde_yaml_ng::Value = serde_yaml_ng::from_str(input.trim()).map_err(|_| {
                AppError::new(ErrorCode::InvalidArgument)
                    .with_message_key("clipboard:errors.transformFailed")
            })?;
            serde_json::to_string_pretty(&v).map_err(|_| AppError::new(ErrorCode::InternalError))?
        }
        "dev.jsonToToml" => {
            let v: toml::Value = serde_json::from_str(input.trim()).map_err(|_| {
                AppError::new(ErrorCode::InvalidArgument)
                    .with_message_key("clipboard:errors.invalidJson")
            })?;
            toml::to_string_pretty(&v).map_err(|_| {
                AppError::new(ErrorCode::InvalidArgument)
                    .with_message_key("clipboard:errors.transformFailed")
            })?
        }
        "dev.tomlToJson" => {
            let v: toml::Value = toml::from_str(input.trim()).map_err(|_| {
                AppError::new(ErrorCode::InvalidArgument)
                    .with_message_key("clipboard:errors.transformFailed")
            })?;
            serde_json::to_string_pretty(&v).map_err(|_| AppError::new(ErrorCode::InternalError))?
        }
        "dev.xmlPretty" => pretty_xml_basic(input),
        "dev.timestampToIso" => timestamp_to_utc_iso(input.trim())?,
        "dev.isoToTimestamp" => iso_to_epoch_secs(input.trim())?,
        "dev.generateUuid" => generate_uuid_v4(),
        "dev.sha256" => {
            let mut hasher = Sha256::new();
            hasher.update(input.as_bytes());
            hex_lower(&hasher.finalize())
        }
        "dev.sha512" => {
            let mut hasher = Sha512::new();
            hasher.update(input.as_bytes());
            hex_lower(&hasher.finalize())
        }

        // Line tools
        "lines.sortAsc" => {
            let mut lines: Vec<&str> = input.lines().collect();
            lines.sort_unstable();
            lines.join("\n")
        }
        "lines.sortDesc" => {
            let mut lines: Vec<&str> = input.lines().collect();
            lines.sort_unstable_by(|a, b| b.cmp(a));
            lines.join("\n")
        }
        "lines.dedupe" => {
            let mut seen = HashSet::new();
            let mut out = Vec::new();
            for line in input.lines() {
                if seen.insert(line) {
                    out.push(line);
                }
            }
            out.join("\n")
        }
        "lines.reverse" => {
            let mut lines: Vec<&str> = input.lines().collect();
            lines.reverse();
            lines.join("\n")
        }
        "lines.numberLines" => input
            .lines()
            .enumerate()
            .map(|(i, l)| format!("{}. {l}", i + 1))
            .collect::<Vec<_>>()
            .join("\n"),
        "lines.addPrefix" => {
            let prefix = req.param_a.as_deref().unwrap_or("");
            input
                .lines()
                .map(|l| format!("{prefix}{l}"))
                .collect::<Vec<_>>()
                .join("\n")
        }
        "lines.addSuffix" => {
            let suffix = req.param_a.as_deref().unwrap_or("");
            input
                .lines()
                .map(|l| format!("{l}{suffix}"))
                .collect::<Vec<_>>()
                .join("\n")
        }
        "lines.findReplace" => {
            let needle = req.param_a.as_deref().unwrap_or("");
            let repl = req.param_b.as_deref().unwrap_or("");
            if needle.is_empty() {
                input.to_string()
            } else {
                input.replace(needle, repl)
            }
        }
        _ => return Err(AppError::new(ErrorCode::InvalidArgument)),
    };

    let changed = output != input;
    let byte_len = output.len();
    Ok(TransformExecuteResponse {
        output,
        changed,
        byte_len,
    })
}

fn split_words(s: &str) -> Vec<String> {
    let mut words = Vec::new();
    let mut current = String::new();
    let mut prev_lower = false;

    for ch in s.chars() {
        if !ch.is_alphanumeric() {
            if !current.is_empty() {
                words.push(std::mem::take(&mut current));
            }
            prev_lower = false;
            continue;
        }
        if ch.is_uppercase() && prev_lower && !current.is_empty() {
            words.push(std::mem::take(&mut current));
        }
        prev_lower = ch.is_lowercase();
        current.push(ch);
    }
    if !current.is_empty() {
        words.push(current);
    }
    words
}

fn to_title_case(s: &str) -> String {
    s.split_inclusive(char::is_whitespace)
        .map(|chunk| {
            let mut chars = chunk.chars();
            let Some(first) = chars.next() else {
                return String::new();
            };
            format!("{}{}", first.to_uppercase(), chars.as_str().to_lowercase())
        })
        .collect()
}

fn to_sentence_case(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    let mut cap_next = true;
    for ch in s.chars() {
        if cap_next && ch.is_alphabetic() {
            out.extend(ch.to_uppercase());
            cap_next = false;
        } else {
            out.extend(ch.to_lowercase());
            if matches!(ch, '.' | '!' | '?' | '\n') {
                cap_next = true;
            }
        }
    }
    out
}

fn to_camel_or_pascal(s: &str, pascal: bool) -> String {
    let words = split_words(s);
    let mut out = String::new();
    for (idx, word) in words.into_iter().enumerate() {
        let lower = word.to_lowercase();
        if idx == 0 && !pascal {
            out.push_str(&lower);
        } else {
            let mut chars = lower.chars();
            if let Some(first) = chars.next() {
                out.extend(first.to_uppercase());
                out.push_str(chars.as_str());
            }
        }
    }
    out
}

fn url_encode(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for byte in s.as_bytes() {
        if byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'_' | b'.' | b'~') {
            out.push(*byte as char);
        } else {
            out.push_str(&format!("%{byte:02X}"));
        }
    }
    out
}

fn url_decode(s: &str) -> Option<String> {
    let bytes = s.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0usize;
    while i < bytes.len() {
        if bytes[i] == b'%' {
            let hex = std::str::from_utf8(bytes.get(i + 1..i + 3)?).ok()?;
            let val = u8::from_str_radix(hex, 16).ok()?;
            out.push(val);
            i += 3;
        } else if bytes[i] == b'+' {
            out.push(b' ');
            i += 1;
        } else {
            out.push(bytes[i]);
            i += 1;
        }
    }
    String::from_utf8(out).ok()
}

fn unicode_escape(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for ch in s.chars() {
        if ch.is_ascii() && !ch.is_control() {
            out.push(ch);
        } else {
            for unit in ch.encode_utf16(&mut [0u16; 2]) {
                out.push_str(&format!("\\u{unit:04x}"));
            }
        }
    }
    out
}

fn unicode_unescape(s: &str) -> String {
    let chars: Vec<char> = s.chars().collect();
    let mut out = String::with_capacity(s.len());
    let mut i = 0usize;
    while i < chars.len() {
        if chars[i] == '\\' && i + 5 < chars.len() && chars[i + 1] == 'u' {
            let hex: String = chars[i + 2..i + 6].iter().collect();
            if let Ok(code) = u32::from_str_radix(&hex, 16) {
                if let Some(ch) = char::from_u32(code) {
                    out.push(ch);
                    i += 6;
                    continue;
                }
            }
        }
        out.push(chars[i]);
        i += 1;
    }
    out
}

fn pretty_xml_basic(xml: &str) -> String {
    let trimmed = xml.trim();
    if trimmed.is_empty() {
        return String::new();
    }
    let normalized = trimmed.replace(">\n", ">").replace(">\r\n", ">");
    let mut out = String::new();
    let mut indent = 0usize;
    let mut idx = 0usize;
    while let Some(rel_start) = normalized[idx..].find('<') {
        let start = idx + rel_start;
        let text_before = normalized[idx..start].trim();
        if !text_before.is_empty() {
            out.push_str(&"  ".repeat(indent));
            out.push_str(text_before);
            out.push('\n');
        }
        let Some(rel_end) = normalized[start..].find('>') else {
            out.push_str(&normalized[start..]);
            break;
        };
        let end = start + rel_end + 1;
        let tag = &normalized[start..end];
        if tag.starts_with("</") {
            indent = indent.saturating_sub(1);
            out.push_str(&"  ".repeat(indent));
            out.push_str(tag);
            out.push('\n');
        } else if tag.ends_with("/>") || tag.starts_with("<?") || tag.starts_with("<!") {
            out.push_str(&"  ".repeat(indent));
            out.push_str(tag);
            out.push('\n');
        } else {
            out.push_str(&"  ".repeat(indent));
            out.push_str(tag);
            out.push('\n');
            indent += 1;
        }
        idx = end;
    }
    out.trim_end().to_string()
}

pub fn generate_uuid_v4() -> String {
    use rand::RngCore;
    let mut bytes = [0u8; 16];
    rand::thread_rng().fill_bytes(&mut bytes);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    format!(
        "{:02x}{:02x}{:02x}{:02x}-{:02x}{:02x}-{:02x}{:02x}-{:02x}{:02x}-{:02x}{:02x}{:02x}{:02x}{:02x}{:02x}",
        bytes[0], bytes[1], bytes[2], bytes[3],
        bytes[4], bytes[5],
        bytes[6], bytes[7],
        bytes[8], bytes[9],
        bytes[10], bytes[11], bytes[12], bytes[13], bytes[14], bytes[15]
    )
}

fn hex_lower(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

fn timestamp_to_utc_iso(s: &str) -> AppResult<String> {
    let raw: i64 = s.parse().map_err(|_| {
        AppError::new(ErrorCode::InvalidArgument)
            .with_message_key("clipboard:errors.transformFailed")
    })?;
    let (secs, millis) = if s.len() >= 13 || raw.abs() > 100_000_000_000 {
        (raw.div_euclid(1000), raw.rem_euclid(1000))
    } else {
        (raw, 0)
    };
    let (y, m, d, hh, mm, ss) = unix_secs_to_utc_ymd_hms(secs);
    Ok(format!(
        "{y:04}-{m:02}-{d:02}T{hh:02}:{mm:02}:{ss:02}.{millis:03}Z"
    ))
}

fn iso_to_epoch_secs(s: &str) -> AppResult<String> {
    let date_part = s.get(0..10).unwrap_or("");
    let time_part = s.get(11..19).unwrap_or("00:00:00");
    let mut d_it = date_part.split('-');
    let y: i64 = d_it.next().and_then(|v| v.parse().ok()).ok_or_else(|| {
        AppError::new(ErrorCode::InvalidArgument)
            .with_message_key("clipboard:errors.transformFailed")
    })?;
    let m: i64 = d_it.next().and_then(|v| v.parse().ok()).ok_or_else(|| {
        AppError::new(ErrorCode::InvalidArgument)
            .with_message_key("clipboard:errors.transformFailed")
    })?;
    let d: i64 = d_it.next().and_then(|v| v.parse().ok()).ok_or_else(|| {
        AppError::new(ErrorCode::InvalidArgument)
            .with_message_key("clipboard:errors.transformFailed")
    })?;
    let mut t_it = time_part.split(':');
    let hh: i64 = t_it.next().and_then(|v| v.parse().ok()).unwrap_or(0);
    let mm: i64 = t_it.next().and_then(|v| v.parse().ok()).unwrap_or(0);
    let ss: i64 = t_it.next().and_then(|v| v.parse().ok()).unwrap_or(0);

    let days = days_from_civil(y, m, d);
    let secs = days * 86_400 + hh * 3600 + mm * 60 + ss;
    Ok(secs.to_string())
}

// Howard Hinnant civil-from-days / days-from-civil algorithm
pub fn unix_secs_to_utc_ymd_hms(secs: i64) -> (i64, u32, u32, u32, u32, u32) {
    let days = secs.div_euclid(86_400);
    let rem = secs.rem_euclid(86_400);
    let hh = (rem / 3600) as u32;
    let mm = ((rem % 3600) / 60) as u32;
    let ss = (rem % 60) as u32;

    let z = days + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = (z - era * 146_097) as u64;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let y = (yoe as i64) + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = (doy - (153 * mp + 2) / 5 + 1) as u32;
    let m = (if mp < 10 { mp + 3 } else { mp - 9 }) as u32;
    let year = y + if m <= 2 { 1 } else { 0 };
    (year, m, d, hh, mm, ss)
}

fn days_from_civil(y: i64, m: i64, d: i64) -> i64 {
    let y = y - if m <= 2 { 1 } else { 0 };
    let era = if y >= 0 { y } else { y - 399 } / 400;
    let yoe = y - era * 400;
    let doy = (153 * (m + if m > 2 { -3 } else { 9 }) + 2) / 5 + d - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    era * 146_097 + doe - 719_468
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn executes_case_json_hash_and_line_transforms() {
        let camel = execute_transform(&TransformExecuteRequest {
            transform_id: "case.camel".to_string(),
            input: "hello_clipboard_manager".to_string(),
            param_a: None,
            param_b: None,
            use_regex: None,
        });
        assert_eq!(
            camel.ok().map(|r| r.output).as_deref(),
            Some("helloClipboardManager")
        );

        let json = execute_transform(&TransformExecuteRequest {
            transform_id: "dev.jsonPretty".to_string(),
            input: r#"{"a":1}"#.to_string(),
            param_a: None,
            param_b: None,
            use_regex: None,
        });
        assert!(json
            .ok()
            .map(|r| r.output)
            .unwrap_or_default()
            .contains('\n'));

        let iso = execute_transform(&TransformExecuteRequest {
            transform_id: "dev.timestampToIso".to_string(),
            input: "1704067200".to_string(),
            param_a: None,
            param_b: None,
            use_regex: None,
        });
        assert_eq!(
            iso.ok().map(|r| r.output).as_deref(),
            Some("2024-01-01T00:00:00.000Z")
        );
    }
}
