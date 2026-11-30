use directories::UserDirs;
use serde::{Deserialize, Serialize};
use std::path::PathBuf;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DeskInfo {
    pub desk_id: String,
    pub root_path: String,
    pub label: String,
}

fn default_desktop_dir() -> Result<PathBuf, String> {
    UserDirs::new()
        .and_then(|u| u.desktop_dir().map(|p| p.to_path_buf()))
        .ok_or_else(|| "Could not locate user Desktop directory".to_string())
}

#[tauri::command]
fn get_default_desk() -> Result<DeskInfo, String> {
    let root = default_desktop_dir()?;
    let root_str = root.to_string_lossy().to_string();
    Ok(DeskInfo {
        desk_id: "desktop".to_string(),
        root_path: root_str,
        label: "Desk".to_string(),
    })
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![get_default_desk])
        .run(tauri::generate_context!())
        .expect("error while running Desktop by Teamremco");
}
