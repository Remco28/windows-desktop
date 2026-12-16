use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TransferRecord {
    pub source_path: String,
    pub dest_path: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TransferResult {
    pub transferred: Vec<TransferRecord>,
    pub message: String,
}

pub fn sanitize_name(raw: &str) -> String {
    let invalid = ['<', '>', ':', '"', '/', '\\', '|', '?', '*'];
    let cleaned: String = raw
        .trim()
        .chars()
        .map(|c| if invalid.contains(&c) { '-' } else { c })
        .collect();
    let trimmed = cleaned.trim().trim_end_matches('.');
    if trimmed.is_empty() {
        "Untitled".to_string()
    } else {
        trimmed.to_string()
    }
}

fn unique_dest_path(dest_dir: &Path, file_name: &str) -> PathBuf {
    let candidate = dest_dir.join(file_name);
    if !candidate.exists() {
        return candidate;
    }
    let src_path = Path::new(file_name);
    let stem = src_path
        .file_stem()
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_else(|| file_name.to_string());
    let ext = src_path
        .extension()
        .map(|e| format!(".{}", e.to_string_lossy()))
        .unwrap_or_default();

    let mut idx = 2u32;
    loop {
        let next = dest_dir.join(format!("{stem} ({idx}){ext}"));
        if !next.exists() {
            return next;
        }
        idx += 1;
    }
}

fn copy_dir_recursive(src: &Path, dest: &Path) -> Result<(), String> {
    fs::create_dir_all(dest)
        .map_err(|e| format!("Failed creating directory {}: {e}", dest.display()))?;
    let rd = fs::read_dir(src)
        .map_err(|e| format!("Failed reading directory {}: {e}", src.display()))?;
    for entry_res in rd {
        let entry = entry_res.map_err(|e| format!("Directory read error: {e}"))?;
        let src_child = entry.path();
        let dest_child = dest.join(entry.file_name());
        let meta = entry
            .metadata()
            .map_err(|e| format!("Metadata error on {}: {e}", src_child.display()))?;
        if meta.is_dir() {
            copy_dir_recursive(&src_child, &dest_child)?;
        } else {
            fs::copy(&src_child, &dest_child)
                .map_err(|e| format!("Failed copying {}: {e}", src_child.display()))?;
        }
    }
    Ok(())
}

/// Safely moves or copies a single file or directory, seamlessly handling cross-volume
/// transfers (e.g. C:\OneDrive -> G:\My Drive or C:\ -> \\wsl.localhost\Ubuntu\...).
pub fn transfer_single_path(src: &Path, dest_dir: &Path, mode: &str) -> Result<PathBuf, String> {
    if !src.exists() {
        return Err(format!("Source no longer exists: {}", src.display()));
    }
    if !dest_dir.is_dir() {
        return Err(format!(
            "Destination folder is not accessible: {}",
            dest_dir.display()
        ));
    }
    let file_name = src
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .ok_or_else(|| "Invalid source filename".to_string())?;

    // Guard against moving/copying a folder into itself or a child of itself.
    if src.is_dir() {
        if let (Ok(c_src), Ok(c_dest)) = (fs::canonicalize(src), fs::canonicalize(dest_dir)) {
            if c_dest == c_src || c_dest.starts_with(&c_src) {
                return Err(format!("Cannot transfer \"{file_name}\" into itself"));
            }
        }
    }

    // If moving an item to the exact directory it already lives in, treat as a clean no-op.
    if mode != "copy" {
        if let (Some(src_parent), Ok(c_dest)) = (src.parent(), fs::canonicalize(dest_dir)) {
            if let Ok(c_parent) = fs::canonicalize(src_parent) {
                if c_parent == c_dest {
                    return Ok(src.to_path_buf());
                }
            }
        }
    }

    let dest = unique_dest_path(dest_dir, &file_name);

    if mode == "copy" {
        if src.is_dir() {
            copy_dir_recursive(src, &dest)?;
        } else {
            fs::copy(src, &dest)
                .map_err(|e| format!("Failed copying \"{file_name}\": {e}"))?;
        }
        return Ok(dest);
    }

    // Move: try fast same-volume atomic rename first (instant on NTFS / within OneDrive).
    if fs::rename(src, &dest).is_ok() {
        return Ok(dest);
    }

    // Cross-volume fallback (e.g. C: -> Google Drive G: or \\wsl.localhost\...):
    // copy cleanly, verify, then remove source.
    if src.is_dir() {
        copy_dir_recursive(src, &dest)?;
        fs::remove_dir_all(src)
            .map_err(|e| format!("Copied \"{file_name}\" but could not remove original: {e}"))?;
    } else {
        let src_len = fs::metadata(src).map(|m| m.len()).unwrap_or(0);
        fs::copy(src, &dest)
            .map_err(|e| format!("Failed moving \"{file_name}\" across drives: {e}"))?;
        let dest_len = fs::metadata(&dest).map(|m| m.len()).unwrap_or(0);
        if src_len > 0 && dest_len != src_len {
            let _ = fs::remove_file(&dest);
            return Err(format!(
                "Verification failed while moving \"{file_name}\" (size mismatch)"
            ));
        }
        fs::remove_file(src)
            .map_err(|e| format!("Copied \"{file_name}\" but could not remove original: {e}"))?;
    }

    Ok(dest)
}

pub fn transfer_items_to_folder(
    sources: &[PathBuf],
    dest_dir: &Path,
    mode: &str,
    as_subfolder: Option<&str>,
) -> Result<TransferResult, String> {
    if !dest_dir.is_dir() {
        return Err(format!(
            "Destination folder is unavailable (check drive/WSL): {}",
            dest_dir.display()
        ));
    }

    let effective_dir = if let Some(sub) = as_subfolder.map(str::trim).filter(|s| !s.is_empty()) {
        let folder_name = sanitize_name(sub);
        let sub_path = dest_dir.join(&folder_name);
        fs::create_dir_all(&sub_path)
            .map_err(|e| format!("Failed creating subfolder \"{folder_name}\": {e}"))?;
        sub_path
    } else {
        dest_dir.to_path_buf()
    };

    let mut transferred = Vec::new();
    for src in sources {
        if !src.exists() {
            continue;
        }
        let dest = transfer_single_path(src, &effective_dir, mode)?;
        transferred.push(TransferRecord {
            source_path: src.to_string_lossy().to_string(),
            dest_path: dest.to_string_lossy().to_string(),
        });
    }

    let dest_label = effective_dir
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_else(|| effective_dir.to_string_lossy().to_string());
    let verb = if mode == "copy" { "Copied" } else { "Moved" };
    let count = transferred.len();
    let message = if count == 1 {
        let name = Path::new(&transferred[0].source_path)
            .file_name()
            .map(|n| n.to_string_lossy().to_string())
            .unwrap_or_else(|| "item".to_string());
        format!("{verb} \"{name}\" to {dest_label}")
    } else {
        format!("{verb} {count} items to {dest_label}")
    };

    Ok(TransferResult {
        transferred,
        message,
    })
}

pub fn undo_move_records(records: &[TransferRecord]) -> Result<usize, String> {
    let mut restored = 0usize;
    for rec in records {
        let cur = PathBuf::from(&rec.dest_path);
        let orig = PathBuf::from(&rec.source_path);
        let Some(orig_parent) = orig.parent() else {
            continue;
        };
        if !cur.exists() || !orig_parent.is_dir() {
            continue;
        }
        transfer_single_path(&cur, orig_parent, "move")?;
        restored += 1;
    }
    Ok(restored)
}

pub fn rename_desk_entry(
    root: &Path,
    old_relative: &str,
    new_name_raw: &str,
) -> Result<(String, String), String> {
    if old_relative.contains("..") || Path::new(old_relative).is_absolute() {
        return Err("Invalid source path".to_string());
    }
    let normalized = old_relative.replace('\\', "/");
    let clean_name = sanitize_name(new_name_raw);
    let src = root.join(&normalized);
    if !src.exists() {
        return Err(format!("\"{old_relative}\" no longer exists"));
    }
    let parent_dir = src.parent().unwrap_or(root);
    let parent_rel = Path::new(&normalized)
        .parent()
        .map(|p| p.to_string_lossy().replace('\\', "/"))
        .unwrap_or_default();
    let new_relative = if parent_rel.is_empty() {
        clean_name.clone()
    } else {
        format!("{parent_rel}/{clean_name}")
    };

    if new_relative == normalized {
        return Ok((clean_name, new_relative));
    }

    let dest = parent_dir.join(&clean_name);
    let case_only = normalized.to_lowercase() == new_relative.to_lowercase();
    if !case_only && dest.exists() {
        return Err(format!("An item named \"{clean_name}\" already exists here"));
    }
    fs::rename(&src, &dest).map_err(|e| format!("Could not rename \"{old_relative}\": {e}"))?;
    Ok((clean_name, new_relative))
}
