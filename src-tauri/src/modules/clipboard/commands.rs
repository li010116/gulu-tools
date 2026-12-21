use std::collections::HashMap;
use std::path::PathBuf;

use tauri::{AppHandle, State, WebviewWindow};

use crate::core::error::{AppError, AppResult, ErrorCode};
use crate::core::window::{CLIPBOARD_WINDOW_LABEL, MAIN_WINDOW_LABEL};
use crate::modules::clipboard::models::{
    ClipboardItemDetailDto, ClipboardItemSummaryDto, ClipboardListQuery, ClipboardListResponse,
    ClipboardSettingsDto, ClipboardStatsDto, ClipboardStatusDto, CollectionDto,
    ExportClipboardRequest, ImportCommitRequest, ImportCommitResponse, ImportPreviewResponse,
    PasteActionMode, PasteQueueEntryDto, SaveCollectionRequest, SaveSnippetRequest, SnippetDto,
    TagDto, TransformExecuteRequest, TransformExecuteResponse, TransformSpecDto,
};
use crate::modules::clipboard::service::ClipboardModuleState;
use crate::platform::windows::clipboard::types::PasteDeliveryOutcome;
use crate::platform::windows::dialog::{
    pick_open_file_multi_dialog, pick_save_file_dialog, pick_save_file_multi_dialog,
};

fn ensure_clipboard_ipc_caller(window: &WebviewWindow) -> AppResult<()> {
    let label = window.label();
    if label == MAIN_WINDOW_LABEL || label == CLIPBOARD_WINDOW_LABEL {
        Ok(())
    } else {
        Err(AppError::new(ErrorCode::PermissionDenied))
    }
}

#[tauri::command]
pub fn clipboard_get_status(
    window: WebviewWindow,
    state: State<'_, ClipboardModuleState>,
) -> AppResult<ClipboardStatusDto> {
    ensure_clipboard_ipc_caller(&window)?;
    state.get_status()
}

#[tauri::command]
pub fn clipboard_get_settings(
    window: WebviewWindow,
    state: State<'_, ClipboardModuleState>,
) -> AppResult<ClipboardSettingsDto> {
    ensure_clipboard_ipc_caller(&window)?;
    state.get_settings()
}

#[tauri::command]
pub fn clipboard_update_settings(
    app: AppHandle,
    window: WebviewWindow,
    state: State<'_, ClipboardModuleState>,
    settings: ClipboardSettingsDto,
) -> AppResult<ClipboardSettingsDto> {
    ensure_clipboard_ipc_caller(&window)?;
    state.update_settings(&app, settings)
}

#[tauri::command]
pub fn clipboard_set_paused(
    window: WebviewWindow,
    state: State<'_, ClipboardModuleState>,
    paused: bool,
    privacy_minutes: Option<u32>,
) -> AppResult<ClipboardStatusDto> {
    ensure_clipboard_ipc_caller(&window)?;
    state.set_monitoring_paused(paused, privacy_minutes)
}

#[tauri::command]
pub fn clipboard_list_items(
    app: AppHandle,
    window: WebviewWindow,
    state: State<'_, ClipboardModuleState>,
    query: ClipboardListQuery,
) -> AppResult<ClipboardListResponse> {
    ensure_clipboard_ipc_caller(&window)?;
    state.list_items(&app, query)
}

#[tauri::command]
pub fn clipboard_get_item_detail(
    window: WebviewWindow,
    state: State<'_, ClipboardModuleState>,
    id: String,
    reveal_sensitive: Option<bool>,
) -> AppResult<ClipboardItemDetailDto> {
    ensure_clipboard_ipc_caller(&window)?;
    state.get_item_detail(&id, reveal_sensitive.unwrap_or(false))
}

#[tauri::command]
pub fn clipboard_create_manual_item(
    window: WebviewWindow,
    state: State<'_, ClipboardModuleState>,
    text: String,
) -> AppResult<ClipboardItemSummaryDto> {
    ensure_clipboard_ipc_caller(&window)?;
    state.create_manual_item(&text)
}

#[tauri::command]
pub fn clipboard_paste_item(
    app: AppHandle,
    window: WebviewWindow,
    state: State<'_, ClipboardModuleState>,
    id: String,
    action_mode: PasteActionMode,
    restore_previous_override: Option<bool>,
) -> AppResult<PasteDeliveryOutcome> {
    ensure_clipboard_ipc_caller(&window)?;
    state.paste_item(&app, &id, action_mode, restore_previous_override)
}

