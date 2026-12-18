use std::path::Path;

use crate::modules::clipboard::models::ContentKind;

#[derive(Debug, Clone)]
pub struct ClassificationOutcome {
    pub kind: ContentKind,
    pub preview_text: String,
    pub search_hint: Option<String>,
    pub extra_metadata: serde_json::Value,
}

pub fn build_preview_text(raw: &str, max_chars: usize) -> String {
    let normalized = raw.replace("\r\n", "\n");
    let mut out = String::new();
    for (idx, ch) in normalized.chars().enumerate() {
        if idx >= max_chars {
            out.push('…');
            break;
        }
        out.push(ch);
    }
    out
}

pub fn classify_text_content(text: &str) -> ClassificationOutcome {
    let trimmed = text.trim();
    let preview_text = build_preview_text(text, 240);

    if trimmed.is_empty() {
        return ClassificationOutcome {
            kind: ContentKind::Text,
            preview_text,
            search_hint: None,
            extra_metadata: serde_json::json!({}),
        };
    }

    // 1. UUID
    if is_uuid(trimmed) {
        return ClassificationOutcome {
            kind: ContentKind::Uuid,
            preview_text,
            search_hint: Some("uuid".to_string()),
            extra_metadata: serde_json::json!({ "uuidVersion": trimmed.chars().nth(14) }),
        };
    }

    // 2. Color literals (#RGB, #RRGGBB, #RRGGBBAA, rgb(), rgba(), hsl(), hsla())
    if is_color_literal(trimmed) {
        return ClassificationOutcome {
            kind: ContentKind::Color,
            preview_text,
            search_hint: Some(trimmed.to_string()),
            extra_metadata: serde_json::json!({ "colorValue": trimmed }),
        };
    }

    // 3. URL
    if is_url(trimmed) {
        return ClassificationOutcome {
            kind: ContentKind::Url,
            preview_text,
            search_hint: extract_url_host(trimmed),
            extra_metadata: serde_json::json!({ "url": trimmed }),
        };
    }

    // 4. Email
    if is_email(trimmed) {
        return ClassificationOutcome {
            kind: ContentKind::Email,
            preview_text,
            search_hint: Some("email".to_string()),
            extra_metadata: serde_json::json!({}),
        };
    }

    // 5. IPv4 / IPv6
    if trimmed.parse::<std::net::Ipv4Addr>().is_ok() {
        return ClassificationOutcome {
            kind: ContentKind::Ipv4,
            preview_text,
            search_hint: Some("ipv4".to_string()),
            extra_metadata: serde_json::json!({}),
        };
    }
    if trimmed.contains(':') && trimmed.parse::<std::net::Ipv6Addr>().is_ok() {
        return ClassificationOutcome {
            kind: ContentKind::Ipv6,
            preview_text,
            search_hint: Some("ipv6".to_string()),
            extra_metadata: serde_json::json!({}),
        };
    }

    // 6. Phone number (strict single-line phone heuristic)
    if is_phone_number(trimmed) {
        return ClassificationOutcome {
            kind: ContentKind::Phone,
            preview_text,
            search_hint: Some("phone".to_string()),
            extra_metadata: serde_json::json!({}),
        };
    }

    // 7. Windows / POSIX File Path (single-line path)
    if is_file_path(trimmed) {
        let name = Path::new(trimmed)
            .file_name()
            .and_then(|n| n.to_str())
            .map(ToString::to_string);
        return ClassificationOutcome {
            kind: ContentKind::FilePath,
            preview_text,
            search_hint: name,
            extra_metadata: serde_json::json!({ "path": trimmed }),
        };
    }

    // 8. Pure Numbers & Unix Timestamps (10 or 13 digit epoch)
    if is_unix_timestamp(trimmed) {
        return ClassificationOutcome {
            kind: ContentKind::Timestamp,
            preview_text,
            search_hint: Some("timestamp".to_string()),
            extra_metadata: serde_json::json!({ "digits": trimmed.len() }),
        };
    }
    if is_plain_number(trimmed) {
        return ClassificationOutcome {
            kind: ContentKind::Number,
            preview_text,
            search_hint: None,
            extra_metadata: serde_json::json!({}),
        };
    }

    // 9. JSON
    if (trimmed.starts_with('{') || trimmed.starts_with('['))
        && serde_json::from_str::<serde_json::Value>(trimmed).is_ok()
    {
        return ClassificationOutcome {
            kind: ContentKind::Json,
            preview_text,
            search_hint: Some("json".to_string()),
            extra_metadata: serde_json::json!({ "validJson": true }),
        };
    }

    // 10. HTML vs XML
    if trimmed.starts_with('<') && trimmed.ends_with('>') {
        let lower = trimmed.to_ascii_lowercase();
        if lower.contains("<!doctype html")
            || lower.contains("<html")
            || lower.contains("<div")
            || lower.contains("<span")
            || lower.contains("<body")
            || lower.contains("<p>")
        {
            return ClassificationOutcome {
                kind: ContentKind::Html,
                preview_text,
                search_hint: Some("html".to_string()),
                extra_metadata: serde_json::json!({}),
            };
        }
        return ClassificationOutcome {
            kind: ContentKind::Xml,
            preview_text,
            search_hint: Some("xml".to_string()),
            extra_metadata: serde_json::json!({}),
        };
    }

    // 11. SQL
    if looks_like_sql(trimmed) {
        return ClassificationOutcome {
            kind: ContentKind::Sql,
            preview_text,
            search_hint: Some("sql".to_string()),
            extra_metadata: serde_json::json!({}),
        };
    }

    // 12. Shell / CLI command
    if looks_like_shell(trimmed) {
        return ClassificationOutcome {
            kind: ContentKind::Shell,
            preview_text,
            search_hint: Some("shell".to_string()),
            extra_metadata: serde_json::json!({}),
        };
    }

    // 13. TypeScript / JavaScript / Python / Java / CSS
    if looks_like_typescript(trimmed) {
        return ClassificationOutcome {
            kind: ContentKind::Typescript,
            preview_text,
            search_hint: Some("typescript".to_string()),
            extra_metadata: serde_json::json!({}),
        };
    }
    if looks_like_javascript(trimmed) {
        return ClassificationOutcome {
            kind: ContentKind::Javascript,
            preview_text,
            search_hint: Some("javascript".to_string()),
            extra_metadata: serde_json::json!({}),
        };
    }
    if looks_like_python(trimmed) {
        return ClassificationOutcome {
            kind: ContentKind::Python,
            preview_text,
            search_hint: Some("python".to_string()),
            extra_metadata: serde_json::json!({}),
        };
    }
    if looks_like_java(trimmed) {
        return ClassificationOutcome {
            kind: ContentKind::Java,
            preview_text,
            search_hint: Some("java".to_string()),
            extra_metadata: serde_json::json!({}),
        };
    }
    if looks_like_css(trimmed) {
        return ClassificationOutcome {
            kind: ContentKind::Css,
            preview_text,
            search_hint: Some("css".to_string()),
            extra_metadata: serde_json::json!({}),
        };
    }

    // 14. TOML & YAML (multi-line structural config)
    if trimmed.contains('\n') && looks_like_toml(trimmed) {
        return ClassificationOutcome {
            kind: ContentKind::Toml,
            preview_text,
            search_hint: Some("toml".to_string()),
            extra_metadata: serde_json::json!({}),
        };
    }
    if trimmed.contains('\n') && looks_like_yaml(trimmed) {
        return ClassificationOutcome {
            kind: ContentKind::Yaml,
            preview_text,
            search_hint: Some("yaml".to_string()),
            extra_metadata: serde_json::json!({}),
        };
    }

    // 15. Markdown
    if looks_like_markdown(trimmed) {
        return ClassificationOutcome {
            kind: ContentKind::Markdown,
            preview_text,
            search_hint: Some("markdown".to_string()),
            extra_metadata: serde_json::json!({}),
        };
    }

    // 16. Base64 payload (>= 16 chars, multiple of 4, decodable)
    if is_base64_blob(trimmed) {
        return ClassificationOutcome {
            kind: ContentKind::Base64,
            preview_text,
            search_hint: Some("base64".to_string()),
            extra_metadata: serde_json::json!({}),
        };
    }

    // 17. Long text vs Plain text
    let kind = if trimmed.chars().count() > 240 || trimmed.lines().count() >= 5 {
        ContentKind::LongText
    } else {
        ContentKind::Text
    };

    ClassificationOutcome {
        kind,
        preview_text,
        search_hint: None,
        extra_metadata: serde_json::json!({}),
    }
}

