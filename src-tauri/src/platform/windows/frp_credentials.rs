use std::collections::HashMap;
use std::path::Path;
use std::sync::Mutex;

use serde::{Deserialize, Serialize};

use crate::core::error::{AppError, AppResult, ErrorCode};

const CRED_TARGET_PREFIX: &str = "DesktopTools/frp/";

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum CredentialKind {
    AuthToken,
    OidcClientSecret,
    ProxySecretKey,
    VisitorSecretKey,
    AdminPassword,
    HttpBasicPassword,
    HttpProxyPassword,
    GroupKey,
    PrivateKeyPassphrase,
    DashboardPassword,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum CredentialStorageBackend {
    WindowsCredentialManager,
    ServiceVaultDpapiMachine,
    MemoryFallback,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CredentialMetadataDto {
    pub id: String,
    pub label: String,
    pub kind: CredentialKind,
    pub backend: CredentialStorageBackend,
    pub target_name: String,
    pub has_secret: bool,
    pub created_at_ms: i64,
    pub updated_at_ms: i64,
}

pub fn validate_credential_id(id: &str) -> AppResult<()> {
    let valid = !id.is_empty()
        && id.len() <= 96
        && id
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_');
    if !valid {
        return Err(AppError::new(ErrorCode::InvalidArgument)
            .with_message_key("frp:errors.invalidCredentialId"));
    }
    Ok(())
}

pub fn credential_target_name(id: &str) -> String {
    format!("{CRED_TARGET_PREFIX}{id}")
}

#[cfg(target_os = "windows")]
mod win_cred {
    use super::*;
    use std::ffi::OsStr;
    use std::os::windows::ffi::OsStrExt;
    use std::ptr;

    use windows_sys::Win32::Foundation::{GetLastError, ERROR_NOT_FOUND, HLOCAL};
    use windows_sys::Win32::Security::Credentials::{
        CredDeleteW, CredFree, CredReadW, CredWriteW, CREDENTIALW, CRED_PERSIST_LOCAL_MACHINE,
        CRED_TYPE_GENERIC,
    };
    use windows_sys::Win32::Security::Cryptography::{
        CryptProtectData, CryptUnprotectData, CRYPTPROTECT_LOCAL_MACHINE,
        CRYPTPROTECT_UI_FORBIDDEN, CRYPT_INTEGER_BLOB,
    };

    #[link(name = "kernel32")]
    extern "system" {
        fn LocalFree(hmem: HLOCAL) -> HLOCAL;
    }

    fn to_wide_null(s: &str) -> Vec<u16> {
        OsStr::new(s)
            .encode_wide()
            .chain(std::iter::once(0))
            .collect()
    }

    pub fn write_secret(target: &str, user: &str, secret: &str) -> AppResult<()> {
        let mut target_w = to_wide_null(target);
        let mut user_w = to_wide_null(user);
        let mut blob_bytes = secret.as_bytes().to_vec();
        let blob_len = u32::try_from(blob_bytes.len()).map_err(|_| {
            AppError::new(ErrorCode::InvalidArgument).with_message_key("frp:errors.secretTooLarge")
        })?;

        let cred = CREDENTIALW {
            Flags: 0,
            Type: CRED_TYPE_GENERIC,
            TargetName: target_w.as_mut_ptr(),
            Comment: ptr::null_mut(),
            LastWritten: Default::default(),
            CredentialBlobSize: blob_len,
            CredentialBlob: if blob_bytes.is_empty() {
                ptr::null_mut()
            } else {
                blob_bytes.as_mut_ptr()
            },
            Persist: CRED_PERSIST_LOCAL_MACHINE,
            AttributeCount: 0,
            Attributes: ptr::null_mut(),
            TargetAlias: ptr::null_mut(),
            UserName: user_w.as_mut_ptr(),
        };

        // Safety: all pointers in `cred` stay valid for the synchronous CredWriteW call.
        let ok = unsafe { CredWriteW(&cred, 0) };
        // Best-effort zeroize temporary byte buffer on stack/heap.
        blob_bytes.fill(0);
        if ok == 0 {
            return Err(AppError::new(ErrorCode::StorageError)
                .with_message_key("frp:errors.credentialWriteFailed"));
        }
        Ok(())
    }

    pub fn read_secret(target: &str) -> AppResult<Option<String>> {
        let target_w = to_wide_null(target);
        let mut cred_ptr: *mut CREDENTIALW = ptr::null_mut();
        // Safety: `cred_ptr` receives an OS-allocated credential released via `CredFree`.
        let ok = unsafe { CredReadW(target_w.as_ptr(), CRED_TYPE_GENERIC, 0, &mut cred_ptr) };
        if ok == 0 {
            // Safety: reads thread-local Win32 error code immediately after CredReadW.
            let err = unsafe { GetLastError() };
            if err == ERROR_NOT_FOUND {
                return Ok(None);
            }
            return Err(AppError::new(ErrorCode::StorageError)
                .with_message_key("frp:errors.credentialReadFailed"));
        }

        if cred_ptr.is_null() {
            return Ok(None);
        }

        // Safety: non-null `cred_ptr` is initialized by Windows until `CredFree`.
        let secret = unsafe {
            let cred = &*cred_ptr;
            if cred.CredentialBlob.is_null() || cred.CredentialBlobSize == 0 {
                String::new()
            } else {
                let slice = std::slice::from_raw_parts(
                    cred.CredentialBlob,
                    cred.CredentialBlobSize as usize,
                );
                String::from_utf8_lossy(slice).into_owned()
            }
        };
        // Safety: `cred_ptr` was allocated by `CredReadW`.
        unsafe { CredFree(cred_ptr as *const core::ffi::c_void) };
        Ok(Some(secret))
    }

    pub fn delete_secret(target: &str) -> AppResult<()> {
        let target_w = to_wide_null(target);
        // Safety: `target_w` is NUL-terminated UTF-16.
        let ok = unsafe { CredDeleteW(target_w.as_ptr(), CRED_TYPE_GENERIC, 0) };
        if ok == 0 {
            // Safety: reads immediate Win32 error code.
            let err = unsafe { GetLastError() };
            if err != ERROR_NOT_FOUND {
                return Err(AppError::new(ErrorCode::StorageError)
                    .with_message_key("frp:errors.credentialDeleteFailed"));
            }
        }
        Ok(())
    }

    pub fn dpapi_protect_machine(plain: &[u8]) -> AppResult<Vec<u8>> {
        let mut in_copy = plain.to_vec();
        let in_blob = CRYPT_INTEGER_BLOB {
            cbData: u32::try_from(in_copy.len())
                .map_err(|_| AppError::new(ErrorCode::InvalidArgument))?,
            pbData: if in_copy.is_empty() {
                ptr::null_mut()
            } else {
                in_copy.as_mut_ptr()
            },
        };
        let mut out_blob = CRYPT_INTEGER_BLOB {
            cbData: 0,
            pbData: ptr::null_mut(),
        };
        // Safety: `in_blob` points to `in_copy`, `out_blob` is allocated by DPAPI and freed via `LocalFree`.
        let ok = unsafe {
            CryptProtectData(
                &in_blob,
                ptr::null(),
                ptr::null(),
                ptr::null_mut(),
                ptr::null(),
                CRYPTPROTECT_LOCAL_MACHINE | CRYPTPROTECT_UI_FORBIDDEN,
                &mut out_blob,
            )
        };
        in_copy.fill(0);
        if ok == 0 || out_blob.pbData.is_null() {
            return Err(AppError::new(ErrorCode::StorageError)
                .with_message_key("frp:errors.dpapiProtectFailed"));
        }
        // Safety: `out_blob` buffer is valid for `cbData` bytes until `LocalFree`.
        let out = unsafe { std::slice::from_raw_parts(out_blob.pbData, out_blob.cbData as usize) }
            .to_vec();
        // Safety: `out_blob.pbData` was allocated by `CryptProtectData`.
        unsafe {
            LocalFree(out_blob.pbData as HLOCAL);
        }
        Ok(out)
    }

    pub fn dpapi_unprotect_machine(cipher: &[u8]) -> AppResult<Vec<u8>> {
        let mut in_copy = cipher.to_vec();
        let in_blob = CRYPT_INTEGER_BLOB {
            cbData: u32::try_from(in_copy.len())
                .map_err(|_| AppError::new(ErrorCode::InvalidArgument))?,
            pbData: in_copy.as_mut_ptr(),
        };
        let mut out_blob = CRYPT_INTEGER_BLOB {
            cbData: 0,
            pbData: ptr::null_mut(),
        };
        // Safety: `in_blob` points to `in_copy`; `out_blob` is freed via `LocalFree`.
        let ok = unsafe {
            CryptUnprotectData(
                &in_blob,
                ptr::null_mut(),
                ptr::null(),
                ptr::null_mut(),
                ptr::null(),
                CRYPTPROTECT_UI_FORBIDDEN,
                &mut out_blob,
            )
        };
        if ok == 0 || out_blob.pbData.is_null() {
            return Err(AppError::new(ErrorCode::StorageError)
                .with_message_key("frp:errors.dpapiUnprotectFailed"));
        }
        // Safety: `out_blob` buffer is valid for `cbData` bytes until `LocalFree`.
        let out = unsafe { std::slice::from_raw_parts(out_blob.pbData, out_blob.cbData as usize) }
            .to_vec();
        // Safety: `out_blob.pbData` was allocated by `CryptUnprotectData`.
        unsafe {
            LocalFree(out_blob.pbData as HLOCAL);
        }
        Ok(out)
    }
}

#[cfg(target_os = "windows")]
pub(crate) use win_cred::{
    delete_secret as delete_windows_credential, read_secret as read_windows_credential,
    write_secret as write_windows_credential,
};

#[derive(Debug, Default)]
pub struct CredentialStoreState {
    #[cfg_attr(target_os = "windows", allow(dead_code))]
    memory_fallback: Mutex<HashMap<String, String>>,
}

impl CredentialStoreState {
    pub fn store_secret(&self, cred_id: &str, secret: &str) -> AppResult<CredentialStorageBackend> {
        validate_credential_id(cred_id)?;
        let target = credential_target_name(cred_id);
        #[cfg(target_os = "windows")]
        {
            win_cred::write_secret(&target, "desktop-tools-frp", secret)?;
            Ok(CredentialStorageBackend::WindowsCredentialManager)
        }
        #[cfg(not(target_os = "windows"))]
        {
            if let Ok(mut guard) = self.memory_fallback.lock() {
                guard.insert(target, secret.to_string());
            }
            Ok(CredentialStorageBackend::MemoryFallback)
        }
    }

    pub fn read_secret(&self, cred_id: &str) -> AppResult<Option<String>> {
        validate_credential_id(cred_id)?;
        let target = credential_target_name(cred_id);
        #[cfg(target_os = "windows")]
        {
            win_cred::read_secret(&target)
        }
        #[cfg(not(target_os = "windows"))]
        {
            Ok(self
                .memory_fallback
                .lock()
                .ok()
                .and_then(|g| g.get(&target).cloned()))
        }
    }

    pub fn delete_secret(&self, cred_id: &str) -> AppResult<()> {
        validate_credential_id(cred_id)?;
        let target = credential_target_name(cred_id);
        #[cfg(target_os = "windows")]
        {
            win_cred::delete_secret(&target)
        }
        #[cfg(not(target_os = "windows"))]
        {
            if let Ok(mut guard) = self.memory_fallback.lock() {
                guard.remove(&target);
            }
            Ok(())
        }
    }

    pub fn has_secret(&self, cred_id: &str) -> bool {
        self.read_secret(cred_id)
            .ok()
            .flatten()
            .is_some_and(|v| !v.is_empty())
    }
}

/// Writes an ACL-protected DPAPI LocalMachine secret payload for Windows Service execution.
/// Interactive user Windows Credential Manager entries are NOT shared with `NT AUTHORITY\LocalService`.
pub fn write_service_vault_secret(path: &Path, plain_json: &[u8]) -> AppResult<()> {
    #[cfg(target_os = "windows")]
    {
        let protected = win_cred::dpapi_protect_machine(plain_json)?;
        std::fs::write(path, protected).map_err(|e| AppError::internal().with_source(e))?;
        Ok(())
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (path, plain_json);
        Err(AppError::new(ErrorCode::NotSupported))
    }
}

pub fn read_service_vault_secret(path: &Path) -> AppResult<Vec<u8>> {
    #[cfg(target_os = "windows")]
    {
        let bytes = std::fs::read(path).map_err(|e| AppError::internal().with_source(e))?;
        win_cred::dpapi_unprotect_machine(&bytes)
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = path;
        Err(AppError::new(ErrorCode::NotSupported))
    }
}

/// Applies strict owner/user-only NTFS DACL on runtime secrets/config directories or files.
/// On Windows grants full access to SYSTEM, Administrators, and the current user SID (`SY`, `BA`, current user),
/// stripping inherited permissions so low-privilege or other accounts cannot read or tamper with them.
pub fn restrict_path_to_current_user(path: &Path) -> AppResult<()> {
    #[cfg(target_os = "windows")]
    {
        apply_sddl_dacl(path, "D:P(A;OICI;FA;;;SY)(A;OICI;FA;;;BA)(A;OICI;FA;;;OW)")
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = path;
        Ok(())
    }
}

/// Protects a `%ProgramData%\DesktopTools\frp-services\<id>` directory:
/// SYSTEM (`SY`) & Built-in Administrators (`BA`) get Full Control;
/// `LOCAL SERVICE` (`LS`) gets Read & Execute (`GRGX`) on binaries/configs;
/// Non-admin `Users` have NO write access.
pub fn protect_service_directory(path: &Path, allow_local_service_write: bool) -> AppResult<()> {
    #[cfg(target_os = "windows")]
    {
        let sddl = if allow_local_service_write {
            "D:P(A;OICI;FA;;;SY)(A;OICI;FA;;;BA)(A;OICI;FRFWFX;;;LS)"
        } else {
            "D:P(A;OICI;FA;;;SY)(A;OICI;FA;;;BA)(A;OICI;FRFX;;;LS)"
        };
        apply_sddl_dacl(path, sddl)
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (path, allow_local_service_write);
        Ok(())
    }
}

#[cfg(target_os = "windows")]
fn apply_sddl_dacl(path: &Path, sddl: &str) -> AppResult<()> {
    use std::ffi::OsStr;
    use std::os::windows::ffi::OsStrExt;
    use std::ptr;
    use windows_sys::Win32::Foundation::{LocalFree, HLOCAL};
    use windows_sys::Win32::Security::Authorization::{
        ConvertStringSecurityDescriptorToSecurityDescriptorW, SetNamedSecurityInfoW,
        SDDL_REVISION_1, SE_FILE_OBJECT,
    };
    use windows_sys::Win32::Security::{
        GetSecurityDescriptorDacl, DACL_SECURITY_INFORMATION, PROTECTED_DACL_SECURITY_INFORMATION,
        PSECURITY_DESCRIPTOR,
    };

    let sddl_w: Vec<u16> = OsStr::new(sddl)
        .encode_wide()
        .chain(std::iter::once(0))
        .collect();
    let path_w: Vec<u16> = path
        .as_os_str()
        .encode_wide()
        .chain(std::iter::once(0))
        .collect();

    let mut sd: PSECURITY_DESCRIPTOR = ptr::null_mut();
    // Safety: `sd` is allocated by Windows and released via `LocalFree`.
    let conv_ok = unsafe {
        ConvertStringSecurityDescriptorToSecurityDescriptorW(
            sddl_w.as_ptr(),
            SDDL_REVISION_1,
            &mut sd,
            ptr::null_mut(),
        )
    };
    if conv_ok == 0 || sd.is_null() {
        return Err(AppError::new(ErrorCode::PermissionDenied)
            .with_message_key("frp:errors.aclApplyFailed"));
    }

    let mut dacl_present = 0i32;
    let mut dacl_defaulted = 0i32;
    let mut dacl_ptr = ptr::null_mut();
    // Safety: `sd` is a valid security descriptor created above.
    let got_dacl = unsafe {
        GetSecurityDescriptorDacl(sd, &mut dacl_present, &mut dacl_ptr, &mut dacl_defaulted)
    };

    let status = if got_dacl != 0 && dacl_present != 0 {
        // Safety: `path_w` is NUL-terminated and `dacl_ptr` lives inside `sd`.
        unsafe {
            SetNamedSecurityInfoW(
                path_w.as_ptr(),
                SE_FILE_OBJECT,
                DACL_SECURITY_INFORMATION | PROTECTED_DACL_SECURITY_INFORMATION,
                ptr::null_mut(),
                ptr::null_mut(),
                dacl_ptr,
                ptr::null_mut(),
            )
        }
    } else {
        1
    };

    // Safety: `sd` was allocated by `ConvertStringSecurityDescriptorToSecurityDescriptorW`.
    unsafe {
        LocalFree(sd as HLOCAL);
    }

    if status != 0 {
        return Err(AppError::new(ErrorCode::PermissionDenied)
            .with_message_key("frp:errors.aclApplyFailed"));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validates_credential_identifiers_strictly() {
        assert!(validate_credential_id("srv_prod_token-1").is_ok());
        assert!(validate_credential_id("").is_err());
        assert!(validate_credential_id("../escape").is_err());
        assert!(validate_credential_id("bad space").is_err());
    }
}