#[tauri::command]
pub fn clipboard_paste_raw_text(
    app: AppHandle,
    window: WebviewWindow,
    state: State<'_, ClipboardModuleState>,
    text: String,
    action_mode: PasteActionMode,
) -> AppResult<PasteDeliveryOutcome> {
    ensure_clipboard_ipc_caller(&window)?;
    state.paste_raw_text(&app, &text, action_mode)
}

#[tauri::command]
pub fn clipboard_merge_and_paste(
    app: AppHandle,
    window: WebviewWindow,
    state: State<'_, ClipboardModuleState>,
    ids: Vec<String>,
    separator: String,
    action_mode: PasteActionMode,
) -> AppResult<PasteDeliveryOutcome> {
    ensure_clipboard_ipc_caller(&window)?;
    state.merge_and_paste(&app, &ids, &separator, action_mode)
}

#[tauri::command]
pub fn clipboard_update_flags(
    window: WebviewWindow,
    state: State<'_, ClipboardModuleState>,
    ids: Vec<String>,
    is_favorite: Option<bool>,
    is_pinned: Option<bool>,
    update_collection: Option<bool>,
    collection_id: Option<String>,
) -> AppResult<()> {
    ensure_clipboard_ipc_caller(&window)?;
    state.update_flags(
        ids,
        is_favorite,
        is_pinned,
        update_collection.unwrap_or(false),
        collection_id,
    )
}

#[tauri::command]
pub fn clipboard_update_tags_and_notes(
    window: WebviewWindow,
    state: State<'_, ClipboardModuleState>,
    id: String,
    tags: Option<Vec<String>>,
    notes: Option<String>,
) -> AppResult<ClipboardItemDetailDto> {
    ensure_clipboard_ipc_caller(&window)?;
    state.update_tags_and_notes(id, tags, notes)
}

#[tauri::command]
pub fn clipboard_edit_item_text(
    window: WebviewWindow,
    state: State<'_, ClipboardModuleState>,
    id: Option<String>,
    new_text: String,
    save_as_new: bool,
) -> AppResult<ClipboardItemSummaryDto> {
    ensure_clipboard_ipc_caller(&window)?;
    state.edit_item_text(id, new_text, save_as_new)
}

#[tauri::command]
pub fn clipboard_soft_delete_items(
    window: WebviewWindow,
    state: State<'_, ClipboardModuleState>,
    ids: Vec<String>,
) -> AppResult<()> {
    ensure_clipboard_ipc_caller(&window)?;
    state.soft_delete_items(ids)
}

#[tauri::command]
pub fn clipboard_restore_items(
    window: WebviewWindow,
    state: State<'_, ClipboardModuleState>,
    ids: Vec<String>,
) -> AppResult<()> {
    ensure_clipboard_ipc_caller(&window)?;
    state.restore_items(ids)
}

#[tauri::command]
pub fn clipboard_permanent_delete_items(
    window: WebviewWindow,
    state: State<'_, ClipboardModuleState>,
    ids: Vec<String>,
) -> AppResult<()> {
    ensure_clipboard_ipc_caller(&window)?;
    state.permanent_delete_items(ids)
}

#[tauri::command]
pub fn clipboard_empty_trash(
    window: WebviewWindow,
    state: State<'_, ClipboardModuleState>,
) -> AppResult<usize> {
    ensure_clipboard_ipc_caller(&window)?;
    state.empty_trash()
}

#[tauri::command]
pub fn clipboard_clear_all_history(
    window: WebviewWindow,
    state: State<'_, ClipboardModuleState>,
    keep_favorites_and_collections: bool,
) -> AppResult<usize> {
    ensure_clipboard_ipc_caller(&window)?;
    state.clear_all_history(keep_favorites_and_collections)
}

#[tauri::command]
pub fn clipboard_list_collections(
    window: WebviewWindow,
    state: State<'_, ClipboardModuleState>,
) -> AppResult<Vec<CollectionDto>> {
    ensure_clipboard_ipc_caller(&window)?;
    state.list_collections()
}

#[tauri::command]
pub fn clipboard_save_collection(
    window: WebviewWindow,
    state: State<'_, ClipboardModuleState>,
    request: SaveCollectionRequest,
) -> AppResult<CollectionDto> {
    ensure_clipboard_ipc_caller(&window)?;
    state.save_collection(request)
}

#[tauri::command]
pub fn clipboard_delete_collection(
    window: WebviewWindow,
    state: State<'_, ClipboardModuleState>,
    id: String,
    delete_items: bool,
) -> AppResult<()> {
    ensure_clipboard_ipc_caller(&window)?;
    state.delete_collection(id, delete_items)
}

