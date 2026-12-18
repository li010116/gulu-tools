use aes_gcm::aead::{Aead, KeyInit};
use aes_gcm::{Aes256Gcm, Nonce};
use base64::{engine::general_purpose::STANDARD as BASE64, Engine};
use rand::RngCore;

use crate::core::error::{AppError, AppResult, ErrorCode};
use crate::modules::clipboard::models::SensitiveKind;

#[derive(Debug, Clone)]
pub struct SensitiveDetectionResult {
    pub is_sensitive: bool,
    pub kind: Option<SensitiveKind>,
    pub masked_preview: Option<String>,
}

pub fn mask_sensitive_preview(raw: &str, kind: SensitiveKind) -> String {
    let char_count = raw.chars().count();
    let prefix: String = raw.chars().take(4).collect();
    let suffix: String = if char_count > 8 {
        raw.chars()
            .rev()
            .take(4)
            .collect::<String>()
            .chars()
            .rev()
            .collect()
    } else {
        String::new()
    };
    let label = match kind {
        SensitiveKind::Password => "PASSWORD",
        SensitiveKind::ApiKey => "API_KEY",
        SensitiveKind::JwtOrBearer => "TOKEN",
        SensitiveKind::PrivateKey => "PRIVATE_KEY",
        SensitiveKind::BankCard => "BANK_CARD",
        SensitiveKind::IdCard => "ID_CARD",
        SensitiveKind::OtpCode => "OTP",
        SensitiveKind::ConnectionString => "CONN_STR",
        SensitiveKind::UrlCredential => "URL_CRED",
    };
    if suffix.is_empty() {
        format!("[{label} ••• ({char_count})]")
    } else {
        format!("[{label}] {prefix}••••{suffix}")
    }
}

pub fn detect_sensitive_content(text: &str) -> SensitiveDetectionResult {
    let trimmed = text.trim();
    if trimmed.is_empty() {
        return SensitiveDetectionResult {
            is_sensitive: false,
            kind: None,
            masked_preview: None,
        };
    }

    let kind = if looks_like_private_key(trimmed) {
        Some(SensitiveKind::PrivateKey)
    } else if looks_like_jwt_or_bearer(trimmed) {
        Some(SensitiveKind::JwtOrBearer)
    } else if looks_like_api_key(trimmed) {
        Some(SensitiveKind::ApiKey)
    } else if looks_like_connection_string(trimmed) {
        Some(SensitiveKind::ConnectionString)
    } else if looks_like_url_with_credentials(trimmed) {
        Some(SensitiveKind::UrlCredential)
    } else if looks_like_password_assignment(trimmed) {
        Some(SensitiveKind::Password)
    } else if looks_like_bank_card(trimmed) {
        Some(SensitiveKind::BankCard)
    } else if looks_like_cn_id_card(trimmed) {
        Some(SensitiveKind::IdCard)
    } else if looks_like_otp_hint(trimmed) {
        Some(SensitiveKind::OtpCode)
    } else {
        None
    };

    if let Some(k) = kind {
        return SensitiveDetectionResult {
            is_sensitive: true,
            kind: Some(k),
            masked_preview: Some(mask_sensitive_preview(trimmed, k)),
        };
    }

    SensitiveDetectionResult {
        is_sensitive: false,
        kind: None,
        masked_preview: None,
    }
}

fn looks_like_private_key(s: &str) -> bool {
    s.contains("-----BEGIN ")
        && (s.contains("PRIVATE KEY-----") || s.contains("OPENSSH PRIVATE KEY-----"))
}

fn looks_like_jwt_or_bearer(s: &str) -> bool {
    if s.to_ascii_lowercase().starts_with("bearer ") && s.len() > 24 {
        return true;
    }
    if s.starts_with("eyJ") && !s.contains(char::is_whitespace) {
        let parts: Vec<&str> = s.split('.').collect();
        if parts.len() == 3 && parts.iter().all(|p| p.len() >= 8) {
            return true;
        }
    }
    false
}

