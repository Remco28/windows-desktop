use tauri::WebviewWindow;

/// Size and position the non-resizable window so it fills the primary display
/// work area cleanly above the Windows taskbar (taskbar stays always visible).
#[cfg(windows)]
pub fn fit_to_work_area(window: &WebviewWindow) {
    use windows::Win32::Foundation::RECT;
    use windows::Win32::UI::WindowsAndMessaging::{
        SystemParametersInfoW, SPI_GETWORKAREA, SYSTEM_PARAMETERS_INFO_UPDATE_FLAGS,
    };

    let mut rect = RECT::default();
    let ok = unsafe {
        SystemParametersInfoW(
            SPI_GETWORKAREA,
            0,
            Some(&mut rect as *mut _ as *mut _),
            SYSTEM_PARAMETERS_INFO_UPDATE_FLAGS(0),
        )
        .is_ok()
    };

    if ok {
        let width = (rect.right - rect.left).max(800) as u32;
        let height = (rect.bottom - rect.top).max(600) as u32;
        let _ = window.unmaximize();
        let _ = window.set_position(tauri::PhysicalPosition::new(rect.left, rect.top));
        let _ = window.set_size(tauri::PhysicalSize::new(width, height));
    } else {
        let _ = window.maximize();
    }
}

#[cfg(not(windows))]
pub fn fit_to_work_area(window: &WebviewWindow) {
    let _ = window.maximize();
}

pub fn toggle_desk_window(window: &WebviewWindow) {
    let is_visible = window.is_visible().unwrap_or(false);
    let is_focused = window.is_focused().unwrap_or(false);
    let is_minimized = window.is_minimized().unwrap_or(false);

    if is_visible && is_focused && !is_minimized {
        let _ = window.minimize();
    } else {
        let _ = window.unminimize();
        let _ = window.show();
        fit_to_work_area(window);
        let _ = window.set_focus();
    }
}
