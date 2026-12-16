mod clipboard_win;
mod desk_fs;
mod file_ops;
mod persistence;
mod shell_menu_win;
mod shell_ops;
mod thumbnails;
mod window_win;

use directories::UserDirs;
use file_ops::{TransferRecord, TransferResult};
use persistence::AppSettings;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use shell_menu_win::ShellMenuSnapshotDto;
use std::path::PathBuf;
use tauri::{AppHandle, Manager, WebviewWindow, WindowEvent};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DeskSnapshotDto {
    pub desk_id: String,
    pub root_path: String,
    pub label: String,
    pub entries: Vec<desk_fs::FileEntryDto>,
    pub metadata: Option<Value>,
}

fn resolve_desk_root() -> Result<PathBuf, String> {
    let settings = persistence::load_settings().unwrap_or_default();
    if let Some(custom) = settings.custom_desk_path {
        let p = PathBuf::from(custom);
        if p.is_dir() {
            return Ok(p);
        }
    }
    UserDirs::new()
        .and_then(|u| u.desktop_dir().map(|p| p.to_path_buf()))
        .ok_or_else(|| "Could not locate user Desktop directory".to_string())
}

fn register_hotkey(app: &AppHandle, hotkey: Option<&str>) -> Result<(), String> {
    let manager = app.global_shortcut();
    let _ = manager.unregister_all();
    let Some(shortcut_str) = hotkey.map(str::trim).filter(|s| !s.is_empty()) else {
        return Ok(());
    };

    manager
        .on_shortcut(shortcut_str, |app_handle, _shortcut, event| {
            if event.state() == ShortcutState::Pressed {
                if let Some(win) = app_handle.get_webview_window("main") {
                    window_win::toggle_desk_window(&win);
                }
            }
        })
        .map_err(|e| format!("Could not register global hotkey \"{shortcut_str}\": {e}"))?;
    Ok(())
}

#[tauri::command]
fn load_default_desk() -> Result<DeskSnapshotDto, String> {
    let root = resolve_desk_root()?;
    let desk_id = persistence::desk_id_for_path(&root);
    let entries = desk_fs::scan_desk_directory(&root)?;
    let meta_path = persistence::desk_metadata_path(&desk_id)?;
    let metadata = persistence::read_json_optional::<Value>(&meta_path)?;

    Ok(DeskSnapshotDto {
        desk_id,
        root_path: root.to_string_lossy().to_string(),
        label: "Desk".to_string(),
        entries,
        metadata,
    })
}

#[tauri::command]
fn scan_folder(relative_path: String) -> Result<Vec<desk_fs::FileEntryDto>, String> {
    let root = resolve_desk_root()?;
    desk_fs::scan_subfolder(&root, &relative_path)
}

#[tauri::command]
fn save_desk_metadata(desk_id: String, metadata: Value) -> Result<(), String> {
    let path = persistence::desk_metadata_path(&desk_id)?;
    persistence::write_json_atomic(&path, &metadata)
}

#[tauri::command]
fn load_custom_themes() -> Result<Value, String> {
    let path = persistence::custom_themes_path()?;
    Ok(persistence::read_json_optional::<Value>(&path)?.unwrap_or_else(|| Value::Array(vec![])))
}

#[tauri::command]
fn save_custom_themes(themes: Value) -> Result<(), String> {
    let path = persistence::custom_themes_path()?;
    persistence::write_json_atomic(&path, &themes)
}

#[tauri::command]
fn load_settings() -> Result<AppSettings, String> {
    persistence::load_settings()
}

#[tauri::command]
fn save_settings(app: AppHandle, settings: AppSettings) -> Result<(), String> {
    register_hotkey(&app, settings.global_hotkey.as_deref())?;
    let mut merged = settings;
    if merged.window_bounds.is_none() {
        if let Ok(existing) = persistence::load_settings() {
            merged.window_bounds = existing.window_bounds;
        }
    }
    persistence::save_settings(&merged)
}

#[tauri::command]
fn open_entry(relative_path: String, is_folder: bool) -> Result<String, String> {
    let root = resolve_desk_root()?;
    let path = desk_fs::safe_child_path(&root, &relative_path)?;
    shell_ops::open_entry_external(&path, is_folder)
}