fn looks_like_api_key(s: &str) -> bool {
    if !s.contains(char::is_whitespace) && s.len() >= 20 {
        const PREFIXES: &[&str] = &[
            "sk-",
            "sk_live_",
            "sk_test_",
            "pk_live_",
            "ghp_",
            "gho_",
            "github_pat_",
            "glpat-",
            "AIza",
            "AKIA",
            "ASIA",
            "xoxb-",
            "xoxp-",
        ];
        if PREFIXES.iter().any(|p| s.starts_with(p)) {
            return true;
        }
    }
    let lower = s.to_ascii_lowercase();
    (lower.contains("api_key=")
        || lower.contains("apikey=")
        || lower.contains("access_token=")
        || lower.contains("refresh_token=")
        || lower.contains("secret_key="))
        && s.len() <= 512
}

fn looks_like_connection_string(s: &str) -> bool {
    let lower = s.to_ascii_lowercase();
    let has_proto = lower.starts_with("postgres://")
        || lower.starts_with("postgresql://")
        || lower.starts_with("mysql://")
        || lower.starts_with("mongodb://")
        || lower.starts_with("mongodb+srv://")
        || lower.starts_with("redis://")
        || lower.starts_with("amqp://")
        || lower.contains("password=")
        || lower.contains("pwd=");
    has_proto && (s.contains('@') || lower.contains("password=") || lower.contains("pwd="))
}

fn looks_like_url_with_credentials(s: &str) -> bool {
    let lower = s.to_ascii_lowercase();
    if !(lower.starts_with("https://") || lower.starts_with("http://"))
        || s.contains(char::is_whitespace)
    {
        return false;
    }
    if let Some(rest) = s.split_once("://").map(|x| x.1) {
        let authority = rest.split('/').next().unwrap_or("");
        if let Some((userinfo, _host)) = authority.split_once('@') {
            return userinfo.contains(':') && !userinfo.ends_with(':');
        }
    }
    false
}

fn looks_like_password_assignment(s: &str) -> bool {
    let lower = s.to_ascii_lowercase();
    if s.lines().count() > 8 {
        return false;
    }
    s.lines().any(|line| {
        let l = line.trim().to_ascii_lowercase();
        let has_key = l.starts_with("password")
            || l.starts_with("passwd")
            || l.starts_with("passphrase")
            || l.contains("密码:")
            || l.contains("密码：")
            || l.contains("password:")
            || l.contains("password=");
        has_key && l.len() >= 10 && !lower.contains("example")
    })
}

fn looks_like_bank_card(s: &str) -> bool {
    if s.contains('\n') || s.len() < 13 || s.len() > 25 {
        return false;
    }
    if !s
        .chars()
        .all(|c| c.is_ascii_digit() || c == ' ' || c == '-')
    {
        return false;
    }
    let digits: Vec<u32> = s
        .chars()
        .filter(char::is_ascii_digit)
        .filter_map(|c| c.to_digit(10))
        .collect();
    if !(13..=19).contains(&digits.len()) {
        return false;
    }
    // Luhn checksum validation
    let mut sum = 0u32;
    for (idx, d) in digits.iter().rev().enumerate() {
        let val = if idx % 2 == 1 {
            let doubled = d * 2;
            if doubled > 9 {
                doubled - 9
            } else {
                doubled
            }
        } else {
            *d
        };
        sum += val;
    }
    sum % 10 == 0
}

fn looks_like_cn_id_card(s: &str) -> bool {
    if s.len() != 18 {
        return false;
    }
    let bytes = s.as_bytes();
    if !bytes[..17].iter().all(|b| b.is_ascii_digit()) {
        return false;
    }
    let last = bytes[17].to_ascii_uppercase();
    if !(last.is_ascii_digit() || last == b'X') {
        return false;
    }
    const WEIGHTS: [u32; 17] = [7, 9, 10, 5, 8, 4, 2, 1, 6, 3, 7, 9, 10, 5, 8, 4, 2];
    const CHECKS: [u8; 11] = *b"10X98765432";
    let mut sum = 0u32;
    for i in 0..17 {
        sum += u32::from(bytes[i] - b'0') * WEIGHTS[i];
    }
    CHECKS[(sum % 11) as usize] == last
}

