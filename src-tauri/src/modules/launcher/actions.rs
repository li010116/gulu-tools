use super::*;
use crate::platform::windows::{
    clipboard::{types::ClipboardWritePayload, win32_io::write_clipboard_payload},
    dialog,
};
use std::{
    fs,
    io::{Cursor, Read},
};

fn web(url: &str) -> AppResult<Value> {
    let parsed = reqwest::Url::parse(url).map_err(|_| invalid())?;
    if !matches!(parsed.scheme(), "http" | "https")
        || !parsed.username().is_empty()
        || parsed.password().is_some()
    {
        return Err(invalid());
    }
    native::shell(parsed.as_str(), "open")?;
    Ok(Value::Null)
}

fn preview(path: &Path, m: &fs::Metadata) -> AppResult<Value> {
    let stamp = |t: std::io::Result<std::time::SystemTime>| {
        t.ok()
            .and_then(|x| x.duration_since(std::time::UNIX_EPOCH).ok())
            .map(|x| x.as_millis() as u64)
    };
    let mut out =
        json!({"created":stamp(m.created()),"modified":stamp(m.modified()),"size":m.len()});
    if m.is_dir() {
        out["text"] = json!(fs::read_dir(path)
            .map_err(|_| denied())?
            .take(24)
            .flatten()
            .map(|d| d.file_name().to_string_lossy().into_owned())
            .collect::<Vec<_>>()
            .join("\n"));
        return Ok(out);
    }
    let ext = path
        .extension()
        .unwrap_or_default()
        .to_string_lossy()
        .to_lowercase();
    if m.len() <= 12 * 1024 * 1024
        && matches!(
            ext.as_str(),
            "png" | "bmp" | "gif" | "jpg" | "jpeg" | "webp"
        )
    {
        use base64::Engine;
        let reader = image::ImageReader::open(path).map_err(|_| denied())?;
        let (width, height) = reader.into_dimensions().map_err(|_| invalid())?;
        if u64::from(width) * u64::from(height) <= 24_000_000 {
            let image = image::open(path).map_err(|_| invalid())?;
            let mut buf = Cursor::new(Vec::new());
            image
                .thumbnail(512, 384)
                .write_to(&mut buf, image::ImageFormat::Png)
                .map_err(|_| invalid())?;
            out["image"] = json!(format!(
                "data:image/png;base64,{}",
                base64::engine::general_purpose::STANDARD.encode(buf.into_inner())
            ));
            out["dimensions"] = json!(format!("{width} × {height}"));
        }
    } else if matches!(
        ext.as_str(),
        "md" | "txt"
            | "log"
            | "ini"
            | "csv"
            | "rs"
            | "ts"
            | "tsx"
            | "js"
            | "jsx"
            | "py"
            | "json"
            | "yaml"
            | "yml"
            | "css"
            | "toml"
            | "html"
            | "xml"
            | "go"
            | "java"
            | "cpp"
            | "c"
            | "sql"
            | "sh"
            | "ps1"
            | "conf"
            | "config"
    ) {
        let mut buf = Vec::new();
        fs::File::open(path)
            .and_then(|f| f.take(32768).read_to_end(&mut buf))
            .map_err(|_| denied())?;
        if !buf.contains(&0) {
            if let Err(err) = std::str::from_utf8(&buf) {
                if err.error_len().is_some() {
                    return Ok(out);
                }
                buf.truncate(err.valid_up_to())
            }
            out["text"] = json!(String::from_utf8_lossy(&buf));
            out["truncated"] = json!(m.len() > buf.len() as u64);
        }
    }
    Ok(out)
}

