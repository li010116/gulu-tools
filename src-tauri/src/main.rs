// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    if let Some(exit_code) =
        desktop_tools_lib::platform::windows::frp_service::maybe_handle_frp_service_cli()
    {
        std::process::exit(exit_code);
    }
    desktop_tools_lib::run();
}
