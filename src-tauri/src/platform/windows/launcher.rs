use crate::core::error::{AppError, AppResult, ErrorCode};
use std::path::{Path, PathBuf};
use windows::Win32::{System::Com::*, UI::Shell::*};

pub fn local_drive(letter: u8) -> bool {
    use windows_sys::Win32::Storage::FileSystem::GetDriveTypeW;
    let root = [letter as u16, b':' as u16, b'\\' as u16, 0];
    // Removable, fixed, optical and RAM disks only.
    matches!(unsafe { GetDriveTypeW(root.as_ptr()) }, 2 | 3 | 5 | 6)
}
pub fn local_drives() -> Vec<String> {
    // SAFETY: no input buffer or handles. Only expose mounted local volumes.
    let mask = unsafe { windows_sys::Win32::Storage::FileSystem::GetLogicalDrives() };
    (b'A'..=b'Z')
        .filter(|&c| mask & (1 << (c - b'A')) != 0 && local_drive(c))
        .map(|c| format!("{}:\\", char::from(c)))
        .collect()
}

pub fn roots() -> Vec<(PathBuf, bool)> {
    let mut paths = Vec::new();
    // Known folders follow redirected profiles, including OneDrive Desktop.
    unsafe {
        for (id, app) in [
            (FOLDERID_Programs, true),
            (FOLDERID_CommonPrograms, true),
            (FOLDERID_Desktop, false),
            (FOLDERID_PublicDesktop, false),
        ] {
            if let Ok(p) = SHGetKnownFolderPath(&id, KF_FLAG_DEFAULT, None) {
                if let Ok(s) = p.to_string() {
                    paths.push((s.into(), app))
                }
                CoTaskMemFree(Some(p.0.cast()));
            }
        }
    }
    paths
}
mod receipt;
pub use receipt::{protect_reference, read_reference};
mod search;
pub use search::search_files;
struct Apartment;
impl Drop for Apartment {
    fn drop(&mut self) {
        unsafe { CoUninitialize() }
    }
}
pub fn packaged() -> Vec<(String, String)> {
    let mut out = Vec::new();
    // Only enumerate on the index worker. Release Shell strings and COM before leaving it.
    unsafe {
        if CoInitializeEx(None, COINIT_APARTMENTTHREADED).is_err() {
            return out;
        }
        let _com = Apartment;
        let Ok(folder): Result<IShellItem, _> =
            SHGetKnownFolderItem(&FOLDERID_AppsFolder, KF_FLAG_DEFAULT, None)
        else {
            return out;
        };
        let Ok(list): Result<IEnumShellItems, _> = folder.BindToHandler(None, &BHID_EnumItems)
        else {
            return out;
        };
        let mut batch = [None];
        while list.Next(&mut batch, None).is_ok() {
            let Some(item) = batch[0].take() else { break };
            let get = |kind| {
                let s = item.GetDisplayName(kind).ok()?;
                let result = s.to_string().ok();
                CoTaskMemFree(Some(s.0.cast()));
                result
            };
            if let (Some(name), Some(id)) =
                (get(SIGDN_NORMALDISPLAY), get(SIGDN_PARENTRELATIVEPARSING))
            {
                if id.contains('!') && !id.contains(['\\', '/']) {
                    out.push((name, format!(r"shell:AppsFolder\{id}")));
                }
            }
        }
    }
    out
}