#[tauri::command]
pub fn clipboard_list_tags(
    window: WebviewWindow,
    state: State<'_, ClipboardModuleState>,
) -> AppResult<Vec<TagDto>> {
    ensure_clipboard_ipc_caller(&window)?;
    state.list_tags()
}

#[tauri::command]
pub fn clipboard_list_snippets(
    window: WebviewWindow,
    state: State<'_, ClipboardModuleState>,
) -> AppResult<Vec<SnippetDto>> {
    ensure_clipboard_ipc_caller(&window)?;
    state.list_snippets()
}

#[tauri::command]
pub fn clipboard_save_snippet(
    window: WebviewWindow,
    state: State<'_, ClipboardModuleState>,
    request: SaveSnippetRequest,
) -> AppResult<SnippetDto> {
    ensure_clipboard_ipc_caller(&window)?;
    state.save_snippet(request)
}

#[tauri::command]
pub fn clipboard_delete_snippet(
    window: WebviewWindow,
    state: State<'_, ClipboardModuleState>,
    id: String,
) -> AppResult<()> {
    ensure_clipboard_ipc_caller(&window)?;
    state.delete_snippet(id)
}

#[tauri::command]
pub fn clipboard_render_and_paste_snippet(
    app: AppHandle,
    window: WebviewWindow,
    state: State<'_, ClipboardModuleState>,
    snippet_id: String,
    vars: HashMap<String, String>,
    action_mode: PasteActionMode,
) -> AppResult<PasteDeliveryOutcome> {
    ensure_clipboard_ipc_caller(&window)?;
    state.render_and_paste_snippet(&app, &snippet_id, vars, action_mode)
}

#[tauri::command]
pub fn clipboard_list_transforms(
    window: WebviewWindow,
    state: State<'_, ClipboardModuleState>,
) -> AppResult<Vec<TransformSpecDto>> {
    ensure_clipboard_ipc_caller(&window)?;
    Ok(state.list_transforms())
}

#[tauri::command]
pub fn clipboard_execute_transform(
    window: WebviewWindow,
    state: State<'_, ClipboardModuleState>,
    request: TransformExecuteRequest,
) -> AppResult<TransformExecuteResponse> {
    ensure_clipboard_ipc_caller(&window)?;
    state.run_transform(&request)
}

#[tauri::command]
pub fn clipboard_convert_image(
    window: WebviewWindow,
    state: State<'_, ClipboardModuleState>,
    id: String,
    format: String,
    max_width: Option<u32>,
) -> AppResult<String> {
    ensure_clipboard_ipc_caller(&window)?;
    state.get_image_converted(&id, &format, max_width)
}

#[tauri::command]
pub fn clipboard_copy_resized_image(
    window: WebviewWindow,
    state: State<'_, ClipboardModuleState>,
    id: String,
    max_width: u32,
) -> AppResult<()> {
    ensure_clipboard_ipc_caller(&window)?;
    state.copy_resized_image(&id, max_width)
}

#[tauri::command]
pub fn clipboard_save_image_with_dialog(
    window: WebviewWindow,
    state: State<'_, ClipboardModuleState>,
    id: String,
    title: Option<String>,
) -> AppResult<Option<String>> {
    ensure_clipboard_ipc_caller(&window)?;
    let chosen = pick_save_file_dialog(
        title.as_deref().unwrap_or("Save Clipboard Image"),
        "clipboard-image.png",
        "PNG Image (*.png)",
        "png",
    );
    let Some(path) = chosen else {
        return Ok(None);
    };
    state.save_image_to_file(&id, &path)?;
    Ok(Some(path.to_string_lossy().to_string()))
}

#[tauri::command]
pub fn clipboard_open_file_location(
    window: WebviewWindow,
    state: State<'_, ClipboardModuleState>,
    path: String,
) -> AppResult<()> {
    ensure_clipboard_ipc_caller(&window)?;
    state.open_file_in_explorer(&path)
}

#[tauri::command]
pub fn clipboard_list_paste_queue(
    window: WebviewWindow,
    state: State<'_, ClipboardModuleState>,
) -> AppResult<Vec<PasteQueueEntryDto>> {
    ensure_clipboard_ipc_caller(&window)?;
    state.list_paste_queue()
}

#[tauri::command]
pub fn clipboard_set_paste_queue(
    window: WebviewWindow,
    state: State<'_, ClipboardModuleState>,
    ids: Vec<String>,
) -> AppResult<Vec<PasteQueueEntryDto>> {
    ensure_clipboard_ipc_caller(&window)?;
    state.set_paste_queue_from_items(ids)
}