pub fn perform(w: &WebviewWindow, op: &str, target: &str) -> AppResult<Value> {
    if target.len() > 65536 || target.contains('\0') {
        return Err(invalid());
    }
    let cfg = prefs(w.app_handle());
    match op {
        "locations" => {
            let mut folders: Vec<String> = native::roots()
                .into_iter()
                .filter_map(|(p, app)| (!app).then(|| p.to_string_lossy().into_owned()))
                .collect();
            folders.extend(
                strings(&cfg, "roots")
                    .chain(strings(&cfg, "apps"))
                    .map(String::from),
            );
            let indexed_roots: Vec<String> = index::roots(&cfg)
                .into_iter()
                .filter_map(|(p, app)| (!app).then(|| p.to_string_lossy().into_owned()))
                .collect();
            return Ok(json!({
                "drives": native::local_drives(),
                "folders": folders,
                "indexedRoots": indexed_roots,
                "exclusions": index::exclusions(&cfg),
            }));
        }
        "validateArea" => {
            area::validate(target, &index::exclusions(&cfg))?;
            return Ok(Value::Null);
        }
        "areaStatus" => return w.state::<Index>().areas[area::slot(w)].status(),
        "filePick" | "folderPick" if w.label() == "main" => {
            return Ok(json!(if op == "folderPick" {
                dialog::pick_folder_dialog(target)
            } else {
                dialog::pick_open_file_multi_dialog(target, &[("*.*", "*.*")], "")
            }))
        }
        "web" => return web(target),
        "system" => {
            native::system(target)?;
            return Ok(Value::Null);
        }
        "copy" => {
            copy(Some(target.into()), vec![])?;
            return Ok(Value::Null);
        }
        _ => (),
    }
    let lower = target.replace('/', "\\").to_lowercase();
    let known = w
        .state::<Index>()
        .data
        .read()
        .map_err(|_| AppError::internal())?
        .entries
        .get(lower.as_str())
        .is_some_and(|n| n.entry.target == target);
    let source = external::allowed(w, &cfg, target)?;
    if !known
        && source.is_none()
        && !cfg["custom"]
            .as_array()
            .into_iter()
            .flatten()
            .any(|c| c["enabled"] == true && c["target"] == target && c["type"] == "path")
    {
        return Err(denied());
    }
    if known && target.starts_with("shell:AppsFolder\\") {
        if op == "open" {
            native::act(target, op)?;
        } else if op == "icon" {
            return Ok(json!(w
                .state::<ProcessIconCacheState>()
                .resolve_icon(target)));
        } else {
            return Err(invalid());
        }
        return Ok(Value::Null);
    }
    if !index::local(target) {
        return Err(invalid());
    }
    let p = Path::new(target);
    let m = p.symlink_metadata().map_err(|e| {
        if e.kind() == std::io::ErrorKind::NotFound {
            AppError::new(ErrorCode::NotFound)
        } else {
            denied()
        }
    })?;
    use std::os::windows::fs::MetadataExt;
    if m.file_attributes() & 0x400 != 0
        || p.ancestors().skip(1).any(|dir| {
            dir.symlink_metadata()
                .map_or(true, |meta| meta.file_attributes() & 0x400 != 0)
        })
    {
        return Err(denied());
    }
    match op {
        "remember" => {
            return Ok(json!(external::reference(
                target,
                source.ok_or_else(denied)?
            )?))
        }
        "preview" if cfg["preview"] != false => return preview(p, &m),
        "icon" => {
            return Ok(json!(w
                .state::<ProcessIconCacheState>()
                .resolve_icon(target)))
        }
        "copyFile" => copy(None, vec![target.into()])?,
        "admin" if !known => return Err(denied()),
        _ => native::act(target, op)?,
    }
    Ok(Value::Null)
}

fn copy(plain_text: Option<String>, file_paths: Vec<String>) -> AppResult<()> {
    write_clipboard_payload(&ClipboardWritePayload {
        plain_text,
        file_paths,
        internal_marker: "desktop-tools.launcher".into(),
        mark_sensitive_privacy: false,
        html_raw: None,
        rtf_raw: None,
        png_bytes: None,
    })
    .map(|_| ())
}