fn looks_like_otp_hint(s: &str) -> bool {
    if s.lines().count() > 3 || s.len() > 160 {
        return false;
    }
    let lower = s.to_ascii_lowercase();
    let mentions_otp = lower.contains("otp")
        || lower.contains("verification code")
        || s.contains("验证码")
        || s.contains("動態碼")
        || s.contains("动态码");
    if !mentions_otp {
        return false;
    }
    s.split(|c: char| !c.is_ascii_digit())
        .any(|tok| (4..=8).contains(&tok.len()))
}

pub fn matches_excluded_app(
    excluded_apps: &[String],
    process_name: Option<&str>,
    exe_path: Option<&str>,
) -> bool {
    if excluded_apps.is_empty() {
        return false;
    }
    let proc_lower = process_name.map(|s| s.trim().to_ascii_lowercase());
    let exe_lower = exe_path.map(|s| s.trim().to_ascii_lowercase());
    for entry in excluded_apps {
        let needle = entry.trim().to_ascii_lowercase();
        if needle.is_empty() {
            continue;
        }
        if let Some(ref p) = proc_lower {
            if *p == needle || p.trim_end_matches(".exe") == needle.trim_end_matches(".exe") {
                return true;
            }
        }
        if let Some(ref e) = exe_lower {
            if *e == needle || e.ends_with(&format!("\\{needle}")) {
                return true;
            }
        }
    }
    false
}

/// Manages the local 256-bit AES-GCM master key for encrypted sensitive clipboard items,
/// stored inside Windows Credential Manager (`DesktopTools/clipboard/vault-master-key`) with in-memory fallback for non-Windows tests.
pub struct ClipboardVaultCrypto {
    key: [u8; 32],
}

impl ClipboardVaultCrypto {
    pub fn load_or_create() -> Self {
        let key = load_or_create_master_key().unwrap_or_else(|_| {
            let mut k = [0u8; 32];
            rand::thread_rng().fill_bytes(&mut k);
            k
        });
        Self { key }
    }

    pub fn from_raw_key(key: [u8; 32]) -> Self {
        Self { key }
    }

    pub fn encrypt_text(&self, plaintext: &str) -> AppResult<String> {
        let cipher = Aes256Gcm::new_from_slice(&self.key)
            .map_err(|_| AppError::new(ErrorCode::InternalError))?;
        let mut nonce_bytes = [0u8; 12];
        rand::thread_rng().fill_bytes(&mut nonce_bytes);
        let nonce = Nonce::from_slice(&nonce_bytes);
        let ciphertext = cipher
            .encrypt(nonce, plaintext.as_bytes())
            .map_err(|_| AppError::new(ErrorCode::InternalError))?;
        let mut combined = Vec::with_capacity(12 + ciphertext.len());
        combined.extend_from_slice(&nonce_bytes);
        combined.extend_from_slice(&ciphertext);
        Ok(format!("enc:v1:{}", BASE64.encode(&combined)))
    }

    pub fn decrypt_text(&self, payload: &str) -> AppResult<String> {
        let Some(encoded) = payload.strip_prefix("enc:v1:") else {
            return Ok(payload.to_string());
        };
        let combined = BASE64
            .decode(encoded)
            .map_err(|_| AppError::new(ErrorCode::StorageError))?;
        if combined.len() <= 12 {
            return Err(AppError::new(ErrorCode::StorageError));
        }
        let (nonce_bytes, ciphertext) = combined.split_at(12);
        let cipher = Aes256Gcm::new_from_slice(&self.key)
            .map_err(|_| AppError::new(ErrorCode::InternalError))?;
        let nonce = Nonce::from_slice(nonce_bytes);
        let plain = cipher
            .decrypt(nonce, ciphertext)
            .map_err(|_| AppError::new(ErrorCode::PermissionDenied))?;
        String::from_utf8(plain).map_err(|_| AppError::new(ErrorCode::StorageError))
    }
}

