use serde::Serialize;

use crate::core::locale::SupportedLocale;

/// Localized strings strictly for Rust-owned native desktop chrome (window titles,
/// reserved tray/menu entries, and native notification summaries).
/// Full UI copy remains exclusively in frontend i18n JSON namespaces.
#[derive(Debug, Clone, Copy, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NativeChromeLabels {
    pub main_window_title: &'static str,
    pub theme_preview_window_title: &'static str,
    pub locale_preview_window_title: &'static str,
    pub tray_show_window: &'static str,
    pub tray_quit: &'static str,
    pub native_notification_ready: &'static str,
}

impl NativeChromeLabels {
    pub const fn for_locale(locale: SupportedLocale) -> Self {
        match locale {
            SupportedLocale::ZhCn => Self {
                main_window_title: "Desktop Tools",
                theme_preview_window_title: "Desktop Tools — 主题同步验证",
                locale_preview_window_title: "Desktop Tools — 跨窗口语言同步验证",
                tray_show_window: "显示主窗口",
                tray_quit: "退出",
                native_notification_ready: "Desktop Tools 已就绪",
            },
            SupportedLocale::ZhTw => Self {
                main_window_title: "Desktop Tools",
                theme_preview_window_title: "Desktop Tools — 主題同步驗證",
                locale_preview_window_title: "Desktop Tools — 跨視窗語言同步驗證",
                tray_show_window: "顯示主視窗",
                tray_quit: "結束",
                native_notification_ready: "Desktop Tools 已就緒",
            },
            SupportedLocale::EnUs => Self {
                main_window_title: "Desktop Tools",
                theme_preview_window_title: "Desktop Tools — Theme Sync Preview",
                locale_preview_window_title: "Desktop Tools — Language Sync Preview",
                tray_show_window: "Show Main Window",
                tray_quit: "Quit",
                native_notification_ready: "Desktop Tools is ready",
            },
        }
    }
}