pub const SETTINGS: &[&str] = &[
    "display",
    "sound",
    "bluetooth",
    "network-wifi",
    "network",
    "network-proxy",
    "powersleep",
    "startupapps",
    "appsfeatures",
    "windowsupdate",
    "defaultapps",
    "mousetouchpad",
    "easeofaccess-keyboard",
    "personalization",
    "taskmgr",
    "control",
];
pub fn system(id: &str) -> AppResult<()> {
    if !SETTINGS.contains(&id) {
        return Err(AppError::new(ErrorCode::InvalidArgument));
    }
    if matches!(id, "taskmgr" | "control") {
        return shell(&system_exe(id)?, "open");
    }
    shell(&format!("ms-settings:{id}"), "open")
}
fn system_exe(name: &str) -> AppResult<String> {
    let mut buf = [0; 512];
    let n = unsafe {
        windows_sys::Win32::System::SystemInformation::GetSystemDirectoryW(buf.as_mut_ptr(), 512)
    } as usize;
    if n == 0 || n >= 512 {
        return Err(AppError::internal());
    }
    Ok(format!(
        r"{}\{name}.exe",
        String::from_utf16_lossy(&buf[..n])
    ))
}
pub fn act(path: &str, op: &str) -> AppResult<()> {
    let p = Path::new(path);
    match op {
        "open" => shell(path, "open"),
        "admin"
            if ["exe", "lnk"]
                .iter()
                .any(|e| p.extension().is_some_and(|s| s.eq_ignore_ascii_case(e))) =>
        {
            shell(path, "runas")
        }
        "properties" => shell(path, "properties"),
        "openWith" if p.is_file() => shell(path, "openas"),
        "reveal" => {
            let exe = PathBuf::from(system_exe("explorer")?).with_file_name("explorer.exe");
            let explorer = exe
                .parent()
                .and_then(Path::parent)
                .ok_or_else(AppError::internal)?
                .join("explorer.exe");
            std::process::Command::new(explorer)
                .arg("/select,")
                .arg(path)
                .spawn()
                .map(|_| ())
                .map_err(|_| AppError::internal())
        }
        "terminal" if p.is_dir() => std::process::Command::new(system_exe("cmd")?)
            .arg("/d")
            .current_dir(p)
            .spawn()
            .map(|_| ())
            .map_err(|_| AppError::internal()),
        _ => Err(AppError::new(ErrorCode::InvalidArgument)),
    }
}
pub fn shell(target: &str, verb: &str) -> AppResult<()> {
    use windows_sys::Win32::UI::Shell::{
        ShellExecuteExW, SEE_MASK_FLAG_NO_UI, SEE_MASK_INVOKEIDLIST, SHELLEXECUTEINFOW,
    };
    if target.contains('\0') {
        return Err(AppError::new(ErrorCode::InvalidArgument));
    }
    let wide = |s: &str| s.encode_utf16().chain([0]).collect::<Vec<_>>();
    let file = wide(target);
    let verb = wide(verb);
    // Both null-terminated buffers outlive this synchronous Shell call. Never pass arguments.
    unsafe {
        let _com = CoInitializeEx(None, COINIT_APARTMENTTHREADED)
            .is_ok()
            .then(|| Apartment);
        let mut info = SHELLEXECUTEINFOW {
            cbSize: std::mem::size_of::<SHELLEXECUTEINFOW>() as u32,
            lpVerb: verb.as_ptr(),
            lpFile: file.as_ptr(),
            nShow: 1,
            fMask: SEE_MASK_INVOKEIDLIST | SEE_MASK_FLAG_NO_UI,
            ..Default::default()
        };
        if ShellExecuteExW(&mut info) == 0 {
            return Err(AppError::new(
                match std::io::Error::last_os_error().raw_os_error() {
                    Some(1223) => ErrorCode::Cancelled,
                    Some(5) => ErrorCode::PermissionDenied,
                    Some(2 | 3) => ErrorCode::NotFound,
                    _ => ErrorCode::NotSupported,
                },
            ));
        }
    }
    Ok(())
}

pub fn registered() -> Vec<PathBuf> {
    use std::ptr::{null, null_mut};
    use windows_sys::Win32::System::Registry::*;
    let mut paths = Vec::new();
    let branch: Vec<_> = r"Software\Microsoft\Windows\CurrentVersion\App Paths"
        .encode_utf16()
        .chain([0])
        .collect();
    // Read only the default value for each App Paths entry. Never use its command line.
    unsafe {
        for hive in [HKEY_LOCAL_MACHINE, HKEY_CURRENT_USER] {
            let mut key = null_mut();
            if RegOpenKeyExW(hive, branch.as_ptr(), 0, KEY_READ, &mut key) != 0 {
                continue;
            }
            for i in 0..4096 {
                let mut name = [0u16; 260];
                let mut len = name.len() as u32;
                if RegEnumKeyExW(
                    key,
                    i,
                    name.as_mut_ptr(),
                    &mut len,
                    null(),
                    null_mut(),
                    null_mut(),
                    null_mut(),
                ) != 0
                {
                    break;
                }
                let mut value = [0u16; 4096];
                let mut bytes = std::mem::size_of_val(&value) as u32;
                if RegGetValueW(
                    key,
                    name.as_ptr(),
                    null(),
                    RRF_RT_REG_SZ | RRF_RT_REG_EXPAND_SZ,
                    null_mut(),
                    value.as_mut_ptr().cast(),
                    &mut bytes,
                ) == 0
                {
                    let s =
                        String::from_utf16_lossy(&value[..(bytes as usize / 2).saturating_sub(1)]);
                    let p = s.trim_matches('"');
                    if p.as_bytes().get(1) == Some(&b':')
                        && p.to_lowercase().ends_with(".exe")
                        && Path::new(p).is_absolute()
                    {
                        paths.push(PathBuf::from(p))
                    }
                }
            }
            RegCloseKey(key);
        }
    }
    paths
}