#[tauri::command]
fn reveal_in_explorer(relative_path: String) -> Result<String, String> {
    let root = resolve_desk_root()?;
    let path = desk_fs::safe_child_path(&root, &relative_path)?;
    shell_ops::reveal_in_explorer(&path)
}

#[tauri::command]
fn open_folder_path(folder_path: String) -> Result<String, String> {
    shell_ops::open_folder_path(&PathBuf::from(folder_path))
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RenameResultDto {
    pub file_name: String,
    pub relative_path: String,
    pub new_id: String,
}

#[tauri::command]
fn rename_entry(relative_path: String, new_name: String) -> Result<RenameResultDto, String> {
    let root = resolve_desk_root()?;
    let (file_name, new_relative_path) =
        file_ops::rename_desk_entry(&root, &relative_path, &new_name)?;
    let new_id = desk_fs::entry_id_for_relative_path(&new_relative_path);
    Ok(RenameResultDto {
        file_name,
        relative_path: new_relative_path,
        new_id,
    })
}

#[tauri::command]
fn read_file_base64(relative_path: String) -> Result<String, String> {
    let root = resolve_desk_root()?;
    desk_fs::read_file_as_base64(&root, &relative_path)
}

#[tauri::command]
fn create_note(initial_text: String) -> Result<desk_fs::FileEntryDto, String> {
    let root = resolve_desk_root()?;
    desk_fs::create_note_file(&root, &initial_text)
}

#[tauri::command]
fn update_note(relative_path: String, content: String) -> Result<(), String> {
    let root = resolve_desk_root()?;
    desk_fs::update_note_file(&root, &relative_path, &content)
}

#[tauri::command]
fn move_stack_to_subfolder(stack_name: String, file_names: Vec<String>) -> Result<String, String> {
    let root = resolve_desk_root()?;
    desk_fs::move_files_to_subfolder(&root, &stack_name, &file_names)
}

#[tauri::command]
fn move_file_to_folder(file_name: String, folder_name: String) -> Result<String, String> {
    let root = resolve_desk_root()?;
    desk_fs::move_single_file_to_folder(&root, &file_name, &folder_name)
}

/// Async cross-volume move/copy to ANY destination (OneDrive, Google Drive G:\, WSL \\wsl.localhost\, etc.).
#[tauri::command]
async fn transfer_to_destination(
    relative_paths: Vec<String>,
    dest_path: String,
    mode: String,
    as_subfolder: Option<String>,
) -> Result<TransferResult, String> {
    let root = resolve_desk_root()?;
    let mut sources = Vec::with_capacity(relative_paths.len());
    for rel in &relative_paths {
        sources.push(desk_fs::safe_child_path(&root, rel)?);
    }
    let dest = PathBuf::from(dest_path);

    tauri::async_runtime::spawn_blocking(move || {
        file_ops::transfer_items_to_folder(&sources, &dest, &mode, as_subfolder.as_deref())
    })
    .await
    .map_err(|e| format!("Transfer task failed: {e}"))?
}

/// Async import (drag-in from Explorer or Ctrl+V paste) from external paths onto the Desk.
#[tauri::command]
async fn import_external_paths(
    source_paths: Vec<String>,
    mode: String,
) -> Result<TransferResult, String> {
    let root = resolve_desk_root()?;
    let sources: Vec<PathBuf> = source_paths.into_iter().map(PathBuf::from).collect();
    tauri::async_runtime::spawn_blocking(move || {
        file_ops::transfer_items_to_folder(&sources, &root, &mode, None)
    })
    .await
    .map_err(|e| format!("Import task failed: {e}"))?
}

#[tauri::command]
async fn undo_file_transfer(records: Vec<TransferRecord>) -> Result<usize, String> {
    tauri::async_runtime::spawn_blocking(move || file_ops::undo_move_records(&records))
        .await
        .map_err(|e| format!("Undo task failed: {e}"))?
}

#[tauri::command]
fn clipboard_set_files(relative_paths: Vec<String>, cut: bool) -> Result<(), String> {
    let root = resolve_desk_root()?;
    let mut abs_paths = Vec::with_capacity(relative_paths.len());
    for rel in &relative_paths {
        abs_paths.push(desk_fs::safe_child_path(&root, rel)?);
    }
    clipboard_win::write_files_to_clipboard(&abs_paths, cut)
}

#[tauri::command]
async fn clipboard_paste_files() -> Result<TransferResult, String> {
    let root = resolve_desk_root()?;
    let clip = clipboard_win::read_files_from_clipboard()?;
    if clip.paths.is_empty() {
        return Err("No files on Windows clipboard to paste".to_string());
    }
    let sources: Vec<PathBuf> = clip.paths.into_iter().map(PathBuf::from).collect();
    let mode = if clip.mode == "cut" { "move" } else { "copy" }.to_string();

    tauri::async_runtime::spawn_blocking(move || {
        file_ops::transfer_items_to_folder(&sources, &root, &mode, None)
    })
    .await
    .map_err(|e| format!("Paste task failed: {e}"))?
}

#[cfg(windows)]
fn extract_raw_hwnd(window: &WebviewWindow) -> isize {
    window.hwnd().map(|h| h.0 as isize).unwrap_or(0)
}

#[cfg(not(windows))]
fn extract_raw_hwnd(_window: &WebviewWindow) -> isize {
    0
}

#[tauri::command]
async fn query_shell_menu(
    window: WebviewWindow,
    relative_paths: Vec<String>,
) -> Result<ShellMenuSnapshotDto, String> {
    let root = resolve_desk_root()?;
    // Validate paths stay inside Desk root before passing to Windows Shell
    for rel in &relative_paths {
        let _ = desk_fs::safe_child_path(&root, rel)?;
    }
    let owner_hwnd = extract_raw_hwnd(&window);
    tauri::async_runtime::spawn_blocking(move || {
        shell_menu_win::query_shell_menu(root, relative_paths, owner_hwnd)
    })
    .await
    .map_err(|e| format!("Shell menu query failed: {e}"))?
}

#[tauri::command]
async fn invoke_shell_menu_item(session_id: u64, command_id: u32) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        shell_menu_win::invoke_shell_menu_item(session_id, command_id)
    })
    .await
    .map_err(|e| format!("Shell menu invoke failed: {e}"))?
}