fn is_uuid(s: &str) -> bool {
    if s.len() != 36 {
        return false;
    }
    for (idx, b) in s.bytes().enumerate() {
        if matches!(idx, 8 | 13 | 18 | 23) {
            if b != b'-' {
                return false;
            }
        } else if !b.is_ascii_hexdigit() {
            return false;
        }
    }
    true
}

fn is_color_literal(s: &str) -> bool {
    if let Some(hex) = s.strip_prefix('#') {
        return matches!(hex.len(), 3 | 4 | 6 | 8) && hex.bytes().all(|b| b.is_ascii_hexdigit());
    }
    let lower = s.to_ascii_lowercase();
    (lower.starts_with("rgb(")
        || lower.starts_with("rgba(")
        || lower.starts_with("hsl(")
        || lower.starts_with("hsla(")
        || lower.starts_with("oklch("))
        && lower.ends_with(')')
        && s.len() <= 64
}

fn is_url(s: &str) -> bool {
    if s.contains(char::is_whitespace) {
        return false;
    }
    let lower = s.to_ascii_lowercase();
    (lower.starts_with("https://")
        || lower.starts_with("http://")
        || lower.starts_with("ws://")
        || lower.starts_with("wss://")
        || lower.starts_with("ftp://"))
        && s.len() > 10
}

