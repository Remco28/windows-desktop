use crate::persistence;
use crate::thumbnails;
use base64::engine::general_purpose::STANDARD as BASE64;
use base64::Engine;
use notify::{Event, RecommendedWatcher, RecursiveMode, Watcher};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::fs::{self, Metadata};
use std::path::{Path, PathBuf};
use std::sync::mpsc::channel;
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FileEntryDto {
    pub id: String,
    pub file_name: String,
    pub relative_path: String,
    pub kind: String,
    pub extension: String,
    pub size_bytes: u64,
    pub modified_at_ms: u64,
    pub is_cloud_only: bool,
    pub preview_heading: Option<String>,
    pub preview_text: Option<String>,
    pub full_text: Option<String>,
    pub thumbnail_url: Option<String>,
    pub item_count: Option<usize>,
}

const IGNORED_NAMES: &[&str] = &["desktop.ini", "thumbs.db", ".ds_store"];
const TEXT_EXTENSIONS: &[&str] = &[
    "MD", "TXT", "JSON", "CSV", "TSV", "LOG", "YAML", "YML", "TOML", "INI", "XML",
    "HTML", "HTM", "CSS", "JS", "TS", "TSX", "JSX", "PY", "RS", "SQL", "SH", "PS1", "BAT",
];
const NOTE_PREFIX: &str = "note-";
const MAX_READ_FILE_BYTES: u64 = 64 * 1024 * 1024;

#[cfg(windows)]
fn is_onedrive_cloud_only(meta: &Metadata) -> bool {
    use std::os::windows::fs::MetadataExt;
    const FILE_ATTRIBUTE_OFFLINE: u32 = 0x0000_1000;
    const FILE_ATTRIBUTE_RECALL_ON_OPEN: u32 = 0x0004_0000;
    const FILE_ATTRIBUTE_RECALL_ON_DATA_ACCESS: u32 = 0x0040_0000;
    let attrs = meta.file_attributes();
    (attrs & (FILE_ATTRIBUTE_OFFLINE | FILE_ATTRIBUTE_RECALL_ON_OPEN | FILE_ATTRIBUTE_RECALL_ON_DATA_ACCESS)) != 0
}

#[cfg(not(windows))]
fn is_onedrive_cloud_only(_meta: &Metadata) -> bool {
    false
}

pub fn entry_id_for_relative_path(relative_path: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(relative_path.to_lowercase().as_bytes());
    let digest = hex::encode(hasher.finalize());
    format!("fs-{}", &digest[..16])
}

