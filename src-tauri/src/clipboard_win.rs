use serde::{Deserialize, Serialize};
use std::path::PathBuf;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ClipboardFiles {
    pub paths: Vec<String>,
    pub mode: String, // "copy" | "cut"
}

#[cfg(windows)]
pub fn write_files_to_clipboard(paths: &[PathBuf], cut: bool) -> Result<(), String> {
    use std::mem::size_of;
    use std::os::windows::ffi::OsStrExt;
    use std::ptr::copy_nonoverlapping;
    use windows::core::PCWSTR;
    use windows::Win32::Foundation::{GlobalFree, BOOL, HANDLE, HWND, POINT};
    use windows::Win32::System::DataExchange::{
        CloseClipboard, EmptyClipboard, OpenClipboard, RegisterClipboardFormatW, SetClipboardData,
    };
    use windows::Win32::System::Memory::{
        GlobalAlloc, GlobalLock, GlobalUnlock, GMEM_MOVEABLE, GMEM_ZEROINIT,
    };
    use windows::Win32::UI::Shell::DROPFILES;

    const CF_HDROP_ID: u32 = 15;
    const DROPEFFECT_COPY: u32 = 1;
    const DROPEFFECT_MOVE: u32 = 2;

    if paths.is_empty() {
        return Err("No files selected for clipboard".to_string());
    }

    // Build double-null-terminated UTF-16 list of absolute file paths.
    let mut wide_paths: Vec<u16> = Vec::new();
    for p in paths {
        wide_paths.extend(p.as_os_str().encode_wide());
        wide_paths.push(0);
    }
    wide_paths.push(0);

    let header_size = size_of::<DROPFILES>();
    let total_bytes = header_size + wide_paths.len() * size_of::<u16>();

    unsafe {
        OpenClipboard(HWND::default())
            .map_err(|e| format!("Could not open Windows clipboard: {e}"))?;

        let result = (|| -> Result<(), String> {
            EmptyClipboard().map_err(|e| format!("Could not clear clipboard: {e}"))?;

            // 1. Allocate & populate CF_HDROP
            let hdrop_mem = GlobalAlloc(GMEM_MOVEABLE | GMEM_ZEROINIT, total_bytes)
                .map_err(|e| format!("GlobalAlloc failed for CF_HDROP: {e}"))?;
            let ptr = GlobalLock(hdrop_mem);
            if ptr.is_null() {
                let _ = GlobalFree(hdrop_mem);
                return Err("GlobalLock failed for CF_HDROP".to_string());
            }

            let df = DROPFILES {
                pFiles: header_size as u32,
                pt: POINT { x: 0, y: 0 },
                fNC: BOOL(0),
                fWide: BOOL(1),
            };
            copy_nonoverlapping(&df as *const DROPFILES as *const u8, ptr as *mut u8, header_size);
            copy_nonoverlapping(
                wide_paths.as_ptr() as *const u8,
                (ptr as *mut u8).add(header_size),
                wide_paths.len() * size_of::<u16>(),
            );
            let _ = GlobalUnlock(hdrop_mem);

            if let Err(e) = SetClipboardData(CF_HDROP_ID, HANDLE(hdrop_mem.0)) {
                let _ = GlobalFree(hdrop_mem);
                return Err(format!("SetClipboardData(CF_HDROP) failed: {e}"));
            }

            // 2. Set Preferred DropEffect (Copy vs Cut/Move) so Windows Explorer honors Ctrl+X!
            let fmt_name: Vec<u16> = "Preferred DropEffect"
                .encode_utf16()
                .chain(std::iter::once(0))
                .collect();
            let effect_fmt = RegisterClipboardFormatW(PCWSTR(fmt_name.as_ptr()));
            if effect_fmt != 0 {
                if let Ok(heff_mem) = GlobalAlloc(GMEM_MOVEABLE | GMEM_ZEROINIT, size_of::<u32>()) {
                    let eptr = GlobalLock(heff_mem) as *mut u32;
                    if !eptr.is_null() {
                        *eptr = if cut { DROPEFFECT_MOVE } else { DROPEFFECT_COPY };
                        let _ = GlobalUnlock(heff_mem);
                        if SetClipboardData(effect_fmt, HANDLE(heff_mem.0)).is_err() {
                            let _ = GlobalFree(heff_mem);
                        }
                    } else {
                        let _ = GlobalFree(heff_mem);
                    }
                }
            }

            Ok(())
        })();

        let _ = CloseClipboard();
        result
    }
}

#[cfg(windows)]
pub fn read_files_from_clipboard() -> Result<ClipboardFiles, String> {
    use windows::core::PCWSTR;
    use windows::Win32::Foundation::{HGLOBAL, HWND};
    use windows::Win32::System::DataExchange::{
        CloseClipboard, GetClipboardData, OpenClipboard, RegisterClipboardFormatW,
    };
    use windows::Win32::System::Memory::{GlobalLock, GlobalUnlock};
    use windows::Win32::UI::Shell::{DragQueryFileW, HDROP};

    const CF_HDROP_ID: u32 = 15;
    const DROPEFFECT_MOVE: u32 = 2;

    unsafe {
        OpenClipboard(HWND::default())
            .map_err(|e| format!("Could not open Windows clipboard: {e}"))?;

        let result = (|| -> Result<ClipboardFiles, String> {
            let Ok(handle) = GetClipboardData(CF_HDROP_ID) else {
                return Ok(ClipboardFiles {
                    paths: vec![],
                    mode: "copy".to_string(),
                });
            };
            let hdrop = HDROP(handle.0);
            let count = DragQueryFileW(hdrop, 0xFFFF_FFFF, None);
            let mut paths = Vec::with_capacity(count as usize);
            for i in 0..count {
                let len = DragQueryFileW(hdrop, i, None);
                if len == 0 {
                    continue;
                }
                let mut buf = vec![0u16; (len + 1) as usize];
                DragQueryFileW(hdrop, i, Some(&mut buf));
                let s = String::from_utf16_lossy(&buf[..len as usize]);
                if !s.is_empty() {
                    paths.push(s);
                }
            }

            let mut mode = "copy".to_string();
            let fmt_name: Vec<u16> = "Preferred DropEffect"
                .encode_utf16()
                .chain(std::iter::once(0))
                .collect();
            let effect_fmt = RegisterClipboardFormatW(PCWSTR(fmt_name.as_ptr()));
            if effect_fmt != 0 {
                if let Ok(eff_handle) = GetClipboardData(effect_fmt) {
                    let hglobal = HGLOBAL(eff_handle.0);
                    let ptr = GlobalLock(hglobal) as *const u32;
                    if !ptr.is_null() {
                        if (*ptr & DROPEFFECT_MOVE) != 0 {
                            mode = "cut".to_string();
                        }
                        let _ = GlobalUnlock(hglobal);
                    }
                }
            }

            Ok(ClipboardFiles { paths, mode })
        })();

        let _ = CloseClipboard();
        result
    }
}

#[cfg(not(windows))]
pub fn write_files_to_clipboard(_paths: &[PathBuf], _cut: bool) -> Result<(), String> {
    Ok(())
}

#[cfg(not(windows))]
pub fn read_files_from_clipboard() -> Result<ClipboardFiles, String> {
    Ok(ClipboardFiles {
        paths: vec![],
        mode: "copy".to_string(),
    })
}
