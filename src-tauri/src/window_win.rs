use crate::persistence::{self, WindowBounds};
use tauri::WebviewWindow;

/// Size and position the window to fill the primary display work area
/// cleanly above the Windows taskbar (used when maximized or on first launch).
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
        let width = (rect.right - rect.left).max(900) as u32;
        let height = (rect.bottom - rect.top).max(560) as u32;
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

/// Restores saved window size/position across ultrawides and Snap Layouts,
/// falling back to the primary display work area on first launch.
pub fn restore_window_bounds(window: &WebviewWindow, bounds: Option<&WindowBounds>) {
    match bounds {
        Some(b) if !b.maximized && b.width >= 900 && b.height >= 560 => {
            let _ = window.unmaximize();
            let _ = window.set_position(tauri::PhysicalPosition::new(b.x, b.y));
            let _ = window.set_size(tauri::PhysicalSize::new(b.width, b.height));
        }
        Some(b) if b.maximized => {
            let _ = window.maximize();
        }
        _ => {
            fit_to_work_area(window);
        }
    }
}

pub fn capture_and_save_bounds(window: &WebviewWindow) {
    let maximized = window.is_maximized().unwrap_or(false);
    let minimized = window.is_minimized().unwrap_or(false);
    if minimized {
        return;
    }
    if let (Ok(pos), Ok(size)) = (window.outer_position(), window.outer_size()) {
        if size.width >= 900 && size.height >= 560 {
            persistence::save_window_bounds(WindowBounds {
                x: pos.x,
                y: pos.y,
                width: size.width,
                height: size.height,
                maximized,
            });
        }
    }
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
        let _ = window.set_focus();
    }
}
