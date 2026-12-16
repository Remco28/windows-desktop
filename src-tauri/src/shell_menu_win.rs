use serde::{Deserialize, Serialize};
use std::path::PathBuf;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ShellMenuItemDto {
    pub id: u32,
    pub label: String,
    pub verb: Option<String>,
    pub is_separator: bool,
    pub disabled: bool,
    pub is_default: bool,
    pub icon_data_url: Option<String>,
    pub children: Vec<ShellMenuItemDto>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ShellMenuSnapshotDto {
    pub session_id: u64,
    pub items: Vec<ShellMenuItemDto>,
}

#[cfg(windows)]
mod win_impl {
    use super::{ShellMenuItemDto, ShellMenuSnapshotDto};
    use base64::engine::general_purpose::STANDARD as BASE64;
    use base64::Engine;
    use image::{ImageBuffer, Rgba};
    use std::cell::RefCell;
    use std::io::Cursor;
    use std::os::windows::ffi::OsStrExt;
    use std::path::{Path, PathBuf};
    use std::sync::mpsc::{self, Sender};
    use std::sync::OnceLock;
    use windows::core::{Interface, PCSTR, PCWSTR, PWSTR};
    use windows::Win32::Foundation::{HWND, LPARAM, LRESULT, POINT, WPARAM};
    use windows::Win32::Graphics::Gdi::{
        CreateCompatibleDC, DeleteDC, GetDIBits, GetObjectW, BITMAP, BITMAPINFO,
        BITMAPINFOHEADER, BI_RGB, DIB_RGB_COLORS, HBITMAP,
    };
    use windows::Win32::System::Com::CoTaskMemFree;
    use windows::Win32::System::Ole::OleInitialize;
    use windows::Win32::UI::Shell::Common::ITEMIDLIST;
    use windows::Win32::UI::Shell::{
        IContextMenu, IContextMenu2, IContextMenu3, IShellFolder, SHGetDesktopFolder,
        SHParseDisplayName, CMF_EXPLORE, CMF_NORMAL, CMINVOKECOMMANDINFO, GCS_VERBA,
    };
    use windows::Win32::UI::WindowsAndMessaging::{
        CreatePopupMenu, CreateWindowExW, DefWindowProcW, DestroyMenu, DestroyWindow,
        GetCursorPos, GetMenuItemCount, GetMenuItemInfoW, RegisterClassW, SetForegroundWindow,
        TrackPopupMenuEx, HMENU, MENUITEMINFOW, MFS_DEFAULT, MFS_DISABLED, MFS_GRAYED,
        MFT_SEPARATOR, MIIM_BITMAP, MIIM_FTYPE, MIIM_ID, MIIM_STATE, MIIM_STRING, MIIM_SUBMENU,
        SW_SHOWNORMAL, TPM_LEFTALIGN, TPM_RETURNCMD, TPM_RIGHTBUTTON, TPM_TOPALIGN,
        WINDOW_EX_STYLE, WM_DRAWITEM, WM_INITMENUPOPUP, WM_MEASUREITEM, WM_MENUCHAR, WNDCLASSW,
        WS_POPUP,
    };

    const CMD_FIRST: u32 = 1;
    const CMD_LAST: u32 = 0x7FFF;

    struct LiveSession {
        id: u64,
        cm: IContextMenu,
        cm2: Option<IContextMenu2>,
        cm3: Option<IContextMenu3>,
        hmenu: HMENU,
        owner_hwnd: HWND,
    }

    impl Drop for LiveSession {
        fn drop(&mut self) {
            unsafe {
                let _ = DestroyMenu(self.hmenu);
            }
        }
    }

    thread_local! {
        static ACTIVE_TRACKING_CM: RefCell<Option<(Option<IContextMenu2>, Option<IContextMenu3>)>> =
            const { RefCell::new(None) };
    }

    unsafe extern "system" fn helper_wnd_proc(
        hwnd: HWND,
        msg: u32,
        wparam: WPARAM,
        lparam: LPARAM,
    ) -> LRESULT {
        if matches!(msg, WM_INITMENUPOPUP | WM_DRAWITEM | WM_MEASUREITEM | WM_MENUCHAR) {
            let handled = ACTIVE_TRACKING_CM.with(|cell| {
                let guard = cell.borrow();
                if let Some((cm2, cm3)) = guard.as_ref() {
                    if let Some(ref c3) = cm3 {
                        let mut lres = LRESULT(0);
                        if c3.HandleMenuMsg2(msg, wparam, lparam, Some(&mut lres)).is_ok() {
                            return Some(lres);
                        }
                    } else if let Some(ref c2) = cm2 {
                        if c2.HandleMenuMsg(msg, wparam, lparam).is_ok() {
                            return Some(LRESULT(0));
                        }
                    }
                }
                None
            });
            if let Some(res) = handled {
                return res;
            }
        }
        DefWindowProcW(hwnd, msg, wparam, lparam)
    }

    enum StaRequest {
        Query {
            root: PathBuf,
            relative_paths: Vec<String>,
            owner_hwnd_raw: isize,
            reply: mpsc::Sender<Result<ShellMenuSnapshotDto, String>>,
        },
        Invoke {
            session_id: u64,
            command_id: u32,
            reply: mpsc::Sender<Result<String, String>>,
        },
        Close {
            session_id: u64,
        },
        ShowClassic {
            root: PathBuf,
            relative_paths: Vec<String>,
            owner_hwnd_raw: isize,
            reply: mpsc::Sender<Result<Option<String>, String>>,
        },
    }

    static STA_TX: OnceLock<Sender<StaRequest>> = OnceLock::new();

    fn get_sta_sender() -> &'static Sender<StaRequest> {
        STA_TX.get_or_init(|| {
            let (tx, rx) = mpsc::channel::<StaRequest>();
            std::thread::Builder::new()
                .name("shell-menu-sta".to_string())
                .spawn(move || unsafe {
                    let _ = OleInitialize(None);
                    let helper_hwnd = create_helper_window();
                    let mut next_id: u64 = 1;
                    let mut active: Option<LiveSession> = None;

                    while let Ok(req) = rx.recv() {
                        match req {
                            StaRequest::Query {
                                root,
                                relative_paths,
                                owner_hwnd_raw,
                                reply,
                            } => {
                                active = None;
                                let owner = if owner_hwnd_raw != 0 {
                                    HWND(owner_hwnd_raw as *mut _)
                                } else {
                                    helper_hwnd
                                };
                                match build_shell_menu(&root, &relative_paths, owner) {
                                    Ok((cm, cm2, cm3, hmenu)) => {
                                        let sid = next_id;
                                        next_id += 1;
                                        let items = read_hmenu_items(
                                            hmenu,
                                            &cm,
                                            cm2.as_ref(),
                                            cm3.as_ref(),
                                            0,
                                        );
                                        active = Some(LiveSession {
                                            id: sid,
                                            cm,
                                            cm2,
                                            cm3,
                                            hmenu,
                                            owner_hwnd: owner,
                                        });
                                        let _ = reply.send(Ok(ShellMenuSnapshotDto {
                                            session_id: sid,
                                            items,
                                        }));
                                    }
                                    Err(e) => {
                                        let _ = reply.send(Err(e));
                                    }
                                }
                            }
                            StaRequest::Invoke {
                                session_id,
                                command_id,
                                reply,
                            } => {
                                let res = if let Some(sess) = active.as_ref() {
                                    if sess.id != session_id {
                                        Err("Context menu session expired".to_string())
                                    } else {
                                        invoke_command_id(&sess.cm, sess.owner_hwnd, command_id)
                                    }
                                } else {
                                    Err("No active shell context menu session".to_string())
                                };
                                active = None;
                                let _ = reply.send(res);
                            }
                            StaRequest::Close { session_id } => {
                                if active.as_ref().is_some_and(|s| s.id == session_id) {
                                    active = None;
                                }
                            }
                            StaRequest::ShowClassic {
                                root,
                                relative_paths,
                                owner_hwnd_raw,
                                reply,
                            } => {
                                active = None;
                                let owner = if owner_hwnd_raw != 0 {
                                    HWND(owner_hwnd_raw as *mut _)
                                } else {
                                    helper_hwnd
                                };
                                let res = run_classic_menu(
                                    &root,
                                    &relative_paths,
                                    helper_hwnd,
                                    owner,
                                );
                                let _ = reply.send(res);
                            }
                        }
                    }

                    active = None;
                    if !helper_hwnd.0.is_null() {
                        let _ = DestroyWindow(helper_hwnd);
                    }
                })
                .expect("failed to spawn shell-menu-sta thread");
            tx
        })
    }

    unsafe fn create_helper_window() -> HWND {
        let class_name: Vec<u16> = "TeamremcoShellMenuHost"
            .encode_utf16()
            .chain(std::iter::once(0))
            .collect();
        let wc = WNDCLASSW {
            lpfnWndProc: Some(helper_wnd_proc),
            lpszClassName: PCWSTR(class_name.as_ptr()),
            ..Default::default()
        };
        let _ = RegisterClassW(&wc);
        CreateWindowExW(
            WINDOW_EX_STYLE(0),
            PCWSTR(class_name.as_ptr()),
            PCWSTR::null(),
            WS_POPUP,
            0,
            0,
            0,
            0,
            HWND::default(),
            HMENU::default(),
            None,
            None,
        )
        .unwrap_or_default()
    }

    fn to_wide_z(s: &str) -> Vec<u16> {
        s.encode_utf16().chain(std::iter::once(0)).collect()
    }

    fn path_to_wide_z(p: &Path) -> Vec<u16> {
        p.as_os_str()
            .encode_wide()
            .chain(std::iter::once(0))
            .collect()
    }

    unsafe fn build_shell_menu(
        root: &Path,
        relative_paths: &[String],
        owner_hwnd: HWND,
    ) -> Result<(IContextMenu, Option<IContextMenu2>, Option<IContextMenu3>, HMENU), String> {
        if relative_paths.is_empty() {
            return Err("No items selected".to_string());
        }

        // Resolve the immediate parent folder so items inside subfolder tabs bind cleanly
        // to their direct IShellFolder before GetUIObjectOf. Normalize forward slashes to
        // backslashes for Win32 SHParseDisplayName.
        let first_norm = relative_paths[0].replace('/', "\\");
        let first_full = root.join(&first_norm);
        let effective_parent = first_full.parent().unwrap_or(root);
        let parent_wide = path_to_wide_z(effective_parent);
        let mut parent_pidl: *mut ITEMIDLIST = std::ptr::null_mut();
        SHParseDisplayName(
            PCWSTR(parent_wide.as_ptr()),
            None,
            &mut parent_pidl,
            0,
            None,
        )
        .map_err(|e| format!("Could not resolve folder in Shell: {e}"))?;

        let desktop = SHGetDesktopFolder()
            .map_err(|e| format!("SHGetDesktopFolder failed: {e}"))?;
        let parent_folder_res: Result<IShellFolder, _> =
            desktop.BindToObject(parent_pidl as *const ITEMIDLIST, None);
        CoTaskMemFree(Some(parent_pidl as *const _));
        let parent_folder =
            parent_folder_res.map_err(|e| format!("BindToObject failed: {e}"))?;

        let mut child_pidls: Vec<*mut ITEMIDLIST> = Vec::with_capacity(relative_paths.len());
        for rel in relative_paths {
            let leaf = Path::new(rel)
                .file_name()
                .map(|n| n.to_string_lossy().to_string())
                .unwrap_or_else(|| rel.clone());
            let wide = to_wide_z(&leaf);
            let mut child_pidl: *mut ITEMIDLIST = std::ptr::null_mut();
            let mut attrs = 0u32;
            if parent_folder
                .ParseDisplayName(
                    HWND::default(),
                    None,
                    PCWSTR(wide.as_ptr()),
                    None,
                    &mut child_pidl,
                    &mut attrs,
                )
                .is_ok()
                && !child_pidl.is_null()
            {
                child_pidls.push(child_pidl);
            }
        }

        if child_pidls.is_empty() {
            return Err("Selected files could not be resolved in Windows Shell".to_string());
        }

        let const_pidls: Vec<*const ITEMIDLIST> =
            child_pidls.iter().map(|p| *p as *const ITEMIDLIST).collect();
        let cm_res: Result<IContextMenu, _> =
            parent_folder.GetUIObjectOf(owner_hwnd, &const_pidls, None);

        for pidl in child_pidls {
            CoTaskMemFree(Some(pidl as *const _));
        }

        let cm = cm_res.map_err(|e| format!("GetUIObjectOf(IContextMenu) failed: {e}"))?;
        let cm2 = cm.cast::<IContextMenu2>().ok();
        let cm3 = cm.cast::<IContextMenu3>().ok();

        let hmenu =
            CreatePopupMenu().map_err(|e| format!("CreatePopupMenu failed: {e}"))?;

        let hr = cm.QueryContextMenu(hmenu, 0, CMD_FIRST, CMD_LAST, CMF_NORMAL | CMF_EXPLORE);
        if hr.is_err() {
            let _ = DestroyMenu(hmenu);
            return Err(format!("QueryContextMenu failed: {hr:?}"));
        }

        Ok((cm, cm2, cm3, hmenu))
    }

    unsafe fn query_canonical_verb(cm: &IContextMenu, cmd_id: u32) -> Option<String> {
        if cmd_id < CMD_FIRST || cmd_id > CMD_LAST {
            return None;
        }
        let offset = (cmd_id - CMD_FIRST) as usize;
        let mut buf = [0u8; 128];
        if cm
            .GetCommandString(
                offset,
                GCS_VERBA,
                None,
                windows::core::PSTR(buf.as_mut_ptr()),
                buf.len() as u32,
            )
            .is_ok()
        {
            let end = buf.iter().position(|&b| b == 0).unwrap_or(buf.len());
            let s = String::from_utf8_lossy(&buf[..end]).trim().to_lowercase();
            if !s.is_empty() {
                return Some(s);
            }
        }
        None
    }

    unsafe fn hbitmap_to_png_data_url(hbmp: HBITMAP) -> Option<String> {
        let raw = hbmp.0 as isize;
        // Skip Win32 sentinel HBMMENU_* values (-1..=11)
        if raw <= 11 && raw >= -1 {
            return None;
        }

        let mut bmp = BITMAP::default();
        let got = GetObjectW(
            hbmp,
            std::mem::size_of::<BITMAP>() as i32,
            Some(&mut bmp as *mut _ as *mut _),
        );
        if got == 0 || bmp.bmWidth <= 0 || bmp.bmHeight <= 0 || bmp.bmWidth > 64 || bmp.bmHeight > 64
        {
            return None;
        }

        let w = bmp.bmWidth as u32;
        let h = bmp.bmHeight as u32;
        let mut bmi = BITMAPINFO {
            bmiHeader: BITMAPINFOHEADER {
                biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
                biWidth: bmp.bmWidth,
                biHeight: -bmp.bmHeight,
                biPlanes: 1,
                biBitCount: 32,
                biCompression: BI_RGB.0,
                ..Default::default()
            },
            ..Default::default()
        };

        let mut pixels = vec![0u8; (w * h * 4) as usize];
        let hdc = CreateCompatibleDC(None);
        let lines = GetDIBits(
            hdc,
            hbmp,
            0,
            h,
            Some(pixels.as_mut_ptr() as *mut _),
            &mut bmi,
            DIB_RGB_COLORS,
        );
        let _ = DeleteDC(hdc);
        if lines == 0 {
            return None;
        }

        let mut has_alpha = false;
        for chunk in pixels.chunks_exact_mut(4) {
            chunk.swap(0, 2); // BGRA -> RGBA
            if chunk[3] != 0 {
                has_alpha = true;
            }
        }
        // Some older 32-bit shell icons leave alpha byte 0 even for opaque pixels
        if !has_alpha {
            for chunk in pixels.chunks_exact_mut(4) {
                if chunk[0] != 0 || chunk[1] != 0 || chunk[2] != 0 {
                    chunk[3] = 255;
                }
            }
        }

        let img = ImageBuffer::<Rgba<u8>, _>::from_raw(w, h, pixels)?;
        let mut out = Cursor::new(Vec::new());
        img.write_to(&mut out, image::ImageFormat::Png).ok()?;
        Some(format!("data:image/png;base64,{}", BASE64.encode(out.into_inner())))
    }

    fn clean_mnemonic(raw: &str) -> String {
        // Strip Win32 accelerator ampersands ("&Open" -> "Open", "A && B" -> "A & B")
        let mut out = String::with_capacity(raw.len());
        let mut chars = raw.chars().peekable();
        while let Some(c) = chars.next() {
            if c == '&' {
                if chars.peek() == Some(&'&') {
                    out.push('&');
                    chars.next();
                }
            } else {
                out.push(c);
            }
        }
        // Strip trailing tab shortcut hints from shell text ("Copy\tCtrl+C")
        out.split('\t').next().unwrap_or(&out).trim().to_string()
    }

    unsafe fn read_hmenu_items(
        hmenu: HMENU,
        cm: &IContextMenu,
        cm2: Option<&IContextMenu2>,
        cm3: Option<&IContextMenu3>,
        depth: u8,
    ) -> Vec<ShellMenuItemDto> {
        let count = GetMenuItemCount(hmenu);
        if count <= 0 {
            return Vec::new();
        }

        let mut items = Vec::with_capacity(count as usize);

        for idx in 0..(count as u32) {
            let mut mii = MENUITEMINFOW {
                cbSize: std::mem::size_of::<MENUITEMINFOW>() as u32,
                fMask: MIIM_ID | MIIM_FTYPE | MIIM_STATE | MIIM_SUBMENU | MIIM_STRING | MIIM_BITMAP,
                ..Default::default()
            };

            if GetMenuItemInfoW(hmenu, idx, true, &mut mii).is_err() {
                continue;
            }

            if (mii.fType & MFT_SEPARATOR) == MFT_SEPARATOR {
                // Avoid duplicate/leading separators
                if !items.is_empty() && !items.last().is_some_and(|i: &ShellMenuItemDto| i.is_separator) {
                    items.push(ShellMenuItemDto {
                        id: 0,
                        label: String::new(),
                        verb: None,
                        is_separator: true,
                        disabled: false,
                        is_default: false,
                        icon_data_url: None,
                        children: Vec::new(),
                    });
                }
                continue;
            }

            let label = if mii.cch > 0 {
                let mut text_buf = vec![0u16; (mii.cch + 1) as usize];
                let mut mii_text = MENUITEMINFOW {
                    cbSize: std::mem::size_of::<MENUITEMINFOW>() as u32,
                    fMask: MIIM_STRING,
                    dwTypeData: PWSTR(text_buf.as_mut_ptr()),
                    cch: text_buf.len() as u32,
                    ..Default::default()
                };
                if GetMenuItemInfoW(hmenu, idx, true, &mut mii_text).is_ok() {
                    let len = text_buf.iter().position(|&c| c == 0).unwrap_or(text_buf.len());
                    clean_mnemonic(&String::from_utf16_lossy(&text_buf[..len]))
                } else {
                    String::new()
                }
            } else {
                String::new()
            };

            // Filter empty legacy owner-drawn items without readable labels
            if label.is_empty() {
                continue;
            }

            let disabled = (mii.fState & (MFS_DISABLED | MFS_GRAYED)).0 != 0;
            let is_default = (mii.fState & MFS_DEFAULT) == MFS_DEFAULT;
            let icon_data_url = if !mii.hbmpItem.0.is_null() {
                hbitmap_to_png_data_url(mii.hbmpItem)
            } else {
                None
            };

            let mut children = Vec::new();
            if !mii.hSubMenu.0.is_null() && depth < 2 {
                // Notify shell extension to lazily populate submenus like "Open with" & "Send to"
                let wp = WPARAM(mii.hSubMenu.0 as usize);
                let lp = LPARAM(idx as isize);
                if let Some(c3) = cm3 {
                    let _ = c3.HandleMenuMsg2(WM_INITMENUPOPUP, wp, lp, None);
                } else if let Some(c2) = cm2 {
                    let _ = c2.HandleMenuMsg(WM_INITMENUPOPUP, wp, lp);
                }
                children = read_hmenu_items(mii.hSubMenu, cm, cm2, cm3, depth + 1);
            }

            let verb = if children.is_empty() {
                query_canonical_verb(cm, mii.wID)
            } else {
                None
            };

            items.push(ShellMenuItemDto {
                id: mii.wID,
                label,
                verb,
                is_separator: false,
                disabled,
                is_default,
                icon_data_url,
                children,
            });
        }

        while items.last().is_some_and(|i| i.is_separator) {
            items.pop();
        }
        items
    }

    unsafe fn invoke_command_id(
        cm: &IContextMenu,
        owner_hwnd: HWND,
        cmd_id: u32,
    ) -> Result<String, String> {
        if cmd_id < CMD_FIRST || cmd_id > CMD_LAST {
            return Err("Invalid Windows Shell menu command".to_string());
        }
        let offset = (cmd_id - CMD_FIRST) as usize;
        let ici = CMINVOKECOMMANDINFO {
            cbSize: std::mem::size_of::<CMINVOKECOMMANDINFO>() as u32,
            fMask: 0,
            hwnd: owner_hwnd,
            lpVerb: PCSTR(offset as *const u8),
            nShow: SW_SHOWNORMAL.0,
            ..Default::default()
        };
        cm.InvokeCommand(&ici)
            .map_err(|e| format!("Windows Shell command failed: {e}"))?;
        Ok("Executed Windows action".to_string())
    }

    unsafe fn run_classic_menu(
        root: &Path,
        relative_paths: &[String],
        helper_hwnd: HWND,
        owner_hwnd: HWND,
    ) -> Result<Option<String>, String> {
        let (cm, cm2, cm3, hmenu) = build_shell_menu(root, relative_paths, owner_hwnd)?;
        let mut pt = POINT::default();
        let _ = GetCursorPos(&mut pt);
        let _ = SetForegroundWindow(helper_hwnd);

        ACTIVE_TRACKING_CM.with(|cell| {
            *cell.borrow_mut() = Some((cm2.clone(), cm3.clone()));
        });

        let selected = TrackPopupMenuEx(
            hmenu,
            (TPM_RETURNCMD | TPM_RIGHTBUTTON | TPM_LEFTALIGN | TPM_TOPALIGN).0,
            pt.x,
            pt.y,
            helper_hwnd,
            None,
        );

        ACTIVE_TRACKING_CM.with(|cell| {
            *cell.borrow_mut() = None;
        });

        let outcome = if selected.0 > 0 {
            let cmd_id = selected.0 as u32;
            let verb = query_canonical_verb(&cm, cmd_id);
            if verb.as_deref() == Some("rename") {
                Ok(Some("rename".to_string()))
            } else {
                invoke_command_id(&cm, owner_hwnd, cmd_id).map(|m| Some(m))
            }
        } else {
            Ok(None)
        };

        let _ = DestroyMenu(hmenu);
        outcome
    }

    pub fn query_shell_menu(
        root: PathBuf,
        relative_paths: Vec<String>,
        owner_hwnd_raw: isize,
    ) -> Result<ShellMenuSnapshotDto, String> {
        let (tx, rx) = mpsc::channel();
        get_sta_sender()
            .send(StaRequest::Query {
                root,
                relative_paths,
                owner_hwnd_raw,
                reply: tx,
            })
            .map_err(|_| "Shell menu service unavailable".to_string())?;
        rx.recv()
            .map_err(|_| "Shell menu query cancelled".to_string())?
    }

    pub fn invoke_shell_menu_item(session_id: u64, command_id: u32) -> Result<String, String> {
        let (tx, rx) = mpsc::channel();
        get_sta_sender()
            .send(StaRequest::Invoke {
                session_id,
                command_id,
                reply: tx,
            })
            .map_err(|_| "Shell menu service unavailable".to_string())?;
        rx.recv()
            .map_err(|_| "Shell menu invoke cancelled".to_string())?
    }

    pub fn close_shell_menu(session_id: u64) {
        let _ = get_sta_sender().send(StaRequest::Close { session_id });
    }

    pub fn show_classic_shell_menu(
        root: PathBuf,
        relative_paths: Vec<String>,
        owner_hwnd_raw: isize,
    ) -> Result<Option<String>, String> {
        let (tx, rx) = mpsc::channel();
        get_sta_sender()
            .send(StaRequest::ShowClassic {
                root,
                relative_paths,
                owner_hwnd_raw,
                reply: tx,
            })
            .map_err(|_| "Shell menu service unavailable".to_string())?;
        rx.recv()
            .map_err(|_| "Classic shell menu cancelled".to_string())?
    }
}

#[cfg(windows)]
pub use win_impl::{
    close_shell_menu, invoke_shell_menu_item, query_shell_menu, show_classic_shell_menu,
};

#[cfg(not(windows))]
pub fn query_shell_menu(
    _root: PathBuf,
    _relative_paths: Vec<String>,
    _owner_hwnd_raw: isize,
) -> Result<ShellMenuSnapshotDto, String> {
    Ok(ShellMenuSnapshotDto {
        session_id: 0,
        items: Vec::new(),
    })
}

#[cfg(not(windows))]
pub fn invoke_shell_menu_item(_session_id: u64, _command_id: u32) -> Result<String, String> {
    Err("Windows Shell context menu is only available on Windows".to_string())
}

#[cfg(not(windows))]
pub fn close_shell_menu(_session_id: u64) {}

#[cfg(not(windows))]
pub fn show_classic_shell_menu(
    _root: PathBuf,
    _relative_paths: Vec<String>,
    _owner_hwnd_raw: isize,
) -> Result<Option<String>, String> {
    Ok(None)
}
