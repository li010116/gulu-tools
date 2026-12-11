/// Detects the current Windows user UI locale as a BCP-47 tag (e.g. `zh-CN`, `zh-TW`, `en-US`)
/// using the documented Win32 `GetUserDefaultLocaleName` API from `kernel32.dll`.
#[cfg(target_os = "windows")]
pub fn detect_windows_user_locale() -> Option<String> {
    const LOCALE_NAME_MAX_LENGTH: usize = 85;

    #[link(name = "kernel32")]
    extern "system" {
        fn GetUserDefaultLocaleName(lp_locale_name: *mut u16, cch_locale_name: i32) -> i32;
    }

    let mut buffer = [0u16; LOCALE_NAME_MAX_LENGTH];
    // SAFETY: `buffer` is valid for `LOCALE_NAME_MAX_LENGTH` UTF-16 code units and owned exclusively here.
    let written = unsafe { GetUserDefaultLocaleName(buffer.as_mut_ptr(), buffer.len() as i32) };
    if written <= 1 {
        return None;
    }

    let len = usize::try_from(written - 1).ok()?;
    let slice = buffer.get(..len)?;
    let tag = String::from_utf16(slice).ok()?;
    let trimmed = tag.trim();
    if trimmed.is_empty() {
        None
    } else {
        Some(trimmed.to_string())
    }
}

#[cfg(not(target_os = "windows"))]
pub fn detect_windows_user_locale() -> Option<String> {
    std::env::var("LC_ALL")
        .or_else(|_| std::env::var("LANG"))
        .ok()
        .and_then(|raw| {
            let primary = raw.split('.').next()?.trim();
            if primary.is_empty() || primary.eq_ignore_ascii_case("C") {
                None
            } else {
                Some(primary.replace('_', "-"))
            }
        })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn returns_non_empty_locale_tag_when_available() {
        if let Some(locale) = detect_windows_user_locale() {
            assert!(!locale.trim().is_empty());
        }
    }
}
