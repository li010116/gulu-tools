pub mod core;
pub mod modules;
pub mod platform;
pub mod storage;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    core::lifecycle::run();
}
