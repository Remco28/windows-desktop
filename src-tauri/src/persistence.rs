use directories::ProjectDirs;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::fs;
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WindowBounds {
    pub x: i32,
    pub y: i32,
    pub width: u32,
    pub height: u32,
    pub maximized: bool,
}

fn default_card_density() -> String {
    "compact".to_string()
}

fn default_context_menu_mode() -> String {
    "unified".to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PinnedCabinet {
    pub id: String,
    pub label: String,
    pub path: String,
    pub color: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppSettings {
    pub global_hotkey: Option<String>,
    pub custom_desk_path: Option<String>,
    #[serde(default = "default_card_density")]
    pub card_density: String,
    #[serde(default)]
    pub window_bounds: Option<WindowBounds>,
    #[serde(default)]
    pub pinned_cabinets: Vec<PinnedCabinet>,
    #[serde(default = "default_context_menu_mode")]
    pub context_menu_mode: String,
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            global_hotkey: Some("Alt+Space".to_string()),
            custom_desk_path: None,
            card_density: default_card_density(),
            window_bounds: None,
            pinned_cabinets: Vec::new(),
            context_menu_mode: default_context_menu_mode(),
        }
    }
}

pub fn app_data_root() -> Result<PathBuf, String> {
    let dirs = ProjectDirs::from("com", "Teamremco", "Desktop")
        .ok_or_else(|| "Could not determine application data directory".to_string())?;
    let root = dirs.data_dir().to_path_buf();
    fs::create_dir_all(&root).map_err(|e| format!("Failed creating app data dir: {e}"))?;
    Ok(root)
}

pub fn desk_id_for_path(path: &Path) -> String {
    let canonical = fs::canonicalize(path).unwrap_or_else(|_| path.to_path_buf());
    let mut hasher = Sha256::new();
    hasher.update(canonical.to_string_lossy().as_bytes());
    let digest = hex::encode(hasher.finalize());
    digest[..16].to_string()
}

pub fn desk_metadata_path(desk_id: &str) -> Result<PathBuf, String> {
    let dir = app_data_root()?.join("desks");
    fs::create_dir_all(&dir).map_err(|e| format!("Failed creating desks dir: {e}"))?;
    Ok(dir.join(format!("{desk_id}.json")))
}

pub fn custom_themes_path() -> Result<PathBuf, String> {
    let dir = app_data_root()?.join("themes");
    fs::create_dir_all(&dir).map_err(|e| format!("Failed creating themes dir: {e}"))?;
    Ok(dir.join("custom-themes.json"))
}

pub fn settings_path() -> Result<PathBuf, String> {
    Ok(app_data_root()?.join("settings.json"))
}

pub fn thumbnail_cache_dir() -> Result<PathBuf, String> {
    let dir = app_data_root()?.join("cache").join("thumbs");
    fs::create_dir_all(&dir).map_err(|e| format!("Failed creating thumbnail cache dir: {e}"))?;
    Ok(dir)
}

/// Atomic JSON write: writes to `.tmp` in the same directory then swaps into place.
pub fn write_json_atomic<T: Serialize>(path: &Path, value: &T) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("Failed creating parent dir: {e}"))?;
    }
    let tmp_path = path.with_extension("json.tmp");
    let data = serde_json::to_vec_pretty(value)
        .map_err(|e| format!("Failed serializing JSON: {e}"))?;
    fs::write(&tmp_path, data).map_err(|e| format!("Failed writing temp file: {e}"))?;

    if path.exists() {
        let _ = fs::remove_file(path);
    }
    fs::rename(&tmp_path, path).map_err(|e| format!("Failed replacing JSON file: {e}"))?;
    Ok(())
}

pub fn read_json_optional<T: for<'de> Deserialize<'de>>(path: &Path) -> Result<Option<T>, String> {
    if !path.exists() {
        return Ok(None);
    }
    let bytes = fs::read(path).map_err(|e| format!("Failed reading {}: {e}", path.display()))?;
    let parsed = serde_json::from_slice(&bytes)
        .map_err(|e| format!("Failed parsing {}: {e}", path.display()))?;
    Ok(Some(parsed))
}

pub fn load_settings() -> Result<AppSettings, String> {
    let path = settings_path()?;
    Ok(read_json_optional(&path)?.unwrap_or_default())
}

pub fn save_settings(settings: &AppSettings) -> Result<(), String> {
    let path = settings_path()?;
    write_json_atomic(&path, settings)
}

pub fn save_window_bounds(bounds: WindowBounds) {
    if let Ok(mut settings) = load_settings() {
        settings.window_bounds = Some(bounds);
        let _ = save_settings(&settings);
    }
}