fn extract_url_host(url: &str) -> Option<String> {
    let after_scheme = url.split_once("://")?.1;
    let host_port = after_scheme.split(['/', '?', '#']).next()?;
    let host = host_port.rsplit('@').next()?;
    if host.is_empty() {
        None
    } else {
        Some(host.to_string())
    }
}

fn is_email(s: &str) -> bool {
    if s.contains(char::is_whitespace) || s.len() > 254 {
        return false;
    }
    let Some((local, domain)) = s.split_once('@') else {
        return false;
    };
    !local.is_empty()
        && !domain.is_empty()
        && domain.contains('.')
        && !domain.starts_with('.')
        && !domain.ends_with('.')
        && !domain.contains('@')
}

fn is_phone_number(s: &str) -> bool {
    if s.contains('\n') || s.len() < 7 || s.len() > 22 {
        return false;
    }
    if !s
        .chars()
        .all(|c| c.is_ascii_digit() || matches!(c, '+' | '-' | ' ' | '(' | ')'))
    {
        return false;
    }
    let digits: usize = s.chars().filter(char::is_ascii_digit).count();
    (7..=15).contains(&digits) && (s.starts_with('+') || s.contains('-') || digits == 11)
}

fn is_file_path(s: &str) -> bool {
    if s.contains('\n') || s.len() < 3 || s.len() > 512 {
        return false;
    }
    let bytes = s.as_bytes();
    let is_win_drive = bytes.len() >= 3
        && bytes[0].is_ascii_alphabetic()
        && bytes[1] == b':'
        && (bytes[2] == b'\\' || bytes[2] == b'/');
    let is_unc = s.starts_with("\\\\") && s.len() > 4;
    let is_posix = (s.starts_with('/') || s.starts_with("~/")) && !s.starts_with("//");
    is_win_drive || is_unc || is_posix
}

fn is_unix_timestamp(s: &str) -> bool {
    if !s.bytes().all(|b| b.is_ascii_digit()) {
        return false;
    }
    if s.len() == 10 {
        if let Ok(val) = s.parse::<u64>() {
            return (1_000_000_000..=4_102_444_800).contains(&val);
        }
    } else if s.len() == 13 {
        if let Ok(val) = s.parse::<u64>() {
            return (1_000_000_000_000..=4_102_444_800_000).contains(&val);
        }
    }
    false
}

fn is_plain_number(s: &str) -> bool {
    if s.contains(char::is_whitespace) || s.len() > 48 {
        return false;
    }
    s.parse::<f64>().is_ok()
}

fn looks_like_sql(s: &str) -> bool {
    let upper = s.trim_start().to_ascii_uppercase();
    let starts_sql = upper.starts_with("SELECT ")
        || upper.starts_with("INSERT INTO ")
        || upper.starts_with("UPDATE ")
        || upper.starts_with("DELETE FROM ")
        || upper.starts_with("CREATE TABLE ")
        || upper.starts_with("ALTER TABLE ")
        || upper.starts_with("DROP TABLE ")
        || upper.starts_with("WITH ");
    starts_sql
        && (upper.contains(" FROM ")
            || upper.contains(" VALUES")
            || upper.contains(" SET ")
            || upper.contains(" TABLE "))
}

