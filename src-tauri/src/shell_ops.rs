use std::path::Path;

pub fn open_entry_external(path: &Path, is_folder: bool) -> Result<String, String> {
    if !path.exists() {
        return Err(format!("Path no longer exists: {}", path.display()));
    }

    let name = path
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_else(|| path.to_string_lossy().to_string());

    if is_folder {
        #[cfg(windows)]
        {
            std::process::Command::new("explorer.exe")
                .arg(path)
                .spawn()
                .map_err(|e| format!("Failed opening File Explorer: {e}"))?;
            return Ok(format!("Opened \"{name}\" in Windows File Explorer"));
        }
        #[cfg(not(windows))]
        {
            open::that_detached(path).map_err(|e| format!("Failed opening folder: {e}"))?;
            return Ok(format!("Opened \"{name}\" in file manager"));
        }
    }

    open::that_detached(path).map_err(|e| format!("Failed opening file: {e}"))?;
    Ok(format!("Opened \"{name}\" in default app"))
}

pub fn trash_entry(path: &Path) -> Result<(), String> {
    if !path.exists() {
        return Ok(());
    }
    trash::delete(path).map_err(|e| format!("Failed moving item to Recycle Bin: {e}"))
}