#[cfg(target_os = "windows")]
fn load_or_create_master_key() -> AppResult<[u8; 32]> {
    use std::ffi::OsStr;
    use std::os::windows::ffi::OsStrExt;
    use std::ptr;

    use windows_sys::Win32::Foundation::{GetLastError, ERROR_NOT_FOUND};
    use windows_sys::Win32::Security::Credentials::{
        CredFree, CredReadW, CredWriteW, CREDENTIALW, CRED_PERSIST_LOCAL_MACHINE, CRED_TYPE_GENERIC,
    };

    const TARGET: &str = "DesktopTools/clipboard/vault-master-key";
    let wide_target: Vec<u16> = OsStr::new(TARGET)
        .encode_wide()
        .chain(std::iter::once(0))
        .collect();

    let mut cred_ptr: *mut CREDENTIALW = ptr::null_mut();
    // SAFETY: Reading generic credential from Windows Credential Manager.
    let ok = unsafe { CredReadW(wide_target.as_ptr(), CRED_TYPE_GENERIC, 0, &mut cred_ptr) };
    if ok != 0 && !cred_ptr.is_null() {
        // SAFETY: CredReadW succeeded; inspecting CredentialBlob before CredFree.
        let cred = unsafe { &*cred_ptr };
        let result = if cred.CredentialBlobSize == 32 && !cred.CredentialBlob.is_null() {
            // SAFETY: Blob pointer has 32 readable bytes.
            let slice = unsafe { std::slice::from_raw_parts(cred.CredentialBlob, 32) };
            let mut key = [0u8; 32];
            key.copy_from_slice(slice);
            Ok(key)
        } else {
            Err(AppError::new(ErrorCode::StorageError))
        };
        // SAFETY: Balanced with CredReadW.
        unsafe {
            CredFree(cred_ptr.cast());
        }
        if let Ok(key) = result {
            return Ok(key);
        }
    } else {
        let err = unsafe { GetLastError() };
        if err != ERROR_NOT_FOUND {
            crate::core::logging::log_event(
                crate::core::logging::LogLevel::Warn,
                "modules::clipboard::privacy",
                &format!("CredReadW returned win32={err}; creating fresh vault key"),
            );
        }
    }

    let mut key = [0u8; 32];
    rand::thread_rng().fill_bytes(&mut key);

    let cred = CREDENTIALW {
        Flags: 0,
        Type: CRED_TYPE_GENERIC,
        TargetName: wide_target.as_ptr() as *mut u16,
        Comment: ptr::null_mut(),
        LastWritten: unsafe { std::mem::zeroed() },
        CredentialBlobSize: 32,
        CredentialBlob: key.as_mut_ptr(),
        Persist: CRED_PERSIST_LOCAL_MACHINE,
        AttributeCount: 0,
        Attributes: ptr::null_mut(),
        TargetAlias: ptr::null_mut(),
        UserName: ptr::null_mut(),
    };
    // SAFETY: Writing 32-byte key to Windows Credential Manager.
    let wrote = unsafe { CredWriteW(&cred, 0) };
    if wrote == 0 {
        return Err(AppError::new(ErrorCode::StorageError));
    }
    Ok(key)
}

#[cfg(not(target_os = "windows"))]
fn load_or_create_master_key() -> AppResult<[u8; 32]> {
    let mut key = [0u8; 32];
    rand::thread_rng().fill_bytes(&mut key);
    Ok(key)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn detects_sensitive_patterns_and_masks() {
        let api = detect_sensitive_content("sk-proj-1234567890abcdef1234567890");
        assert!(api.is_sensitive);
        assert_eq!(api.kind, Some(SensitiveKind::ApiKey));
        assert!(api
            .masked_preview
            .as_deref()
            .unwrap_or("")
            .contains("API_KEY"));

        let db = detect_sensitive_content("postgres://admin:supersecret@db.local:5432/prod");
        assert!(db.is_sensitive);
        assert_eq!(db.kind, Some(SensitiveKind::ConnectionString));

        let normal = detect_sensitive_content("Hello clipboard manager");
        assert!(!normal.is_sensitive);
    }

    #[test]
    fn roundtrips_vault_encryption() {
        let crypto = ClipboardVaultCrypto::from_raw_key([7u8; 32]);
        let enc = crypto.encrypt_text("my-secret-token");
        assert!(enc.is_ok());
        if let Ok(cipher) = enc {
            assert!(cipher.starts_with("enc:v1:"));
            let dec = crypto.decrypt_text(&cipher);
            assert_eq!(dec.ok().as_deref(), Some("my-secret-token"));
        }
    }
}
