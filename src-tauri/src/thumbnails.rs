use crate::persistence;
use base64::engine::general_purpose::STANDARD as BASE64;
use base64::Engine;
use sha2::{Digest, Sha256};
use std::fs;
use std::path::Path;

fn cache_key(path: &Path, modified_ms: u64, cache_only: bool, thumbnail_only: bool) -> String {
    let mut hasher = Sha256::new();
    hasher.update(b"v2:");
    hasher.update(path.to_string_lossy().as_bytes());
    hasher.update(modified_ms.to_le_bytes());
    hasher.update([u8::from(cache_only), u8::from(thumbnail_only)]);
    let digest = hex::encode(hasher.finalize());
    digest[..20].to_string()
}

pub fn image_data_url_if_small(path: &Path, ext_upper: &str) -> Option<String> {
    let mime = match ext_upper {
        "PNG" => "image/png",
        "JPG" | "JPEG" => "image/jpeg",
        "WEBP" => "image/webp",
        "GIF" => "image/gif",
        "BMP" => "image/bmp",
        "SVG" => "image/svg+xml",
        _ => return None,
    };
    let meta = fs::metadata(path).ok()?;
    if meta.len() == 0 || meta.len() > 4 * 1024 * 1024 {
        return None;
    }
    let bytes = fs::read(path).ok()?;
    Some(format!("data:{mime};base64,{}", BASE64.encode(bytes)))
}

#[cfg(windows)]
pub fn shell_thumbnail_data_url(
    path: &Path,
    modified_ms: u64,
    cache_only: bool,
    thumbnail_only: bool,
) -> Option<String> {
    let cache_dir = persistence::thumbnail_cache_dir().ok()?;
    let cache_file = cache_dir.join(format!(
        "{}.png",
        cache_key(path, modified_ms, cache_only, thumbnail_only)
    ));
    if let Ok(cached_bytes) = fs::read(&cache_file) {
        return Some(format!("data:image/png;base64,{}", BASE64.encode(cached_bytes)));
    }

    let png_bytes = extract_win32_thumbnail_png(path, 256, cache_only, thumbnail_only)?;
    let _ = fs::write(&cache_file, &png_bytes);
    Some(format!("data:image/png;base64,{}", BASE64.encode(png_bytes)))
}

#[cfg(not(windows))]
pub fn shell_thumbnail_data_url(
    _path: &Path,
    _modified_ms: u64,
    _cache_only: bool,
    _thumbnail_only: bool,
) -> Option<String> {
    let _ = cache_key;
    let _ = persistence::thumbnail_cache_dir;
    None
}

#[cfg(windows)]
fn extract_win32_thumbnail_png(
    path: &Path,
    size: i32,
    cache_only: bool,
    thumbnail_only: bool,
) -> Option<Vec<u8>> {
    use image::{ImageBuffer, Rgba};
    use std::io::Cursor;
    use std::os::windows::ffi::OsStrExt;
    use windows::core::PCWSTR;
    use windows::Win32::Foundation::SIZE;
    use windows::Win32::Graphics::Gdi::{
        CreateCompatibleDC, DeleteDC, DeleteObject, GetDIBits, GetObjectW, BITMAP, BITMAPINFO,
        BITMAPINFOHEADER, BI_RGB, DIB_RGB_COLORS,
    };
    use windows::Win32::System::Com::{CoInitializeEx, CoUninitialize, COINIT_APARTMENTTHREADED};
    use windows::Win32::UI::Shell::{
        IShellItemImageFactory, SHCreateItemFromParsingName, SIIGBF_BIGGERSIZEOK,
        SIIGBF_INCACHEONLY, SIIGBF_RESIZETOFIT, SIIGBF_THUMBNAILONLY,
    };

    let wide: Vec<u16> = path
        .as_os_str()
        .encode_wide()
        .chain(std::iter::once(0))
        .collect();

    unsafe {
        let com_hr = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
        let com_inited = com_hr.is_ok();

        let result = (|| -> Option<Vec<u8>> {
            let factory: IShellItemImageFactory =
                SHCreateItemFromParsingName(PCWSTR(wide.as_ptr()), None).ok()?;

            // For OneDrive cloud-only placeholders, SIIGBF_INCACHEONLY prevents
            // triggering unwanted cloud downloads during directory scans.
            // For regular files (not .lnk/.url shortcuts), SIIGBF_THUMBNAILONLY ensures
            // Windows only returns real content previews (photos, videos, PDFs, embedded doc
            // thumbnails) instead of blown-up generic OS app icons (e.g. Excel / Zip).
            let base_flags = if cache_only {
                SIIGBF_RESIZETOFIT | SIIGBF_INCACHEONLY
            } else {
                SIIGBF_RESIZETOFIT | SIIGBF_BIGGERSIZEOK
            };
            let flags = if thumbnail_only {
                base_flags | SIIGBF_THUMBNAILONLY
            } else {
                base_flags
            };

            let hbitmap = factory
                .GetImage(SIZE { cx: size, cy: size }, flags)
                .ok()?;

            let mut bmp = BITMAP::default();
            let got = GetObjectW(
                hbitmap,
                std::mem::size_of::<BITMAP>() as i32,
                Some(&mut bmp as *mut _ as *mut _),
            );
            if got == 0 || bmp.bmWidth <= 0 || bmp.bmHeight <= 0 {
                let _ = DeleteObject(hbitmap);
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
                hbitmap,
                0,
                h,
                Some(pixels.as_mut_ptr() as *mut _),
                &mut bmi,
                DIB_RGB_COLORS,
            );
            let _ = DeleteDC(hdc);
            let _ = DeleteObject(hbitmap);
            if lines == 0 {
                return None;
            }

            for chunk in pixels.chunks_exact_mut(4) {
                chunk.swap(0, 2);
            }

            let img = ImageBuffer::<Rgba<u8>, _>::from_raw(w, h, pixels)?;
            let mut out = Cursor::new(Vec::new());
            img.write_to(&mut out, image::ImageFormat::Png).ok()?;
            Some(out.into_inner())
        })();

        if com_inited {
            CoUninitialize();
        }
        result
    }
}