#[tauri::command]
fn close_shell_menu(session_id: u64) {
    shell_menu_win::close_shell_menu(session_id);
}

#[tauri::command]
async fn show_classic_shell_menu(
    window: WebviewWindow,
    relative_paths: Vec<String>,
) -> Result<Option<String>, String> {
    let root = resolve_desk_root()?;
    for rel in &relative_paths {
        let _ = desk_fs::safe_child_path(&root, rel)?;
    }
    let owner_hwnd = extract_raw_hwnd(&window);
    tauri::async_runtime::spawn_blocking(move || {
        shell_menu_win::show_classic_shell_menu(root, relative_paths, owner_hwnd)
    })
    .await
    .map_err(|e| format!("Classic shell menu failed: {e}"))?
}

#[tauri::command]
fn trash_entry(relative_path: String) -> Result<(), String> {
    let root = resolve_desk_root()?;
    let path = desk_fs::safe_child_path(&root, &relative_path)?;
    shell_ops::trash_entry(&path)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .setup(|app| {
            let settings = persistence::load_settings().unwrap_or_default();
            if let Some(win) = app.get_webview_window("main") {
                window_win::restore_window_bounds(&win, settings.window_bounds.as_ref());
                let win_clone = win.clone();
                win.on_window_event(move |event| match event {
                    WindowEvent::Moved(_)
                    | WindowEvent::Resized(_)
                    | WindowEvent::CloseRequested { .. } => {
                        window_win::capture_and_save_bounds(&win_clone);
                    }
                    _ => {}
                });
            }
            let _ = register_hotkey(app.handle(), settings.global_hotkey.as_deref());
            if let Ok(root) = resolve_desk_root() {
                desk_fs::spawn_desk_watcher(app.handle().clone(), root);
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            load_default_desk,
            scan_folder,
            save_desk_metadata,
            load_custom_themes,
            save_custom_themes,
            load_settings,
            save_settings,
            open_entry,
            reveal_in_explorer,
            open_folder_path,
            rename_entry,
            read_file_base64,
            create_note,
            update_note,
            move_stack_to_subfolder,
            move_file_to_folder,
            transfer_to_destination,
            import_external_paths,
            undo_file_transfer,
            clipboard_set_files,
            clipboard_paste_files,
            query_shell_menu,
            invoke_shell_menu_item,
            close_shell_menu,
            show_classic_shell_menu,
            trash_entry,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Desktop by Teamremco");
}