fn looks_like_shell(s: &str) -> bool {
    let first_line = s.lines().next().unwrap_or("").trim();
    if first_line.starts_with("#!/") {
        return true;
    }
    const PREFIXES: &[&str] = &[
        "git ",
        "pnpm ",
        "npm ",
        "yarn ",
        "cargo ",
        "docker ",
        "kubectl ",
        "curl ",
        "wget ",
        "powershell ",
        "pwsh ",
        "ssh ",
        "scp ",
        "tar ",
        "chmod ",
        "sudo ",
        "netstat ",
        "taskkill ",
        "winget ",
    ];
    PREFIXES.iter().any(|p| first_line.starts_with(p))
}

fn looks_like_typescript(s: &str) -> bool {
    (s.contains("interface ")
        || s.contains("type ")
        || s.contains(": string")
        || s.contains(": number"))
        && (s.contains("export ")
            || s.contains("const ")
            || s.contains("function ")
            || s.contains("=>"))
}

fn looks_like_javascript(s: &str) -> bool {
    (s.contains("const ") || s.contains("let ") || s.contains("function ") || s.contains("import "))
        && (s.contains("=>") || s.contains("export ") || s.contains("console.log("))
}

fn looks_like_python(s: &str) -> bool {
    (s.contains("def ") && s.contains("):"))
        || (s.contains("import ") && (s.contains("from ") || s.contains("print(")))
        || s.contains("if __name__ == ")
}

fn looks_like_java(s: &str) -> bool {
    (s.contains("public class ")
        || s.contains("private final ")
        || s.contains("System.out.println"))
        && s.contains(';')
}

fn looks_like_css(s: &str) -> bool {
    s.contains('{')
        && s.contains('}')
        && s.contains(':')
        && s.contains(';')
        && (s.contains("color:")
            || s.contains("display:")
            || s.contains("padding:")
            || s.contains("margin:")
            || s.contains("background")
            || s.contains("@media"))
}

fn looks_like_toml(s: &str) -> bool {
    let mut kv_lines = 0usize;
    for line in s.lines().take(20) {
        let t = line.trim();
        if t.is_empty() || t.starts_with('#') {
            continue;
        }
        if (t.starts_with('[') && t.ends_with(']')) || t.contains(" = ") {
            kv_lines += 1;
        }
    }
    kv_lines >= 2 && toml::from_str::<toml::Value>(s).is_ok()
}

fn looks_like_yaml(s: &str) -> bool {
    let mut yaml_lines = 0usize;
    for line in s.lines().take(20) {
        let t = line.trim();
        if t.is_empty() || t.starts_with('#') {
            continue;
        }
        if t.contains(": ") || t.ends_with(':') || t.starts_with("- ") {
            yaml_lines += 1;
        }
    }
    yaml_lines >= 2 && serde_yaml_ng::from_str::<serde_yaml_ng::Value>(s).is_ok()
}

fn looks_like_markdown(s: &str) -> bool {
    let lines: Vec<&str> = s.lines().take(12).collect();
    let heading = lines
        .iter()
        .any(|l| l.starts_with("# ") || l.starts_with("## "));
    let code_fence = s.contains("```");
    let link = s.contains("](") && s.contains('[');
    heading || code_fence || link
}

fn is_base64_blob(s: &str) -> bool {
    use base64::Engine;
    if s.len() < 16 || s.len() % 4 != 0 || s.contains(char::is_whitespace) {
        return false;
    }
    if !s
        .bytes()
        .all(|b| b.is_ascii_alphanumeric() || b == b'+' || b == b'/' || b == b'=')
    {
        return false;
    }
    base64::engine::general_purpose::STANDARD.decode(s).is_ok()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn classifies_common_developer_formats() {
        assert_eq!(
            classify_text_content(r#"{"name":"gulu","ok":true}"#).kind,
            ContentKind::Json
        );
        assert_eq!(
            classify_text_content("https://gofrp.org/zh-cn/docs/").kind,
            ContentKind::Url
        );
        assert_eq!(
            classify_text_content("550e8400-e29b-41d4-a716-446655440000").kind,
            ContentKind::Uuid
        );
        assert_eq!(classify_text_content("#2563EB").kind, ContentKind::Color);
        assert_eq!(
            classify_text_content("C:\\Windows\\System32\\cmd.exe").kind,
            ContentKind::FilePath
        );
        assert_eq!(
            classify_text_content("SELECT id, name FROM users WHERE active = 1;").kind,
            ContentKind::Sql
        );
        assert_eq!(
            classify_text_content("1734320000").kind,
            ContentKind::Timestamp
        );
    }
}