fn system_time_to_ms(t: SystemTime) -> u64 {
    t.duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn extract_text_preview(path: &Path, max_bytes: usize) -> (Option<String>, Option<String>, Option<String>) {
    let Ok(raw) = fs::read(path) else {
        return (None, None, None);
    };
    let slice = if raw.len() > max_bytes { &raw[..max_bytes] } else { &raw };
    let text = String::from_utf8_lossy(slice).trim().to_string();
    if text.is_empty() {
        return (None, None, None);
    }

    let mut lines = text.lines().map(str::trim).filter(|l| !l.is_empty());
    let first = lines.next().map(|l| l.trim_start_matches('#').trim().to_string());
    let rest: Vec<&str> = lines.take(4).collect();
    let snippet = if rest.is_empty() {
        Some(text.chars().take(180).collect())
    } else {
        Some(rest.join("\n").chars().take(180).collect())
    };
    (first, snippet, Some(text))
}

pub fn scan_desk_directory(root: &Path) -> Result<Vec<FileEntryDto>, String> {
    scan_directory_with_prefix(root, None)
}

pub fn scan_subfolder(root: &Path, relative_folder: &str) -> Result<Vec<FileEntryDto>, String> {
    let normalized = relative_folder
        .trim()
        .replace('\\', "/")
        .trim_matches('/')
        .to_string();
    if normalized.is_empty() {
        return scan_desk_directory(root);
    }
    let dir = safe_child_path(root, &normalized)?;
    if !dir.is_dir() {
        return Err(format!("Folder \"{normalized}\" no longer exists"));
    }
    scan_directory_with_prefix(&dir, Some(&normalized))
}

fn scan_directory_with_prefix(
    dir: &Path,
    prefix: Option<&str>,
) -> Result<Vec<FileEntryDto>, String> {
    let read_dir = fs::read_dir(dir)
        .map_err(|e| format!("Could not read directory {}: {e}", dir.display()))?;

    let mut out = Vec::new();
    for entry_res in read_dir {
        let Ok(entry) = entry_res else { continue };
        let path = entry.path();
        let file_name = entry.file_name().to_string_lossy().to_string();
        if IGNORED_NAMES.contains(&file_name.to_lowercase().as_str()) {
            continue;
        }
        let Ok(meta) = entry.metadata() else { continue };
        let modified_at_ms = meta.modified().map(system_time_to_ms).unwrap_or(0);
        let relative_path = match prefix {
            Some(p) if !p.is_empty() => format!("{p}/{file_name}"),
            _ => file_name.clone(),
        };
        let id = entry_id_for_relative_path(&relative_path);
        let cloud_only = is_onedrive_cloud_only(&meta);

        if meta.is_dir() {
            // Avoid triggering cloud hydration when counting children of a cloud-only folder.
            let item_count = if cloud_only {
                None
            } else {
                fs::read_dir(&path)
                    .map(|rd| rd.filter_map(Result::ok).count())
                    .ok()
            };
            out.push(FileEntryDto {
                id,
                file_name,
                relative_path,
                kind: "folder".to_string(),
                extension: "DIR".to_string(),
                size_bytes: 0,
                modified_at_ms,
                is_cloud_only: cloud_only,
                preview_heading: None,
                preview_text: None,
                full_text: None,
                thumbnail_url: None,
                item_count,
            });
            continue;
        }

        let ext_upper = path
            .extension()
            .map(|e| e.to_string_lossy().to_uppercase())
            .unwrap_or_else(|| "FILE".to_string());

        let is_shortcut = ext_upper == "LNK" || ext_upper == "URL";
        let is_note = (ext_upper == "MD" || ext_upper == "TXT")
            && file_name.to_lowercase().starts_with(NOTE_PREFIX);

        let kind = if is_shortcut {
            "shortcut"
        } else if is_note {
            "note"
        } else {
            "file"
        };

        // Never read bytes of OneDrive cloud-only files during directory scan.
        let (preview_heading, preview_text, full_text) = if cloud_only {
            (None, None, None)
        } else if is_note {
            let content = fs::read_to_string(&path).unwrap_or_default();
            (None, Some(content.clone()), Some(content))
        } else if TEXT_EXTENSIONS.contains(&ext_upper.as_str()) {
            let max_bytes = if ext_upper == "HTML" || ext_upper == "HTM" {
                131_072
            } else {
                24_576
            };
            extract_text_preview(&path, max_bytes)
        } else {
            (None, None, None)
        };

        // Enable real Windows icons on .lnk/.url shortcuts; for regular files use thumbnail-only
        // mode so Windows returns genuine visual previews (photos, videos, PDFs, embedded doc
        // thumbs) while falling back cleanly to our crafted SVG icons instead of generic app icons.
        let thumbnail_url = if is_note || TEXT_EXTENSIONS.contains(&ext_upper.as_str()) {
            None
        } else if is_shortcut {
            thumbnails::shell_thumbnail_data_url(&path, modified_at_ms, cloud_only, false)
        } else if cloud_only {
            thumbnails::shell_thumbnail_data_url(&path, modified_at_ms, true, true)
        } else if ext_upper == "PDF" {
            // Frontend PDF.js renders crisp page-1 previews on demand; fall back to cached Shell thumb if present.
            thumbnails::shell_thumbnail_data_url(&path, modified_at_ms, true, true)
        } else {
            thumbnails::image_data_url_if_small(&path, &ext_upper)
                .or_else(|| thumbnails::shell_thumbnail_data_url(&path, modified_at_ms, false, true))
        };

        out.push(FileEntryDto {
            id,
            file_name,
            relative_path,
            kind: kind.to_string(),
            extension: ext_upper,
            size_bytes: meta.len(),
            modified_at_ms,
            is_cloud_only: cloud_only,
            preview_heading,
            preview_text,
            full_text,
            thumbnail_url,
            item_count: None,
        });
    }

    out.sort_by(|a, b| a.file_name.to_lowercase().cmp(&b.file_name.to_lowercase()));
    Ok(out)
}

pub fn read_file_as_base64(root: &Path, relative_path: &str) -> Result<String, String> {
    let path = safe_child_path(root, relative_path)?;
    let meta = fs::metadata(&path).map_err(|e| format!("Could not inspect file: {e}"))?;
    if meta.len() > MAX_READ_FILE_BYTES {
        return Err("File is too large for inline preview (over 32 MB)".to_string());
    }
    let bytes = fs::read(&path).map_err(|e| format!("Could not read file: {e}"))?;
    Ok(BASE64.encode(bytes))
}

pub fn create_note_file(root: &Path, initial_text: &str) -> Result<FileEntryDto, String> {
    let stamp = system_time_to_ms(SystemTime::now());
    let mut candidate = format!("{NOTE_PREFIX}{stamp}.md");
    let mut idx = 2u32;
    while root.join(&candidate).exists() {
        candidate = format!("{NOTE_PREFIX}{stamp}-{idx}.md");
        idx += 1;
    }

    let path = root.join(&candidate);
    fs::write(&path, initial_text).map_err(|e| format!("Failed creating Note file: {e}"))?;

    let modified_at_ms = fs::metadata(&path)
        .and_then(|m| m.modified())
        .map(system_time_to_ms)
        .unwrap_or(stamp);

    Ok(FileEntryDto {
        id: entry_id_for_relative_path(&candidate),
        file_name: candidate.clone(),
        relative_path: candidate,
        kind: "note".to_string(),
        extension: "MD".to_string(),
        size_bytes: initial_text.len() as u64,
        modified_at_ms,
        is_cloud_only: false,
        preview_heading: None,
        preview_text: Some(initial_text.to_string()),
        full_text: Some(initial_text.to_string()),
        thumbnail_url: None,
        item_count: None,
    })
}

pub fn update_note_file(root: &Path, relative_path: &str, content: &str) -> Result<(), String> {
    let path = safe_child_path(root, relative_path)?;
    fs::write(&path, content).map_err(|e| format!("Failed saving Note: {e}"))
}

fn sanitize_folder_name(raw: &str) -> String {
    let invalid = ['<', '>', ':', '"', '/', '\\', '|', '?', '*'];
    let cleaned: String = raw
        .trim()
        .chars()
        .map(|c| if invalid.contains(&c) { '-' } else { c })
        .collect();
    let trimmed = cleaned.trim().trim_end_matches('.');
    if trimmed.is_empty() {
        "Stack".to_string()
    } else {
        trimmed.to_string()
    }
}

pub fn safe_child_path(root: &Path, relative_path: &str) -> Result<PathBuf, String> {
    if relative_path.contains("..") || Path::new(relative_path).is_absolute() {
        return Err("Invalid relative path".to_string());
    }
    Ok(root.join(relative_path))
}

pub fn move_files_to_subfolder(
    root: &Path,
    stack_name: &str,
    file_names: &[String],
) -> Result<String, String> {
    let folder_name = sanitize_folder_name(stack_name);
    let target_dir = root.join(&folder_name);
    fs::create_dir_all(&target_dir)
        .map_err(|e| format!("Failed creating subfolder \"{folder_name}\": {e}"))?;

    let mut moved_count = 0usize;
    for name in file_names {
        let src = safe_child_path(root, name)?;
        if !src.exists() || src == target_dir {
            continue;
        }
        let mut dest = target_dir.join(name);
        if dest.exists() {
            let stem = src
                .file_stem()
                .map(|s| s.to_string_lossy().to_string())
                .unwrap_or_else(|| name.clone());
            let ext = src
                .extension()
                .map(|e| format!(".{}", e.to_string_lossy()))
                .unwrap_or_default();
            let mut n = 2u32;
            while dest.exists() {
                dest = target_dir.join(format!("{stem} ({n}){ext}"));
                n += 1;
            }
        }
        fs::rename(&src, &dest)
            .map_err(|e| format!("Failed moving \"{name}\" into \"{folder_name}\": {e}"))?;
        moved_count += 1;
    }

    Ok(format!("Moved {moved_count} items into Desktop\\{folder_name}\\"))
}

pub fn move_single_file_to_folder(
    root: &Path,
    file_name: &str,
    folder_name: &str,
) -> Result<String, String> {
    let src = safe_child_path(root, file_name)?;
    let target_dir = safe_child_path(root, folder_name)?;
    if !src.exists() {
        return Err(format!("File \"{file_name}\" no longer exists"));
    }
    if !target_dir.is_dir() {
        return Err(format!("Folder \"{folder_name}\" does not exist"));
    }
    if src == target_dir {
        return Err("Cannot move a folder into itself".to_string());
    }

    let mut dest = target_dir.join(file_name);
    if dest.exists() {
        let stem = src
            .file_stem()
            .map(|s| s.to_string_lossy().to_string())
            .unwrap_or_else(|| file_name.to_string());
        let ext = src
            .extension()
            .map(|e| format!(".{}", e.to_string_lossy()))
            .unwrap_or_default();
        let mut n = 2u32;
        while dest.exists() {
            dest = target_dir.join(format!("{stem} ({n}){ext}"));
            n += 1;
        }
    }

    fs::rename(&src, &dest)
        .map_err(|e| format!("Failed moving \"{file_name}\" into \"{folder_name}\": {e}"))?;
    Ok(format!("Moved \"{file_name}\" into {folder_name}\\"))
}

pub fn spawn_desk_watcher(app: AppHandle, root: PathBuf) {
    let desk_id = persistence::desk_id_for_path(&root);
    std::thread::spawn(move || {
        let (tx, rx) = channel::<notify::Result<Event>>();
        let Ok(mut watcher): Result<RecommendedWatcher, _> =
            notify::recommended_watcher(move |res| {
                let _ = tx.send(res);
            })
        else {
            return;
        };

        if watcher.watch(&root, RecursiveMode::NonRecursive).is_err() {
            return;
        }

        loop {
            if rx.recv().is_err() {
                break;
            }
            while rx.recv_timeout(Duration::from_millis(250)).is_ok() {}
            let _ = app.emit("desk-fs-changed", &desk_id);
        }
    });
}