#[tauri::command]
pub fn clipboard_set_paste_queue_texts(
    window: WebviewWindow,
    state: State<'_, ClipboardModuleState>,
    texts: Vec<String>,
) -> AppResult<Vec<PasteQueueEntryDto>> {
    ensure_clipboard_ipc_caller(&window)?;
    state.set_paste_queue_from_texts(texts)
}

#[tauri::command]
pub fn clipboard_advance_paste_queue(
    app: AppHandle,
    window: WebviewWindow,
    state: State<'_, ClipboardModuleState>,
    action_mode: PasteActionMode,
) -> AppResult<Option<PasteDeliveryOutcome>> {
    ensure_clipboard_ipc_caller(&window)?;
    state.advance_paste_queue(&app, action_mode)
}

#[tauri::command]
pub fn clipboard_clear_paste_queue(
    window: WebviewWindow,
    state: State<'_, ClipboardModuleState>,
) -> AppResult<()> {
    ensure_clipboard_ipc_caller(&window)?;
    state.clear_paste_queue()
}

#[tauri::command]
pub fn clipboard_get_stats(
    window: WebviewWindow,
    state: State<'_, ClipboardModuleState>,
) -> AppResult<ClipboardStatsDto> {
    ensure_clipboard_ipc_caller(&window)?;
    state.stats_summary()
}

#[tauri::command]
pub fn clipboard_export_with_dialog(
    window: WebviewWindow,
    state: State<'_, ClipboardModuleState>,
    request: ExportClipboardRequest,
    title: Option<String>,
) -> AppResult<Option<usize>> {
    ensure_clipboard_ipc_caller(&window)?;
    let (default_name, ext) = match request.format.as_str() {
        "txt" => ("clipboard-export.txt", "txt"),
        "csv" => ("clipboard-export.csv", "csv"),
        "zip" => ("clipboard-backup.zip", "zip"),
        "encrypted" => ("clipboard-backup.dtclip", "dtclip"),
        _ => ("clipboard-backup.json", "json"),
    };
    let dest_path = if let Some(ref p) = request.target_path {
        PathBuf::from(p)
    } else {
        let Some(picked) = pick_save_file_multi_dialog(
            title.as_deref().unwrap_or("Export Clipboard Backup"),
            default_name,
            &[("Backup File", ext)],
            ext,
        ) else {
            return Ok(None);
        };
        picked
    };
    let count = state.export_history(&request, &dest_path)?;
    Ok(Some(count))
}

#[tauri::command]
pub fn clipboard_pick_and_preview_import(
    window: WebviewWindow,
    state: State<'_, ClipboardModuleState>,
    passphrase: Option<String>,
    title: Option<String>,
) -> AppResult<Option<(String, ImportPreviewResponse)>> {
    ensure_clipboard_ipc_caller(&window)?;
    let Some(path) = pick_open_file_multi_dialog(
        title.as_deref().unwrap_or("Select Clipboard Backup"),
        &[("Clipboard Backup", "*.json;*.zip;*.dtclip")],
        "json",
    ) else {
        return Ok(None);
    };
    let preview = state.preview_import(&path, passphrase.as_deref())?;
    Ok(Some((path.to_string_lossy().to_string(), preview)))
}

#[tauri::command]
pub fn clipboard_preview_import(
    window: WebviewWindow,
    state: State<'_, ClipboardModuleState>,
    path: String,
    passphrase: Option<String>,
) -> AppResult<ImportPreviewResponse> {
    ensure_clipboard_ipc_caller(&window)?;
    state.preview_import(&PathBuf::from(path), passphrase.as_deref())
}

#[tauri::command]
pub fn clipboard_commit_import(
    window: WebviewWindow,
    state: State<'_, ClipboardModuleState>,
    request: ImportCommitRequest,
) -> AppResult<ImportCommitResponse> {
    ensure_clipboard_ipc_caller(&window)?;
    state.commit_import(&request)
}

#[tauri::command]
pub fn clipboard_open_data_dir(
    window: WebviewWindow,
    state: State<'_, ClipboardModuleState>,
) -> AppResult<()> {
    ensure_clipboard_ipc_caller(&window)?;
    let dir = state.data_dir_path()?;
    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("explorer.exe")
            .arg(dir)
            .spawn()
            .map_err(|e| AppError::internal().with_source(e))?;
    }
    Ok(())
}
