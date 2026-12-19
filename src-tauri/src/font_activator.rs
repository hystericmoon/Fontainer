use base64::Engine;
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::fs;
use std::io::{Cursor, Read};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Emitter, Manager};
use tokio::sync::Semaphore;

/// Serializes manifest reads/writes and OS font operations across concurrent IPC calls.
pub struct FontActivatorState {
    pub lock: Mutex<()>,
    pub session_only: AtomicBool,
    pub cancel_batch: AtomicBool,
    pub auto_prune_inactive: AtomicBool,
}

impl Default for FontActivatorState {
    fn default() -> Self {
        Self {
            lock: Mutex::new(()),
            session_only: AtomicBool::new(false),
            cancel_batch: AtomicBool::new(false),
            auto_prune_inactive: AtomicBool::new(false),
        }
    }
}

/// Immediately cancels any running batch Google Fonts / Drive activation.
#[tauri::command]
pub fn cancel_batch_activation(state: tauri::State<'_, FontActivatorState>) {
    state.cancel_batch.store(true, Ordering::Relaxed);
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GoogleFontStyleInput {
    pub weight: u16,
    pub italic: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InstalledFontFile {
    pub file_name: String,
    pub installed_path: String,
    pub registry_name: Option<String>,
    #[serde(default)]
    pub external_in_place: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ManifestFontEntry {
    pub font_id: String,
    pub display_name: String,
    pub source: String,
    #[serde(default)]
    pub temporary: bool,
    pub files: Vec<InstalledFontFile>,
}

#[derive(Debug, Default, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ActivatorManifest {
    version: u32,
    entries: HashMap<String, ManifestFontEntry>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OsFontStatus {
    pub platform: String,
    pub fonts_dir: String,
    pub active_font_ids: Vec<String>,
    pub active_file_count: usize,
    pub session_only: bool,
    pub temporary_count: usize,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ActivationResult {
    pub font_id: String,
    pub installed: bool,
    pub already_active: bool,
    pub file_count: usize,
    pub fonts_dir: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DeactivationResult {
    pub font_id: String,
    pub removed_files: usize,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ScannedSystemStyle {
    pub name: String,
    pub weight: u16,
    pub italic: bool,
    pub post_script_name: String,
    pub file_size_kb: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ScannedSystemFont {
    pub family: String,
    pub format: String,
    pub source_path: String,
    pub styles: Vec<ScannedSystemStyle>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DriveBatchFontItem {
    pub font_id: String,
    pub file_id: String,
    pub display_name: String,
    pub file_name: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BatchProgressPayload {
    pub phase: String,
    pub completed: usize,
    pub total: usize,
    pub current_name: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BatchActivationSummary {
    pub activated: usize,
    pub skipped: usize,
    pub failed: usize,
    pub auth_expired: bool,
    pub active_font_ids: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DetectedLocalDriveFolder {
    pub label: String,
    pub path: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ZeroCopyFolderResult {
    pub folder_path: String,
    pub activated_count: usize,
    pub fonts: Vec<ScannedSystemFont>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FontCacheStats {
    pub active_bytes: u64,
    pub inactive_bytes: u64,
    pub active_count: usize,
    pub inactive_count: usize,
    pub cache_dir: String,
    pub auto_prune_inactive: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PruneCacheResult {
    pub freed_bytes: u64,
    pub removed_folders: usize,
    pub active_bytes: u64,
    pub inactive_bytes: u64,
    pub inactive_count: usize,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AdobeCoreSyncHealth {
    pub platform: String,
    pub supported: bool,
    pub installed: bool,
    pub running: bool,
    pub entitlements_found: bool,
    pub entitlements_stale: bool,
    pub entitlements_age_hours: Option<u64>,
    pub healthy: bool,
    pub message: Option<String>,
}

#[derive(Debug, Default, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct CacheSettings {
    #[serde(default)]
    auto_prune_inactive: bool,
}

/// Returns the current OS platform label.
pub fn current_platform() -> &'static str {
    #[cfg(target_os = "macos")]
    {
        "macos"
    }
    #[cfg(target_os = "windows")]
    {
        "windows"
    }
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    {
        "linux"
    }
}

/// Returns the per-user OS fonts folder:
/// - macOS: ~/Library/Fonts
/// - Windows: %LOCALAPPDATA%\Microsoft\Windows\Fonts
/// - Linux fallback: ~/.local/share/fonts
pub fn resolve_os_fonts_dir() -> Result<PathBuf, String> {
    #[cfg(target_os = "macos")]
    {
        let home = dirs::home_dir().ok_or_else(|| "Unable to determine macOS home directory".to_string())?;
        Ok(home.join("Library").join("Fonts"))
    }
    #[cfg(target_os = "windows")]
    {
        let local_app_data = dirs::data_local_dir()
            .ok_or_else(|| "Unable to determine Windows LOCALAPPDATA directory".to_string())?;
        Ok(local_app_data.join("Microsoft").join("Windows").join("Fonts"))
    }
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    {
        let data_dir = dirs::data_local_dir()
            .or_else(|| dirs::home_dir().map(|h| h.join(".local").join("share")))
            .ok_or_else(|| "Unable to determine user fonts directory".to_string())?;
        Ok(data_dir.join("fonts"))
    }
}

fn resolve_manifest_path(app: &AppHandle) -> Result<PathBuf, String> {
    let data_dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Failed to resolve app data directory: {e}"))?;
    fs::create_dir_all(&data_dir)
        .map_err(|e| format!("Failed to create app data directory: {e}"))?;
    Ok(data_dir.join("activated_fonts_manifest.json"))
}

fn resolve_font_cache_root(app: &AppHandle) -> Result<PathBuf, String> {
    let data_dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Failed to resolve app data directory: {e}"))?;
    Ok(data_dir.join("font-cache"))
}

fn resolve_font_cache_dir(app: &AppHandle, safe_font_id: &str) -> Result<PathBuf, String> {
    let cache_dir = resolve_font_cache_root(app)?.join(safe_font_id);
    fs::create_dir_all(&cache_dir)
        .map_err(|e| format!("Failed to create font cache directory: {e}"))?;
    Ok(cache_dir)
}

fn resolve_cache_settings_path(app: &AppHandle) -> Result<PathBuf, String> {
    let data_dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Failed to resolve app data directory: {e}"))?;
    fs::create_dir_all(&data_dir)
        .map_err(|e| format!("Failed to create app data directory: {e}"))?;
    Ok(data_dir.join("cache_settings.json"))
}

fn load_cache_settings(path: &Path) -> CacheSettings {
    fs::read_to_string(path)
        .ok()
        .and_then(|raw| serde_json::from_str::<CacheSettings>(&raw).ok())
        .unwrap_or_default()
}

fn save_cache_settings(path: &Path, settings: &CacheSettings) -> Result<(), String> {
    let serialized = serde_json::to_string(settings)
        .map_err(|e| format!("Failed to serialize cache settings: {e}"))?;
    let tmp_path = path.with_extension("json.tmp");
    fs::write(&tmp_path, serialized)
        .map_err(|e| format!("Failed to write temporary cache settings: {e}"))?;
    fs::rename(&tmp_path, path).map_err(|e| format!("Failed to commit cache settings: {e}"))
}

/// Restores persisted cache settings (such as auto-prune on deactivation) during desktop startup.
pub fn init_cache_settings(app: &AppHandle) {
    let Ok(settings_path) = resolve_cache_settings_path(app) else {
        return;
    };
    let settings = load_cache_settings(&settings_path);
    if let Some(state) = app.try_state::<FontActivatorState>() {
        state
            .auto_prune_inactive
            .store(settings.auto_prune_inactive, Ordering::Relaxed);
    }
}

fn dir_size_bytes(dir: &Path) -> u64 {
    fn walk(path: &Path, depth: usize) -> u64 {
        if depth > 8 {
            return 0;
        }
        let Ok(entries) = fs::read_dir(path) else {
            return 0;
        };
        let mut total = 0u64;
        for entry in entries.flatten() {
            let Ok(ft) = entry.file_type() else {
                continue;
            };
            if ft.is_symlink() {
                continue;
            }
            if ft.is_dir() {
                total = total.saturating_add(walk(&entry.path(), depth + 1));
            } else if ft.is_file() {
                if let Ok(meta) = entry.metadata() {
                    total = total.saturating_add(meta.len());
                }
            }
        }
        total
    }
    walk(dir, 0)
}

/// Collects all direct `font-cache/<folder>` names currently referenced by `activated_fonts_manifest.json`.
fn collect_active_cache_folder_names(
    cache_root: &Path,
    manifest: &ActivatorManifest,
) -> HashSet<String> {
    let mut active = HashSet::with_capacity(manifest.entries.len());
    let canon_root = fs::canonicalize(cache_root).ok();

    for (font_id, entry) in &manifest.entries {
        active.insert(sanitize_segment(font_id));
        for file in &entry.files {
            let path = Path::new(&file.installed_path);
            if let Ok(rel) = path.strip_prefix(cache_root) {
                if let Some(std::path::Component::Normal(first)) = rel.components().next() {
                    active.insert(first.to_string_lossy().to_string());
                }
            } else if let Some(ref root_canon) = canon_root {
                if let Ok(canon_file) = fs::canonicalize(path) {
                    if let Ok(rel) = canon_file.strip_prefix(root_canon) {
                        if let Some(std::path::Component::Normal(first)) = rel.components().next() {
                            active.insert(first.to_string_lossy().to_string());
                        }
                    }
                }
            }
        }
    }
    active
}

fn compute_cache_stats(
    cache_root: &Path,
    manifest: &ActivatorManifest,
    auto_prune_inactive: bool,
) -> FontCacheStats {
    let mut active_bytes = 0u64;
    let mut inactive_bytes = 0u64;
    let mut active_count = 0usize;
    let mut inactive_count = 0usize;

    if cache_root.is_dir() {
        let active_folders = collect_active_cache_folder_names(cache_root, manifest);
        if let Ok(entries) = fs::read_dir(cache_root) {
            for entry in entries.flatten() {
                let Ok(ft) = entry.file_type() else {
                    continue;
                };
                if ft.is_symlink() || !ft.is_dir() {
                    continue;
                }
                let folder_name = entry.file_name().to_string_lossy().to_string();
                let size = dir_size_bytes(&entry.path());
                if active_folders.contains(&folder_name) {
                    active_bytes = active_bytes.saturating_add(size);
                    active_count += 1;
                } else {
                    inactive_bytes = inactive_bytes.saturating_add(size);
                    inactive_count += 1;
                }
            }
        }
    }

    FontCacheStats {
        active_bytes,
        inactive_bytes,
        active_count,
        inactive_count,
        cache_dir: cache_root.to_string_lossy().to_string(),
        auto_prune_inactive,
    }
}

/// Safely deletes only inactive subdirectories directly inside `cache_root`.
/// Never touches active fonts listed in `manifest` or external zero-copy folders outside `cache_root`.
fn prune_inactive_cache_dirs(
    cache_root: &Path,
    manifest: &ActivatorManifest,
) -> PruneCacheResult {
    let mut freed_bytes = 0u64;
    let mut removed_folders = 0usize;
    let mut active_bytes = 0u64;
    let mut inactive_bytes = 0u64;
    let mut inactive_count = 0usize;

    if cache_root.is_dir() {
        let active_folders = collect_active_cache_folder_names(cache_root, manifest);
        if let Ok(entries) = fs::read_dir(cache_root) {
            for entry in entries.flatten() {
                let Ok(ft) = entry.file_type() else {
                    continue;
                };
                if ft.is_symlink() || !ft.is_dir() {
                    continue;
                }
                let folder_name = entry.file_name().to_string_lossy().to_string();
                let path = entry.path();
                let size = dir_size_bytes(&path);
                if active_folders.contains(&folder_name) {
                    active_bytes = active_bytes.saturating_add(size);
                } else if fs::remove_dir_all(&path).is_ok() {
                    freed_bytes = freed_bytes.saturating_add(size);
                    removed_folders += 1;
                } else {
                    inactive_bytes = inactive_bytes.saturating_add(size);
                    inactive_count += 1;
                }
            }
        }
    }

    PruneCacheResult {
        freed_bytes,
        removed_folders,
        active_bytes,
        inactive_bytes,
        inactive_count,
    }
}

fn prune_single_cache_folder_if_unused(
    cache_root: &Path,
    manifest: &ActivatorManifest,
    font_id: &str,
) {
    if !cache_root.is_dir() {
        return;
    }
    let active_folders = collect_active_cache_folder_names(cache_root, manifest);
    let safe_id = sanitize_segment(font_id);
    if active_folders.contains(&safe_id) {
        return;
    }
    let candidate = cache_root.join(&safe_id);
    if let Ok(meta) = fs::symlink_metadata(&candidate) {
        if meta.is_dir() && !meta.file_type().is_symlink() {
            let _ = fs::remove_dir_all(&candidate);
        }
    }
}

pub fn sanitize_segment(raw: &str) -> String {
    let cleaned: String = raw
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '-' || c == '_' {
                c
            } else {
                '_'
            }
        })
        .collect();
    let trimmed = cleaned.trim_matches('_');
    if trimmed.is_empty() {
        "font".to_string()
    } else {
        trimmed.chars().take(96).collect()
    }
}

fn load_manifest(path: &Path) -> ActivatorManifest {
    match fs::read_to_string(path) {
        Ok(contents) => serde_json::from_str::<ActivatorManifest>(&contents).unwrap_or(ActivatorManifest {
            version: 1,
            entries: HashMap::new(),
        }),
        Err(_) => ActivatorManifest {
            version: 1,
            entries: HashMap::new(),
        },
    }
}

fn save_manifest(path: &Path, manifest: &ActivatorManifest) -> Result<(), String> {
    let serialized = serde_json::to_string(manifest)
        .map_err(|e| format!("Failed to serialize font manifest: {e}"))?;
    let tmp_path = path.with_extension("json.tmp");
    fs::write(&tmp_path, serialized)
        .map_err(|e| format!("Failed to write temporary manifest: {e}"))?;
    fs::rename(&tmp_path, path).map_err(|e| format!("Failed to commit manifest: {e}"))
}

// ============================================================================
// Platform-Specific OS Registration (macOS CoreText & Windows GDI + HKCU Reg)
// ============================================================================

#[cfg(target_os = "macos")]
mod platform_os {
    use std::ffi::c_void;
    use std::os::unix::ffi::OsStrExt;
    use std::path::{Path, PathBuf};
    use std::ptr;

    const K_CT_FONT_MANAGER_SCOPE_PERSISTENT: u32 = 2;

    #[link(name = "CoreFoundation", kind = "framework")]
    extern "C" {
        static kCFTypeArrayCallBacks: c_void;
        fn CFArrayCreate(
            allocator: *const c_void,
            values: *const *const c_void,
            num_values: isize,
            callbacks: *const c_void,
        ) -> *const c_void;
        fn CFURLCreateFromFileSystemRepresentation(
            allocator: *const c_void,
            buffer: *const u8,
            buf_len: isize,
            is_directory: u8,
        ) -> *const c_void;
        fn CFRelease(cf: *const c_void);
    }

    #[link(name = "CoreText", kind = "framework")]
    extern "C" {
        fn CTFontManagerRegisterFontsForURL(
            font_url: *const c_void,
            scope: u32,
            error: *mut *const c_void,
        ) -> u8;
        fn CTFontManagerUnregisterFontsForURL(
            font_url: *const c_void,
            scope: u32,
            error: *mut *const c_void,
        ) -> u8;
        fn CTFontManagerRegisterFontsForURLs(
            font_urls: *const c_void,
            scope: u32,
            errors: *mut *const c_void,
        ) -> u8;
        fn CTFontManagerUnregisterFontsForURLs(
            font_urls: *const c_void,
            scope: u32,
            errors: *mut *const c_void,
        ) -> u8;
    }

    fn with_cfurl_array(paths: &[PathBuf], f: impl FnOnce(*const c_void)) {
        if paths.is_empty() {
            return;
        }
        unsafe {
            let mut urls: Vec<*const c_void> = Vec::with_capacity(paths.len());
            for path in paths {
                let bytes = path.as_os_str().as_bytes();
                let url = CFURLCreateFromFileSystemRepresentation(
                    ptr::null(),
                    bytes.as_ptr(),
                    bytes.len() as isize,
                    0,
                );
                if !url.is_null() {
                    urls.push(url);
                }
            }
            if !urls.is_empty() {
                let arr = CFArrayCreate(
                    ptr::null(),
                    urls.as_ptr(),
                    urls.len() as isize,
                    &kCFTypeArrayCallBacks as *const c_void,
                );
                for url in urls {
                    CFRelease(url);
                }
                if !arr.is_null() {
                    f(arr);
                    CFRelease(arr);
                }
            }
        }
    }

    pub fn register_font(path: &Path, _display_name: &str) -> Result<Option<String>, String> {
        let bytes = path.as_os_str().as_bytes();
        unsafe {
            let url = CFURLCreateFromFileSystemRepresentation(
                ptr::null(),
                bytes.as_ptr(),
                bytes.len() as isize,
                0,
            );
            if url.is_null() {
                return Err(format!("Failed to create CFURL for {}", path.display()));
            }
            // Note: fontd watches ~/Library/Fonts automatically; CoreText registration makes the
            // font appear instantaneously in already-running apps. If fontd already registered it,
            // CTFontManagerRegisterFontsForURL returns false — that's harmless since the file is in place.
            let _ = CTFontManagerRegisterFontsForURL(
                url,
                K_CT_FONT_MANAGER_SCOPE_PERSISTENT,
                ptr::null_mut(),
            );
            CFRelease(url);
        }
        Ok(None)
    }

    pub fn register_fonts_batch(paths: &[PathBuf]) {
        with_cfurl_array(paths, |arr| unsafe {
            let _ = CTFontManagerRegisterFontsForURLs(
                arr,
                K_CT_FONT_MANAGER_SCOPE_PERSISTENT,
                ptr::null_mut(),
            );
        });
    }

    pub fn unregister_font(path: &Path, _registry_name: Option<&str>) {
        let bytes = path.as_os_str().as_bytes();
        unsafe {
            let url = CFURLCreateFromFileSystemRepresentation(
                ptr::null(),
                bytes.as_ptr(),
                bytes.len() as isize,
                0,
            );
            if !url.is_null() {
                let _ = CTFontManagerUnregisterFontsForURL(
                    url,
                    K_CT_FONT_MANAGER_SCOPE_PERSISTENT,
                    ptr::null_mut(),
                );
                CFRelease(url);
            }
        }
    }

    pub fn unregister_fonts_batch(items: &[(PathBuf, Option<String>)]) {
        let paths: Vec<PathBuf> = items.iter().map(|(p, _)| p.clone()).collect();
        with_cfurl_array(&paths, |arr| unsafe {
            let _ = CTFontManagerUnregisterFontsForURLs(
                arr,
                K_CT_FONT_MANAGER_SCOPE_PERSISTENT,
                ptr::null_mut(),
            );
        });
    }

    pub fn broadcast_font_change() {
        // CoreText notifies running macOS apps automatically.
    }
}

#[cfg(target_os = "windows")]
mod platform_os {
    use std::ffi::OsStr;
    use std::os::windows::ffi::OsStrExt;
    use std::path::{Path, PathBuf};
    use std::ptr;
    use windows_sys::Win32::Foundation::ERROR_SUCCESS;
    use windows_sys::Win32::Graphics::Gdi::{AddFontResourceW, RemoveFontResourceW};
    use windows_sys::Win32::System::Registry::{
        RegCloseKey, RegCreateKeyExW, RegDeleteValueW, RegOpenKeyExW, RegSetValueExW,
        HKEY, HKEY_CURRENT_USER, KEY_SET_VALUE, REG_OPTION_NON_VOLATILE, REG_SZ,
    };
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        SendMessageTimeoutW, HWND_BROADCAST, SMTO_ABORTIFHUNG, WM_FONTCHANGE,
    };

    const FONTS_REG_SUBKEY: &str = "SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Fonts";

    fn to_wide_null(s: &str) -> Vec<u16> {
        OsStr::new(s).encode_wide().chain(std::iter::once(0)).collect()
    }

    fn path_to_wide_null(path: &Path) -> Vec<u16> {
        path.as_os_str()
            .encode_wide()
            .chain(std::iter::once(0))
            .collect()
    }

    pub fn register_font(path: &Path, display_name: &str) -> Result<Option<String>, String> {
        let ext = path
            .extension()
            .and_then(|e| e.to_str())
            .unwrap_or("ttf")
            .to_ascii_lowercase();
        let format_suffix = if ext == "otf" { "OpenType" } else { "TrueType" };
        let stem = path
            .file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or(display_name);
        let reg_value_name = format!("{display_name} [{stem}] ({format_suffix})");

        let subkey_w = to_wide_null(FONTS_REG_SUBKEY);
        let value_name_w = to_wide_null(&reg_value_name);
        let full_path_w = path_to_wide_null(path);

        unsafe {
            let mut hkey: HKEY = ptr::null_mut();
            let status = RegCreateKeyExW(
                HKEY_CURRENT_USER,
                subkey_w.as_ptr(),
                0,
                ptr::null(),
                REG_OPTION_NON_VOLATILE,
                KEY_SET_VALUE,
                ptr::null(),
                &mut hkey,
                ptr::null_mut(),
            );
            if status == ERROR_SUCCESS {
                let byte_len = (full_path_w.len() * std::mem::size_of::<u16>()) as u32;
                let _ = RegSetValueExW(
                    hkey,
                    value_name_w.as_ptr(),
                    0,
                    REG_SZ,
                    full_path_w.as_ptr() as *const u8,
                    byte_len,
                );
                RegCloseKey(hkey);
            }

            let _ = AddFontResourceW(full_path_w.as_ptr());
        }

        Ok(Some(reg_value_name))
    }

    pub fn unregister_font(path: &Path, registry_name: Option<&str>) {
        let full_path_w = path_to_wide_null(path);
        unsafe {
            let _ = RemoveFontResourceW(full_path_w.as_ptr());

            if let Some(reg_name) = registry_name {
                let subkey_w = to_wide_null(FONTS_REG_SUBKEY);
                let value_name_w = to_wide_null(reg_name);
                let mut hkey: HKEY = ptr::null_mut();
                let status = RegOpenKeyExW(
                    HKEY_CURRENT_USER,
                    subkey_w.as_ptr(),
                    0,
                    KEY_SET_VALUE,
                    &mut hkey,
                );
                if status == ERROR_SUCCESS {
                    let _ = RegDeleteValueW(hkey, value_name_w.as_ptr());
                    RegCloseKey(hkey);
                }
            }
        }
    }

    pub fn unregister_fonts_batch(items: &[(PathBuf, Option<String>)]) {
        for (path, reg_name) in items {
            unregister_font(path, reg_name.as_deref());
        }
    }

    pub fn broadcast_font_change() {
        unsafe {
            let mut _result: usize = 0;
            let _ = SendMessageTimeoutW(
                HWND_BROADCAST,
                WM_FONTCHANGE,
                0,
                0,
                SMTO_ABORTIFHUNG,
                2000,
                &mut _result,
            );
        }
    }
}

#[cfg(not(any(target_os = "macos", target_os = "windows")))]
mod platform_os {
    use std::path::{Path, PathBuf};

    pub fn register_font(_path: &Path, _display_name: &str) -> Result<Option<String>, String> {
        Ok(None)
    }

    pub fn unregister_font(_path: &Path, _registry_name: Option<&str>) {}

    pub fn unregister_fonts_batch(_items: &[(PathBuf, Option<String>)]) {}

    pub fn broadcast_font_change() {
        let _ = std::process::Command::new("fc-cache").arg("-f").status();
    }
}

// ============================================================================
// Google Fonts CSS2 -> Direct .ttf URL Extractor
// ============================================================================

#[derive(Debug, Clone, PartialEq, Eq)]
struct ParsedGoogleFontFace {
    weight: String,
    italic: bool,
    url: String,
}

fn encode_google_family(family: &str) -> String {
    let mut out = String::with_capacity(family.len() + 8);
    for b in family.trim().bytes() {
        match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                out.push(b as char);
            }
            b' ' => out.push('+'),
            _ => {
                out.push_str(&format!("%{:02X}", b));
            }
        }
    }
    out
}

fn build_google_css2_url(family_name: &str, styles: &[GoogleFontStyleInput]) -> String {
    let encoded = encode_google_family(family_name);
    if styles.is_empty() {
        return format!("https://fonts.googleapis.com/css2?family={encoded}&display=swap");
    }

    let mut normal_weights: Vec<u16> = styles
        .iter()
        .filter(|s| !s.italic)
        .map(|s| s.weight.clamp(100, 900))
        .collect();
    normal_weights.sort_unstable();
    normal_weights.dedup();

    let mut italic_weights: Vec<u16> = styles
        .iter()
        .filter(|s| s.italic)
        .map(|s| s.weight.clamp(100, 900))
        .collect();
    italic_weights.sort_unstable();
    italic_weights.dedup();

    if italic_weights.is_empty() {
        if normal_weights.is_empty() {
            return format!("https://fonts.googleapis.com/css2?family={encoded}&display=swap");
        }
        let list: Vec<String> = normal_weights.iter().map(|w| w.to_string()).collect();
        format!(
            "https://fonts.googleapis.com/css2?family={encoded}:wght@{}&display=swap",
            list.join(";")
        )
    } else {
        let mut tuples: Vec<String> = Vec::new();
        for w in normal_weights {
            tuples.push(format!("0,{w}"));
        }
        for w in italic_weights {
            tuples.push(format!("1,{w}"));
        }
        format!(
            "https://fonts.googleapis.com/css2?family={encoded}:ital,wght@{}&display=swap",
            tuples.join(";")
        )
    }
}

fn extract_google_ttf_faces(css: &str) -> Vec<ParsedGoogleFontFace> {
    let mut faces = Vec::new();
    let mut seen_urls = HashSet::new();

    for block in css.split("@font-face").skip(1) {
        let body = match block.find('{') {
            Some(start) => match block[start + 1..].find('}') {
                Some(end) => &block[start + 1..start + 1 + end],
                None => continue,
            },
            None => continue,
        };

        let mut weight = "400".to_string();
        let mut italic = false;
        let mut found_url: Option<String> = None;

        for line in body.split(';') {
            let trimmed = line.trim();
            let lower = trimmed.to_ascii_lowercase();
            if lower.starts_with("font-weight:") {
                let val = trimmed["font-weight:".len()..].trim();
                let digits: String = val
                    .chars()
                    .take_while(|c| c.is_ascii_digit() || *c == ' ')
                    .collect();
                let clean = digits.trim().replace(' ', "-");
                if !clean.is_empty() {
                    weight = clean;
                }
            } else if lower.starts_with("font-style:") {
                let val = lower["font-style:".len()..].trim();
                italic = val.contains("italic") || val.contains("oblique");
            } else if lower.starts_with("src:") {
                if let Some(url_start) = trimmed.find("url(") {
                    let after = &trimmed[url_start + 4..];
                    if let Some(url_end) = after.find(')') {
                        let raw_url = after[..url_end].trim().trim_matches('"').trim_matches('\'');
                        if is_safe_google_font_asset_url(raw_url) {
                            found_url = Some(raw_url.to_string());
                        }
                    }
                }
            }
        }

        if let Some(url) = found_url {
            if seen_urls.insert(url.clone()) {
                faces.push(ParsedGoogleFontFace { weight, italic, url });
            }
        }
    }

    faces
}

fn is_safe_google_font_asset_url(url: &str) -> bool {
    let lower = url.to_ascii_lowercase();
    (lower.starts_with("https://fonts.gstatic.com/") || lower.starts_with("http://fonts.gstatic.com/"))
        && (lower.ends_with(".ttf") || lower.ends_with(".otf"))
}

/// Registers cached font files directly in-place on macOS (avoiding ~/Library/Fonts
/// floods and `fontd` CPU spikes) or copies them into the per-user Fonts folder on Windows/Linux.
fn register_cached_paths_in_os(
    fonts_dir: &Path,
    cache_dir: &Path,
    safe_font_id: &str,
    display_name: &str,
    file_names: &[String],
    broadcast: bool,
) -> Result<Vec<InstalledFontFile>, String> {
    #[cfg(not(target_os = "macos"))]
    fs::create_dir_all(fonts_dir)
        .map_err(|e| format!("Could not create OS Fonts directory {}: {e}", fonts_dir.display()))?;

    let mut installed = Vec::new();
    for cache_name in file_names {
        let cache_path = cache_dir.join(cache_name);
        if !cache_path.is_file() {
            continue;
        }
        #[cfg(target_os = "macos")]
        {
            let _ = fonts_dir;
            let _ = safe_font_id;
            let registry_name = platform_os::register_font(&cache_path, display_name)?;
            installed.push(InstalledFontFile {
                file_name: cache_name.clone(),
                installed_path: cache_path.to_string_lossy().to_string(),
                registry_name,
                external_in_place: true,
            });
        }
        #[cfg(not(target_os = "macos"))]
        {
            let file_name = format!("Fontainer_{safe_font_id}_{cache_name}");
            let dest_path = fonts_dir.join(&file_name);
            fs::copy(&cache_path, &dest_path)
                .map_err(|e| format!("Failed to copy font to {}: {e}", dest_path.display()))?;

            let registry_name = platform_os::register_font(&dest_path, display_name)?;
            installed.push(InstalledFontFile {
                file_name,
                installed_path: dest_path.to_string_lossy().to_string(),
                registry_name,
                external_in_place: false,
            });
        }
    }

    if broadcast && !installed.is_empty() {
        platform_os::broadcast_font_change();
    }
    Ok(installed)
}

fn list_cached_font_names(cache_dir: &Path) -> Vec<String> {
    let mut names = Vec::new();
    let Ok(entries) = fs::read_dir(cache_dir) else {
        return names;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        if !path.is_file() {
            continue;
        }
        let Ok(meta) = entry.metadata() else {
            continue;
        };
        if meta.len() == 0 {
            continue;
        }
        let Some(name) = path.file_name().and_then(|n| n.to_str()) else {
            continue;
        };
        let lower = name.to_ascii_lowercase();
        if lower.ends_with(".ttf") || lower.ends_with(".otf") {
            names.push(name.to_string());
        }
    }
    names.sort();
    names
}

const FORMAT_POLICY_MARKER: &str = ".format_policy_v2";
const GOOGLE_STYLE_CACHE_MARKER: &str = ".google_styles_v1";

/// Returns true when a cached Google Fonts folder appears stale (e.g. only 1 static Regular
/// file cached before v1.3.5 expanded variable weights, while more styles are now requested).
fn should_refresh_google_cache(
    cache_dir: &Path,
    cached_names: &[String],
    requested_styles: &[GoogleFontStyleInput],
) -> bool {
    if cached_names.is_empty() {
        return true;
    }
    if cache_dir.join(GOOGLE_STYLE_CACHE_MARKER).exists() {
        return false;
    }
    let mut unique_keys = HashSet::new();
    for s in requested_styles {
        unique_keys.insert((s.weight.clamp(100, 900), s.italic));
    }
    unique_keys.len() > cached_names.len()
}

/// Returns true when a font filename or path represents a Variable Font asset.
fn is_variable_font_path(path_or_name: &str) -> bool {
    let lower = path_or_name.to_ascii_lowercase();
    let file_name = lower.rsplit(['/', '\\']).next().unwrap_or(&lower);
    file_name.contains("variable")
        || file_name.contains('[')
        || file_name.ends_with("vf.ttf")
        || file_name.ends_with("-vf.ttf")
        || file_name.ends_with("_vf.ttf")
        || lower.contains("/variable/")
        || lower.contains("\\variable\\")
}

/// Removes cached `.ttf`/`.otf` files from `cache_dir` before replacing them with an upgraded format.
fn clear_cached_font_files(cache_dir: &Path) {
    let Ok(entries) = fs::read_dir(cache_dir) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        if !path.is_file() {
            continue;
        }
        let lower = entry.file_name().to_string_lossy().to_ascii_lowercase();
        if lower.ends_with(".ttf") || lower.ends_with(".otf") {
            let _ = fs::remove_file(path);
        }
    }
}

/// Returns true when a Fontshare cache holds legacy multi-file `.otf`s that haven't been checked
/// against the global Variable-First rule yet.
fn should_refresh_fontshare_cache(cache_dir: &Path, cached_names: &[String]) -> bool {
    if cache_dir.join(FORMAT_POLICY_MARKER).exists() {
        return false;
    }
    cached_names.len() > 1
        && cached_names
            .iter()
            .all(|name| name.to_ascii_lowercase().ends_with(".otf"))
}

/// Extracts desktop font files from a Fontshare zip package using the global Variable-First rule:
/// 1. Variable `.ttf` (keeps 1–2 files covering all weights),
/// 2. Static `.ttf` (when no Variable `.ttf` exists),
/// 3. Static `.otf` (fallback for OTF-only fonts),
/// skipping `WEB/` duplicates and `__MACOSX` metadata.
fn extract_fontshare_desktop_files(zip_bytes: &[u8]) -> Result<Vec<(String, Vec<u8>)>, String> {
    let mut archive = zip::ZipArchive::new(Cursor::new(zip_bytes))
        .map_err(|e| format!("Invalid Fontshare zip package: {e}"))?;

    let mut var_ttf_indices: Vec<(usize, String)> = Vec::new();
    let mut static_ttf_indices: Vec<(usize, String)> = Vec::new();
    let mut otf_indices: Vec<(usize, String)> = Vec::new();
    let mut seen_var_ttf = HashSet::new();
    let mut seen_static_ttf = HashSet::new();
    let mut seen_otf = HashSet::new();

    for i in 0..archive.len() {
        let Ok(entry) = archive.by_index(i) else {
            continue;
        };
        if entry.is_dir() {
            continue;
        }
        let raw_name = entry.name().to_string();
        let lower = raw_name.to_ascii_lowercase();
        if raw_name.contains("__MACOSX")
            || raw_name.contains("/.")
            || lower.contains("/web/")
            || lower.contains("\\web\\")
        {
            continue;
        }
        let ext = if lower.ends_with(".otf") {
            "otf"
        } else if lower.ends_with(".ttf") {
            "ttf"
        } else {
            continue;
        };
        let Some(file_name) = Path::new(&raw_name).file_name().and_then(|n| n.to_str()) else {
            continue;
        };
        let clean_name = sanitize_segment(
            Path::new(file_name)
                .file_stem()
                .and_then(|s| s.to_str())
                .unwrap_or("font"),
        );
        let cache_name = format!("{clean_name}.{ext}");
        let key = cache_name.to_ascii_lowercase();
        if ext == "ttf" {
            if is_variable_font_path(&raw_name) {
                if seen_var_ttf.insert(key) {
                    var_ttf_indices.push((i, cache_name));
                }
            } else if seen_static_ttf.insert(key) {
                static_ttf_indices.push((i, cache_name));
            }
        } else if seen_otf.insert(key) {
            otf_indices.push((i, cache_name));
        }
    }

    let chosen = if !var_ttf_indices.is_empty() {
        var_ttf_indices
    } else if !static_ttf_indices.is_empty() {
        static_ttf_indices
    } else {
        otf_indices
    };

    let mut out = Vec::with_capacity(chosen.len());
    for (idx, cache_name) in chosen {
        let Ok(mut entry) = archive.by_index(idx) else {
            continue;
        };
        let mut buf = Vec::new();
        if entry.read_to_end(&mut buf).is_ok() && buf.len() >= 256 {
            out.push((cache_name, buf));
        }
    }
    out.sort_by(|a, b| a.0.cmp(&b.0));
    Ok(out)
}

// ============================================================================
// Tauri IPC Commands
// ============================================================================

#[tauri::command]
pub async fn get_os_font_status(app: AppHandle) -> Result<OsFontStatus, String> {
    tokio::task::spawn_blocking(move || {
        let state = app.state::<FontActivatorState>();
        let _guard = state.lock.lock().map_err(|_| "Activator lock poisoned".to_string())?;
        let fonts_dir = resolve_os_fonts_dir()?;
        let manifest_path = resolve_manifest_path(&app)?;
        let mut manifest = load_manifest(&manifest_path);

        // Prune any entries whose files were manually deleted outside Fontainer
        let mut changed = false;
        manifest.entries.retain(|_, entry| {
            let all_exist = !entry.files.is_empty()
                && entry.files.iter().all(|f| Path::new(&f.installed_path).exists());
            if !all_exist {
                changed = true;
            }
            all_exist
        });

        if changed {
            let _ = save_manifest(&manifest_path, &manifest);
        }

        let mut active_font_ids: Vec<String> = manifest.entries.keys().cloned().collect();
        active_font_ids.sort();
        let active_file_count = manifest.entries.values().map(|e| e.files.len()).sum();
        let temporary_count = manifest.entries.values().filter(|e| e.temporary).count();

        Ok(OsFontStatus {
            platform: current_platform().to_string(),
            fonts_dir: fonts_dir.to_string_lossy().to_string(),
            active_font_ids,
            active_file_count,
            session_only: state.session_only.load(Ordering::Relaxed),
            temporary_count,
        })
    })
    .await
    .map_err(|e| format!("Failed checking OS font status: {e}"))?
}

/// One-time background macOS migration: moves legacy ~/Library/Fonts/Fontainer_* copies
/// to in-place `font-cache` registration using batched CoreText calls so the UI never freezes.
pub fn start_legacy_macos_migration(app: AppHandle) {
    #[cfg(target_os = "macos")]
    {
        tauri::async_runtime::spawn(async move {
            tokio::time::sleep(std::time::Duration::from_millis(1500)).await;
            let Ok(fonts_dir) = resolve_os_fonts_dir() else {
                return;
            };
            let Ok(manifest_path) = resolve_manifest_path(&app) else {
                return;
            };
            let Ok(data_dir) = app.path().app_data_dir() else {
                return;
            };
            let cache_root = data_dir.join("font-cache");

            loop {
                let app_clone = app.clone();
                let fonts_dir_clone = fonts_dir.clone();
                let manifest_path_clone = manifest_path.clone();
                let cache_root_clone = cache_root.clone();

                let migrated_more = tokio::task::spawn_blocking(move || -> bool {
                    let Some(state) = app_clone.try_state::<FontActivatorState>() else {
                        return false;
                    };
                    let Ok(_guard) = state.lock.lock() else {
                        return false;
                    };
                    let mut manifest = load_manifest(&manifest_path_clone);

                    struct PendingItem {
                        font_id: String,
                        file_idx: usize,
                        cache_name: String,
                        cache_path: PathBuf,
                        old_path: PathBuf,
                        reg_name: Option<String>,
                    }

                    let mut batch: Vec<PendingItem> = Vec::with_capacity(150);
                    'outer: for (fid, entry) in &manifest.entries {
                        let safe_id = sanitize_segment(fid);
                        let prefix = format!("Fontainer_{safe_id}_");
                        let entry_cache_dir = cache_root_clone.join(&safe_id);
                        for (idx, file) in entry.files.iter().enumerate() {
                            if file.external_in_place {
                                continue;
                            }
                            let old_path = PathBuf::from(&file.installed_path);
                            if !old_path.starts_with(&fonts_dir_clone) {
                                continue;
                            }
                            let cache_name = file
                                .file_name
                                .strip_prefix(&prefix)
                                .unwrap_or(&file.file_name)
                                .to_string();
                            let cache_path = entry_cache_dir.join(&cache_name);
                            if !cache_path.is_file() {
                                continue;
                            }
                            batch.push(PendingItem {
                                font_id: fid.clone(),
                                file_idx: idx,
                                cache_name,
                                cache_path,
                                old_path,
                                reg_name: file.registry_name.clone(),
                            });
                            if batch.len() >= 150 {
                                break 'outer;
                            }
                        }
                    }

                    if batch.is_empty() {
                        return false;
                    }

                    let new_paths: Vec<PathBuf> = batch.iter().map(|b| b.cache_path.clone()).collect();
                    let old_items: Vec<(PathBuf, Option<String>)> = batch
                        .iter()
                        .map(|b| (b.old_path.clone(), b.reg_name.clone()))
                        .collect();

                    platform_os::register_fonts_batch(&new_paths);
                    platform_os::unregister_fonts_batch(&old_items);

                    for item in batch {
                        let _ = fs::remove_file(&item.old_path);
                        if let Some(entry) = manifest.entries.get_mut(&item.font_id) {
                            if let Some(file) = entry.files.get_mut(item.file_idx) {
                                file.file_name = item.cache_name;
                                file.installed_path = item.cache_path.to_string_lossy().to_string();
                                file.external_in_place = true;
                            }
                        }
                    }

                    let _ = save_manifest(&manifest_path_clone, &manifest);
                    true
                })
                .await
                .unwrap_or(false);

                if !migrated_more {
                    break;
                }
                tokio::time::sleep(std::time::Duration::from_millis(40)).await;
            }
        });
    }
    #[cfg(not(target_os = "macos"))]
    let _ = app;
}

#[tauri::command]
pub fn set_session_only_mode(
    state: tauri::State<'_, FontActivatorState>,
    enabled: bool,
) -> bool {
    state.session_only.store(enabled, Ordering::Relaxed);
    enabled
}

/// Called automatically on app exit: unregisters & removes all temporary session-only fonts.
pub fn cleanup_temporary_fonts(app: &AppHandle) {
    let Ok(manifest_path) = resolve_manifest_path(app) else {
        return;
    };
    let Some(state) = app.try_state::<FontActivatorState>() else {
        return;
    };
    let Ok(_guard) = state.lock.lock() else {
        return;
    };
    let mut manifest = load_manifest(&manifest_path);
    let temp_ids: Vec<String> = manifest
        .entries
        .iter()
        .filter(|(_, e)| e.temporary)
        .map(|(k, _)| k.clone())
        .collect();
    if temp_ids.is_empty() {
        return;
    }
    for id in temp_ids {
        if let Some(entry) = manifest.entries.remove(&id) {
            for file in &entry.files {
                let path = Path::new(&file.installed_path);
                platform_os::unregister_font(path, file.registry_name.as_deref());
                if !file.external_in_place && path.exists() {
                    let _ = fs::remove_file(path);
                }
            }
        }
    }
    platform_os::broadcast_font_change();
    let _ = save_manifest(&manifest_path, &manifest);
}

#[tauri::command]
pub async fn activate_google_font(
    app: AppHandle,
    state: tauri::State<'_, FontActivatorState>,
    font_id: String,
    family_name: String,
    styles: Vec<GoogleFontStyleInput>,
) -> Result<ActivationResult, String> {
    let safe_id = sanitize_segment(&font_id);
    let fonts_dir = resolve_os_fonts_dir()?;
    let manifest_path = resolve_manifest_path(&app)?;
    let cache_dir = resolve_font_cache_dir(&app, &safe_id)?;

    // Check offline cache first and detect stale pre-v1.3.5 single-file variable Google caches
    let mut cached_names = list_cached_font_names(&cache_dir);
    let needs_cache_refresh = should_refresh_google_cache(&cache_dir, &cached_names, &styles);

    // Fast path: already active, on disk, and cache is not stale
    let mut stale_files_to_unregister: Vec<(PathBuf, Option<String>)> = Vec::new();
    {
        let _guard = state.lock.lock().map_err(|_| "Activator lock poisoned".to_string())?;
        let manifest = load_manifest(&manifest_path);
        if let Some(existing) = manifest.entries.get(&font_id) {
            if !existing.files.is_empty()
                && existing.files.iter().all(|f| Path::new(&f.installed_path).exists())
            {
                if !needs_cache_refresh {
                    return Ok(ActivationResult {
                        font_id,
                        installed: true,
                        already_active: true,
                        file_count: existing.files.len(),
                        fonts_dir: fonts_dir.to_string_lossy().to_string(),
                    });
                }
                stale_files_to_unregister = existing
                    .files
                    .iter()
                    .map(|f| (PathBuf::from(&f.installed_path), f.registry_name.clone()))
                    .collect();
            }
        }
    }

    if cached_names.is_empty() || needs_cache_refresh {
        let client = reqwest::Client::builder()
            .user_agent("Fontainer/1.0")
            .timeout(std::time::Duration::from_secs(20))
            .build()
            .map_err(|e| format!("Failed to initialize HTTP client: {e}"))?;

        let primary_url = build_google_css2_url(&family_name, &styles);
        let fallback_url = format!(
            "https://fonts.googleapis.com/css2?family={}&display=swap",
            encode_google_family(&family_name)
        );

        let css_text = match client.get(&primary_url).send().await {
            Ok(resp) if resp.status().is_success() => resp
                .text()
                .await
                .map_err(|e| format!("Failed to read Google Fonts CSS: {e}"))?,
            _ => {
                let fallback_resp = client
                    .get(&fallback_url)
                    .send()
                    .await
                    .map_err(|e| format!("Unable to reach Google Fonts: {e}"))?;
                if !fallback_resp.status().is_success() {
                    return Err(format!(
                        "Google Fonts returned HTTP {} for \"{}\"",
                        fallback_resp.status(),
                        family_name
                    ));
                }
                fallback_resp
                    .text()
                    .await
                    .map_err(|e| format!("Failed to read fallback Google Fonts CSS: {e}"))?
            }
        };

        let faces = extract_google_ttf_faces(&css_text);
        if faces.is_empty() {
            return Err(format!(
                "No downloadable desktop .ttf files were returned by Google Fonts for \"{}\".",
                family_name
            ));
        }

        // Only clear existing stale files once we have confirmed Google returned replacement faces
        if !stale_files_to_unregister.is_empty() {
            platform_os::unregister_fonts_batch(&stale_files_to_unregister);
            for (old_path, _) in &stale_files_to_unregister {
                if old_path.starts_with(&fonts_dir) && old_path.exists() {
                    let _ = fs::remove_file(old_path);
                }
            }
        }
        clear_cached_font_files(&cache_dir);
        cached_names.clear();

        for (idx, face) in faces.iter().enumerate() {
            let resp = client
                .get(&face.url)
                .send()
                .await
                .map_err(|e| format!("Failed downloading {} variant: {e}", family_name))?;
            if !resp.status().is_success() {
                continue;
            }
            let bytes = resp
                .bytes()
                .await
                .map_err(|e| format!("Failed reading {} font bytes: {e}", family_name))?
                .to_vec();
            if bytes.len() < 256 {
                continue;
            }
            let ext = if face.url.to_ascii_lowercase().ends_with(".otf") {
                "otf"
            } else {
                "ttf"
            };
            let style_tag = if face.italic { "italic" } else { "normal" };
            let cache_name = format!("w{}_{}_{}.{}", face.weight, style_tag, idx, ext);
            fs::write(cache_dir.join(&cache_name), &bytes)
                .map_err(|e| format!("Failed writing cached font {}: {e}", cache_name))?;
            cached_names.push(cache_name);
        }

        if cached_names.is_empty() {
            return Err(format!("Failed to download any valid font binaries for \"{}\".", family_name));
        }
        let _ = fs::write(cache_dir.join(GOOGLE_STYLE_CACHE_MARKER), b"1");
    }

    // Register in-place from cache on macOS (or copy to OS Fonts dir on Windows/Linux) + persist manifest
    let _guard = state.lock.lock().map_err(|_| "Activator lock poisoned".to_string())?;
    let installed = register_cached_paths_in_os(
        &fonts_dir,
        &cache_dir,
        &safe_id,
        &family_name,
        &cached_names,
        true,
    )?;
    let mut manifest = load_manifest(&manifest_path);
    manifest.version = 1;
    manifest.entries.insert(
        font_id.clone(),
        ManifestFontEntry {
            font_id: font_id.clone(),
            display_name: family_name,
            source: "google".to_string(),
            temporary: state.session_only.load(Ordering::Relaxed),
            files: installed.clone(),
        },
    );
    save_manifest(&manifest_path, &manifest)?;

    Ok(ActivationResult {
        font_id,
        installed: true,
        already_active: false,
        file_count: installed.len(),
        fonts_dir: fonts_dir.to_string_lossy().to_string(),
    })
}

#[tauri::command]
pub async fn activate_font_binary(
    app: AppHandle,
    font_id: String,
    display_name: String,
    file_name: String,
    base64_data: String,
) -> Result<ActivationResult, String> {
    tokio::task::spawn_blocking(move || {
        let state = app.state::<FontActivatorState>();
        let lower_name = file_name.to_ascii_lowercase();
        let ext = if lower_name.ends_with(".otf") {
            "otf"
        } else if lower_name.ends_with(".ttf") {
            "ttf"
        } else {
            return Err(
                "Web font formats (.woff/.woff2) preview inside Fontainer, but macOS and Windows require .ttf or .otf for system activation."
                    .to_string(),
            );
        };

        let bytes = base64::engine::general_purpose::STANDARD
            .decode(base64_data.trim())
            .map_err(|e| format!("Invalid base64 font payload: {e}"))?;
        if bytes.len() < 128 {
            return Err("Font file appears empty or corrupted.".to_string());
        }

        let safe_id = sanitize_segment(&font_id);
        let safe_stem = sanitize_segment(
            Path::new(&file_name)
                .file_stem()
                .and_then(|s| s.to_str())
                .unwrap_or(&display_name),
        );
        let cache_name = format!("{safe_stem}.{ext}");

        let fonts_dir = resolve_os_fonts_dir()?;
        let manifest_path = resolve_manifest_path(&app)?;
        let cache_dir = resolve_font_cache_dir(&app, &safe_id)?;

        let _guard = state.lock.lock().map_err(|_| "Activator lock poisoned".to_string())?;
        fs::write(cache_dir.join(&cache_name), &bytes)
            .map_err(|e| format!("Failed caching font {}: {e}", cache_name))?;

        let installed = register_cached_paths_in_os(
            &fonts_dir,
            &cache_dir,
            &safe_id,
            &display_name,
            &[cache_name],
            true,
        )?;

        let mut manifest = load_manifest(&manifest_path);
        manifest.version = 1;
        manifest.entries.insert(
            font_id.clone(),
            ManifestFontEntry {
                font_id: font_id.clone(),
                display_name,
                source: if font_id.starts_with("gdrive-") {
                    "gdrive".to_string()
                } else {
                    "local".to_string()
                },
                temporary: state.session_only.load(Ordering::Relaxed),
                files: installed.clone(),
            },
        );
        save_manifest(&manifest_path, &manifest)?;

        Ok(ActivationResult {
            font_id,
            installed: true,
            already_active: false,
            file_count: installed.len(),
            fonts_dir: fonts_dir.to_string_lossy().to_string(),
        })
    })
    .await
    .map_err(|e| format!("Failed activating binary font: {e}"))?
}

#[tauri::command]
pub async fn activate_cached_font(
    app: AppHandle,
    font_id: String,
    display_name: String,
) -> Result<ActivationResult, String> {
    tokio::task::spawn_blocking(move || {
        let state = app.state::<FontActivatorState>();
        let safe_id = sanitize_segment(&font_id);
        let fonts_dir = resolve_os_fonts_dir()?;
        let manifest_path = resolve_manifest_path(&app)?;
        let cache_dir = resolve_font_cache_dir(&app, &safe_id)?;

        let _guard = state.lock.lock().map_err(|_| "Activator lock poisoned".to_string())?;
        let mut manifest = load_manifest(&manifest_path);

        if let Some(existing) = manifest.entries.get(&font_id) {
            if !existing.files.is_empty()
                && existing.files.iter().all(|f| Path::new(&f.installed_path).exists())
            {
                return Ok(ActivationResult {
                    font_id,
                    installed: true,
                    already_active: true,
                    file_count: existing.files.len(),
                    fonts_dir: fonts_dir.to_string_lossy().to_string(),
                });
            }
        }

        let cached_names = list_cached_font_names(&cache_dir);
        if cached_names.is_empty() {
            return Ok(ActivationResult {
                font_id,
                installed: false,
                already_active: false,
                file_count: 0,
                fonts_dir: fonts_dir.to_string_lossy().to_string(),
            });
        }

        let installed = register_cached_paths_in_os(
            &fonts_dir,
            &cache_dir,
            &safe_id,
            &display_name,
            &cached_names,
            true,
        )?;
        manifest.version = 1;
        manifest.entries.insert(
            font_id.clone(),
            ManifestFontEntry {
                font_id: font_id.clone(),
                display_name,
                source: if font_id.starts_with("gdrive-") {
                    "gdrive".to_string()
                } else {
                    "local".to_string()
                },
                temporary: state.session_only.load(Ordering::Relaxed),
                files: installed.clone(),
            },
        );
        save_manifest(&manifest_path, &manifest)?;

        Ok(ActivationResult {
            font_id,
            installed: true,
            already_active: false,
            file_count: installed.len(),
            fonts_dir: fonts_dir.to_string_lossy().to_string(),
        })
    })
    .await
    .map_err(|e| format!("Failed activating cached font: {e}"))?
}

#[tauri::command]
pub async fn deactivate_os_font(app: AppHandle, font_id: String) -> Result<DeactivationResult, String> {
    tokio::task::spawn_blocking(move || {
        let state = app.state::<FontActivatorState>();
        let manifest_path = resolve_manifest_path(&app)?;
        let _guard = state.lock.lock().map_err(|_| "Activator lock poisoned".to_string())?;
        let mut manifest = load_manifest(&manifest_path);

        let Some(entry) = manifest.entries.remove(&font_id) else {
            return Ok(DeactivationResult {
                font_id,
                removed_files: 0,
            });
        };

        let mut removed = 0usize;
        for file in &entry.files {
            let path = Path::new(&file.installed_path);
            platform_os::unregister_font(path, file.registry_name.as_deref());
            // Never delete the user's original files in zero-copy mounted folders (e.g. Google Drive Desktop)
            if !file.external_in_place && path.exists() && fs::remove_file(path).is_ok() {
                removed += 1;
            }
        }

        platform_os::broadcast_font_change();
        save_manifest(&manifest_path, &manifest)?;

        if state.auto_prune_inactive.load(Ordering::Relaxed) {
            if let Ok(cache_root) = resolve_font_cache_root(&app) {
                prune_single_cache_folder_if_unused(&cache_root, &manifest, &font_id);
            }
        }

        Ok(DeactivationResult {
            font_id,
            removed_files: removed,
        })
    })
    .await
    .map_err(|e| format!("Failed deactivating font: {e}"))?
}

#[tauri::command]
pub fn open_os_fonts_folder() -> Result<String, String> {
    let dir = resolve_os_fonts_dir()?;
    fs::create_dir_all(&dir)
        .map_err(|e| format!("Failed to prepare OS fonts folder {}: {e}", dir.display()))?;
    open::that(&dir).map_err(|e| format!("Failed to open OS fonts folder: {e}"))?;
    Ok(dir.to_string_lossy().to_string())
}

fn system_font_scan_dirs() -> Vec<PathBuf> {
    let mut dirs_to_scan = Vec::new();
    #[cfg(target_os = "macos")]
    {
        if let Some(home) = dirs::home_dir() {
            dirs_to_scan.push(home.join("Library").join("Fonts"));
        }
        dirs_to_scan.push(PathBuf::from("/Library/Fonts"));
        dirs_to_scan.push(PathBuf::from("/System/Library/Fonts/Supplemental"));
        dirs_to_scan.push(PathBuf::from("/System/Library/Fonts"));
    }
    #[cfg(target_os = "windows")]
    {
        if let Some(local) = dirs::data_local_dir() {
            dirs_to_scan.push(local.join("Microsoft").join("Windows").join("Fonts"));
        }
        let windir = std::env::var("WINDIR").unwrap_or_else(|_| "C:\\Windows".to_string());
        dirs_to_scan.push(PathBuf::from(windir).join("Fonts"));
    }
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    {
        if let Some(home) = dirs::home_dir() {
            dirs_to_scan.push(home.join(".local").join("share").join("fonts"));
        }
        dirs_to_scan.push(PathBuf::from("/usr/share/fonts"));
    }
    dirs_to_scan
}

fn parse_filename_family_and_style(stem: &str) -> (String, String, u16, bool) {
    let cleaned = stem.replace('_', " ");
    let parts: Vec<&str> = cleaned.splitn(2, '-').collect();
    let raw_family = parts[0].trim();
    let raw_style = if parts.len() > 1 { parts[1].trim() } else { "" };

    let lower = cleaned.to_ascii_lowercase();
    let italic = lower.contains("italic") || lower.contains("oblique");
    let weight = if lower.contains("thin") || lower.contains("hairline") {
        100
    } else if lower.contains("extralight") || lower.contains("ultralight") {
        200
    } else if lower.contains("light") {
        300
    } else if lower.contains("medium") {
        500
    } else if lower.contains("semibold") || lower.contains("demibold") || lower.contains("demi") {
        600
    } else if lower.contains("extrabold") || lower.contains("ultrabold") || lower.contains("heavy") {
        800
    } else if lower.contains("black") {
        900
    } else if lower.contains("bold") {
        700
    } else {
        400
    };

    // Insert spaces in CamelCase names like "HelveticaNeue" -> "Helvetica Neue"
    let mut spaced = String::with_capacity(raw_family.len() + 6);
    let chars: Vec<char> = raw_family.chars().collect();
    for (i, &c) in chars.iter().enumerate() {
        if i > 0
            && c.is_uppercase()
            && chars[i - 1].is_lowercase()
            && !spaced.ends_with(' ')
        {
            spaced.push(' ');
        }
        spaced.push(c);
    }

    let family = spaced
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ");
    let final_family = if family.is_empty() {
        stem.to_string()
    } else {
        family
    };

    let style_name = if !raw_style.is_empty() {
        raw_style.to_string()
    } else {
        let base_w = match weight {
            100 => "Thin",
            200 => "ExtraLight",
            300 => "Light",
            500 => "Medium",
            600 => "SemiBold",
            700 => "Bold",
            800 => "ExtraBold",
            900 => "Black",
            _ => "Regular",
        };
        if italic {
            if weight == 400 {
                "Italic".to_string()
            } else {
                format!("{base_w} Italic")
            }
        } else {
            base_w.to_string()
        }
    };

    (final_family, style_name, weight, italic)
}

fn walk_font_dir(dir: &Path, depth: usize, out: &mut Vec<PathBuf>) {
    if depth > 3 || out.len() >= 1500 {
        return;
    }
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        if out.len() >= 1500 {
            break;
        }
        let path = entry.path();
        let Some(name) = path.file_name().and_then(|n| n.to_str()) else {
            continue;
        };
        if name.starts_with('.') || name.starts_with("Fontainer_") {
            continue;
        }
        if path.is_dir() {
            walk_font_dir(&path, depth + 1, out);
        } else if path.is_file() {
            let lower = name.to_ascii_lowercase();
            if lower.ends_with(".ttf") || lower.ends_with(".otf") || lower.ends_with(".ttc") {
                out.push(path);
            }
        }
    }
}

/// Natively scans installed macOS / Windows / Linux system fonts without requiring Chromium's Local Font Access API.
#[tauri::command]
pub async fn scan_system_fonts() -> Result<Vec<ScannedSystemFont>, String> {
    tokio::task::spawn_blocking(|| {
        let mut file_paths = Vec::new();
        for dir in system_font_scan_dirs() {
            if dir.exists() {
                walk_font_dir(&dir, 0, &mut file_paths);
            }
        }

        let mut grouped: HashMap<String, ScannedSystemFont> = HashMap::new();

        for path in file_paths {
            let Some(stem) = path.file_stem().and_then(|s| s.to_str()) else {
                continue;
            };
            let ext = path
                .extension()
                .and_then(|e| e.to_str())
                .unwrap_or("ttf")
                .to_ascii_uppercase();
            let format = if ext == "OTF" { "OTF" } else { "TTF" }.to_string();
            let size_kb = fs::metadata(&path)
                .map(|m| (m.len() / 1024).max(1))
                .unwrap_or(0);

            let (family, style_name, weight, italic) = parse_filename_family_and_style(stem);
            let key = family.to_ascii_lowercase();
            let ps_name = format!(
                "{}-{}",
                family.replace(' ', ""),
                style_name.replace(' ', "")
            );

            let entry = grouped.entry(key).or_insert_with(|| ScannedSystemFont {
                family: family.clone(),
                format: format.clone(),
                source_path: path.to_string_lossy().to_string(),
                styles: Vec::new(),
            });

            let already_has_style = entry
                .styles
                .iter()
                .any(|s| s.weight == weight && s.italic == italic && s.name.eq_ignore_ascii_case(&style_name));
            if !already_has_style {
                entry.styles.push(ScannedSystemStyle {
                    name: style_name,
                    weight,
                    italic,
                    post_script_name: ps_name,
                    file_size_kb: size_kb,
                });
            }
        }

        let mut result: Vec<ScannedSystemFont> = grouped
            .into_values()
            .map(|mut f| {
                f.styles.sort_by(|a, b| a.weight.cmp(&b.weight).then(a.italic.cmp(&b.italic)));
                f
            })
            .collect();
        result.sort_by(|a, b| a.family.to_ascii_lowercase().cmp(&b.family.to_ascii_lowercase()));

        Ok(result)
    })
    .await
    .map_err(|e| format!("Failed scanning system fonts: {e}"))?
}

/// Zero-lag parallel batch activation for Google Drive fonts:
/// - Downloads up to 8 font files concurrently directly in Rust (never sends megabytes over JS IPC)
/// - Skips already-active and already-cached files
/// - Registers every font and broadcasts ONE OS font refresh at the very end
/// - Emits `font-sync-progress` events for a live progress bar
#[tauri::command]
pub async fn batch_activate_drive_fonts(
    app: AppHandle,
    state: tauri::State<'_, FontActivatorState>,
    access_token: String,
    items: Vec<DriveBatchFontItem>,
) -> Result<BatchActivationSummary, String> {
    let total = items.len();
    let fonts_dir = resolve_os_fonts_dir()?;
    fs::create_dir_all(&fonts_dir)
        .map_err(|e| format!("Could not prepare OS Fonts directory: {e}"))?;
    let manifest_path = resolve_manifest_path(&app)?;

    // Snapshot already-active IDs under lock so we can skip them immediately
    let existing_active: HashSet<String> = {
        let _guard = state.lock.lock().map_err(|_| "Activator lock poisoned".to_string())?;
        let manifest = load_manifest(&manifest_path);
        manifest
            .entries
            .iter()
            .filter(|(_, entry)| {
                !entry.files.is_empty()
                    && entry.files.iter().all(|f| Path::new(&f.installed_path).exists())
            })
            .map(|(k, _)| k.clone())
            .collect()
    };

    let client = reqwest::Client::builder()
        .user_agent("Fontainer/1.0")
        .timeout(std::time::Duration::from_secs(25))
        .build()
        .map_err(|e| format!("Failed to initialize HTTP client: {e}"))?;

    let semaphore = Arc::new(Semaphore::new(8));
    let completed_counter = Arc::new(AtomicUsize::new(0));
    let auth_expired = Arc::new(std::sync::atomic::AtomicBool::new(false));
    let token_arc = Arc::new(access_token);
    let app_arc = Arc::new(app.clone());
    let fonts_dir_arc = Arc::new(fonts_dir.clone());

    let mut handles = Vec::with_capacity(total);

    for item in items {
        if existing_active.contains(&item.font_id) {
            let done = completed_counter.fetch_add(1, Ordering::Relaxed) + 1;
            let _ = app_arc.emit(
                "font-sync-progress",
                BatchProgressPayload {
                    phase: "activate".to_string(),
                    completed: done,
                    total,
                    current_name: item.display_name.clone(),
                },
            );
            continue;
        }

        let lower_name = item.file_name.to_ascii_lowercase();
        let ext = if lower_name.ends_with(".otf") {
            "otf"
        } else if lower_name.ends_with(".ttf") {
            "ttf"
        } else {
            let done = completed_counter.fetch_add(1, Ordering::Relaxed) + 1;
            let _ = app_arc.emit(
                "font-sync-progress",
                BatchProgressPayload {
                    phase: "activate".to_string(),
                    completed: done,
                    total,
                    current_name: item.display_name.clone(),
                },
            );
            continue;
        };

        let permit_sem = Arc::clone(&semaphore);
        let client_clone = client.clone();
        let token_clone = Arc::clone(&token_arc);
        let app_clone = Arc::clone(&app_arc);
        let fonts_dir_clone = Arc::clone(&fonts_dir_arc);
        let done_counter = Arc::clone(&completed_counter);
        let auth_flag = Arc::clone(&auth_expired);

        handles.push(tokio::spawn(async move {
            let _permit = match permit_sem.acquire().await {
                Ok(p) => p,
                Err(_) => return None,
            };

            if auth_flag.load(Ordering::Relaxed) {
                return None;
            }

            let safe_id = sanitize_segment(&item.font_id);
            let safe_stem = sanitize_segment(
                Path::new(&item.file_name)
                    .file_stem()
                    .and_then(|s| s.to_str())
                    .unwrap_or(&item.display_name),
            );
            let cache_name = format!("{safe_stem}.{ext}");

            let Ok(cache_dir) = resolve_font_cache_dir(&app_clone, &safe_id) else {
                return None;
            };

            let mut has_cached = cache_dir.join(&cache_name).is_file();

            // 2. Download directly from Google Drive API v3 if not cached
            if !has_cached {
                if token_clone.trim().is_empty() {
                    auth_flag.store(true, Ordering::Relaxed);
                    return None;
                }
                let url = format!(
                    "https://www.googleapis.com/drive/v3/files/{}?alt=media",
                    encode_google_family(&item.file_id)
                );
                match client_clone
                    .get(&url)
                    .bearer_auth(token_clone.as_str())
                    .send()
                    .await
                {
                    Ok(resp) if resp.status().as_u16() == 401 || resp.status().as_u16() == 403 => {
                        auth_flag.store(true, Ordering::Relaxed);
                        return None;
                    }
                    Ok(resp) if resp.status().is_success() => {
                        if let Ok(downloaded) = resp.bytes().await {
                            let vec = downloaded.to_vec();
                            if vec.len() >= 128 && fs::write(cache_dir.join(&cache_name), &vec).is_ok() {
                                has_cached = true;
                            }
                        }
                    }
                    _ => {}
                }
            }

            if !has_cached {
                let done = done_counter.fetch_add(1, Ordering::Relaxed) + 1;
                let _ = app_clone.emit(
                    "font-sync-progress",
                    BatchProgressPayload {
                        phase: "activate".to_string(),
                        completed: done,
                        total,
                        current_name: item.display_name.clone(),
                    },
                );
                return None;
            }

            // 3. Register in-place from cache on macOS (or copy to OS Fonts dir on Windows/Linux)
            let installed = register_cached_paths_in_os(
                &fonts_dir_clone,
                &cache_dir,
                &safe_id,
                &item.display_name,
                std::slice::from_ref(&cache_name),
                false,
            )
            .ok()?;

            let done = done_counter.fetch_add(1, Ordering::Relaxed) + 1;
            let _ = app_clone.emit(
                "font-sync-progress",
                BatchProgressPayload {
                    phase: "activate".to_string(),
                    completed: done,
                    total,
                    current_name: item.display_name.clone(),
                },
            );

            if installed.is_empty() {
                return None;
            }

            Some(ManifestFontEntry {
                font_id: item.font_id,
                display_name: item.display_name,
                source: "gdrive".to_string(),
                temporary: false,
                files: installed,
            })
        }));
    }

    let mut newly_installed = Vec::new();
    let mut failed = 0usize;
    for handle in handles {
        match handle.await {
            Ok(Some(entry)) => newly_installed.push(entry),
            _ => failed += 1,
        }
    }

    let activated_count = newly_installed.len();
    let skipped_count = total.saturating_sub(activated_count + failed);

    // Single manifest commit + SINGLE OS font-change broadcast at the end!
    let active_font_ids = {
        let _guard = state.lock.lock().map_err(|_| "Activator lock poisoned".to_string())?;
        let mut manifest = load_manifest(&manifest_path);
        manifest.version = 1;
        let mut stale_to_unregister: Vec<(PathBuf, Option<String>)> = Vec::new();
        for entry in newly_installed {
            if let Some(prev) = manifest.entries.insert(entry.font_id.clone(), entry) {
                let new_paths: HashSet<String> = manifest
                    .entries
                    .get(&prev.font_id)
                    .map(|cur| cur.files.iter().map(|f| f.installed_path.clone()).collect())
                    .unwrap_or_default();
                for old in prev.files {
                    if !new_paths.contains(&old.installed_path) {
                        let old_path = PathBuf::from(&old.installed_path);
                        if !old.external_in_place && old_path.exists() {
                            let _ = fs::remove_file(&old_path);
                        }
                        stale_to_unregister.push((old_path, old.registry_name));
                    }
                }
            }
        }
        if !stale_to_unregister.is_empty() {
            platform_os::unregister_fonts_batch(&stale_to_unregister);
        }
        if activated_count > 0 {
            platform_os::broadcast_font_change();
            save_manifest(&manifest_path, &manifest)?;
        }
        let mut ids: Vec<String> = manifest.entries.keys().cloned().collect();
        ids.sort();
        ids
    };

    Ok(BatchActivationSummary {
        activated: activated_count,
        skipped: skipped_count,
        failed,
        auth_expired: auth_expired.load(Ordering::Relaxed),
        active_font_ids,
    })
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GoogleBatchFontItem {
    pub font_id: String,
    pub family_name: String,
    pub styles: Vec<GoogleFontStyleInput>,
}

/// RightFont-style zero-lag parallel batch activator for Google Fonts:
/// 8 concurrent workers + disk cache + single OS refresh broadcast + live progress events.
#[tauri::command]
pub async fn batch_activate_google_fonts(
    app: AppHandle,
    state: tauri::State<'_, FontActivatorState>,
    items: Vec<GoogleBatchFontItem>,
) -> Result<BatchActivationSummary, String> {
    let total = items.len();
    if total == 0 {
        return Ok(BatchActivationSummary {
            activated: 0,
            skipped: 0,
            failed: 0,
            auth_expired: false,
            active_font_ids: Vec::new(),
        });
    }

    let fonts_dir = resolve_os_fonts_dir()?;
    let manifest_path = resolve_manifest_path(&app)?;
    fs::create_dir_all(&fonts_dir).map_err(|e| format!("Failed creating fonts dir: {e}"))?;

    state.cancel_batch.store(false, Ordering::Relaxed);
    let session_only = state.session_only.load(Ordering::Relaxed);
    let already_active: HashMap<String, Vec<String>> = {
        let _guard = state.lock.lock().map_err(|_| "Activator lock poisoned".to_string())?;
        let manifest = load_manifest(&manifest_path);
        manifest
            .entries
            .into_iter()
            .map(|(k, v)| (k, v.files.into_iter().map(|f| f.file_name).collect()))
            .collect()
    };

    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(20))
        .user_agent("Mozilla/5.0 (compatible; FontainerDesktop/1.3)")
        .build()
        .map_err(|e| format!("Failed initializing HTTP client: {e}"))?;

    let semaphore = Arc::new(tokio::sync::Semaphore::new(6));
    let done_counter = Arc::new(AtomicUsize::new(0));
    let mut handles = Vec::with_capacity(total);

    for item in items {
        if state.cancel_batch.load(Ordering::Relaxed) {
            break;
        }
        if let Some(existing_names) = already_active.get(&item.font_id) {
            let safe_id = sanitize_segment(&item.font_id);
            let font_cache_dir = resolve_font_cache_dir(&app, &safe_id)?;
            if !should_refresh_google_cache(&font_cache_dir, existing_names, &item.styles) {
                let done = done_counter.fetch_add(1, Ordering::Relaxed) + 1;
                let _ = app.emit(
                    "font-sync-progress",
                    BatchProgressPayload {
                        phase: "activate".to_string(),
                        completed: done,
                        total,
                        current_name: item.family_name.clone(),
                    },
                );
                continue;
            }
        }

        let sem = semaphore.clone();
        let client = client.clone();
        let app_clone = app.clone();
        let fonts_dir_clone = fonts_dir.clone();
        let done_counter = done_counter.clone();

        handles.push(tokio::spawn(async move {
            let _permit = sem.acquire_owned().await.ok()?;
            if app_clone
                .state::<FontActivatorState>()
                .cancel_batch
                .load(Ordering::Relaxed)
            {
                return None;
            }
            let safe_id = sanitize_segment(&item.font_id);
            let font_cache_dir = resolve_font_cache_dir(&app_clone, &safe_id).ok()?;

            // 1. Check local disk cache first & detect stale single-file variable caches
            let mut cached_files: Vec<(String, PathBuf)> = Vec::new();
            if font_cache_dir.is_dir() {
                if let Ok(entries) = fs::read_dir(&font_cache_dir) {
                    for entry in entries.flatten() {
                        let path = entry.path();
                        let name = entry.file_name().to_string_lossy().to_string();
                        if path.is_file()
                            && (name.to_ascii_lowercase().ends_with(".ttf")
                                || name.to_ascii_lowercase().ends_with(".otf"))
                        {
                            cached_files.push((name, path));
                        }
                    }
                }
            }
            let cached_names_only: Vec<String> =
                cached_files.iter().map(|(n, _)| n.clone()).collect();
            let needs_refresh =
                should_refresh_google_cache(&font_cache_dir, &cached_names_only, &item.styles);

            // 2. Otherwise fetch CSS2 -> .ttf files from fonts.gstatic.com into cache
            if cached_files.is_empty() || needs_refresh {
                let css_url = build_google_css2_url(&item.family_name, &item.styles);
                let css_resp = client.get(&css_url).send().await.ok()?;
                if !css_resp.status().is_success() {
                    return None;
                }
                let css_text = css_resp.text().await.ok()?;
                let faces = extract_google_ttf_faces(&css_text);
                if faces.is_empty() {
                    return None;
                }
                let _ = fs::create_dir_all(&font_cache_dir);
                if needs_refresh {
                    clear_cached_font_files(&font_cache_dir);
                    cached_files.clear();
                }
                for (idx, face) in faces.into_iter().take(12).enumerate() {
                    if app_clone
                        .state::<FontActivatorState>()
                        .cancel_batch
                        .load(Ordering::Relaxed)
                    {
                        break;
                    }
                    let resp = match client.get(&face.url).send().await {
                        Ok(r) if r.status().is_success() => r,
                        _ => continue,
                    };
                    let bytes = match resp.bytes().await {
                        Ok(b) if !b.is_empty() && b.len() <= 20 * 1024 * 1024 => b.to_vec(),
                        _ => continue,
                    };
                    let ext = if face.url.to_ascii_lowercase().ends_with(".otf") {
                        "otf"
                    } else {
                        "ttf"
                    };
                    let style_tag = if face.italic {
                        format!("{}i", face.weight)
                    } else {
                        face.weight
                    };
                    let fname = format!(
                        "{}_{}_{}.{}",
                        sanitize_segment(&item.family_name),
                        sanitize_segment(&style_tag),
                        idx,
                        ext
                    );
                    let cache_path = font_cache_dir.join(&fname);
                    if fs::write(&cache_path, &bytes).is_ok() {
                        cached_files.push((fname, cache_path));
                    }
                }
                if !cached_files.is_empty() {
                    let _ = fs::write(font_cache_dir.join(GOOGLE_STYLE_CACHE_MARKER), b"1");
                }
            }

            if cached_files.is_empty() {
                return None;
            }

            // 3. Register with OS:
            // - macOS (RightFont technique): register IN-PLACE from Fontainer cache dir so ~/Library/Fonts
            //   never gets flooded and macOS fontd never lags!
            // - Windows: copy to %LOCALAPPDATA%\Microsoft\Windows\Fonts & register.
            let mut installed_files = Vec::new();
            for (fname, cache_path) in cached_files {
                #[cfg(target_os = "macos")]
                {
                    let _ = &fonts_dir_clone;
                    let reg_name = platform_os::register_font(&cache_path, &item.family_name)
                        .ok()
                        .flatten();
                    installed_files.push(InstalledFontFile {
                        file_name: fname,
                        installed_path: cache_path.to_string_lossy().to_string(),
                        registry_name: reg_name,
                        external_in_place: true,
                    });
                }
                #[cfg(not(target_os = "macos"))]
                {
                    let installed_name = format!("Fontainer_{safe_id}_{fname}");
                    let dest_path = fonts_dir_clone.join(&installed_name);
                    if fs::copy(&cache_path, &dest_path).is_err() {
                        continue;
                    }
                    let reg_name = platform_os::register_font(&dest_path, &item.family_name)
                        .ok()
                        .flatten();
                    installed_files.push(InstalledFontFile {
                        file_name: installed_name,
                        installed_path: dest_path.to_string_lossy().to_string(),
                        registry_name: reg_name,
                        external_in_place: false,
                    });
                }
            }

            if installed_files.is_empty() {
                return None;
            }

            let done = done_counter.fetch_add(1, Ordering::Relaxed) + 1;
            let _ = app_clone.emit(
                "font-sync-progress",
                BatchProgressPayload {
                    phase: "activate".to_string(),
                    completed: done,
                    total,
                    current_name: item.family_name.clone(),
                },
            );

            Some(ManifestFontEntry {
                font_id: item.font_id,
                display_name: item.family_name,
                source: "google".to_string(),
                temporary: session_only,
                files: installed_files,
            })
        }));
    }

    let mut newly_installed = Vec::new();
    let mut failed = 0usize;
    for handle in handles {
        match handle.await {
            Ok(Some(entry)) => newly_installed.push(entry),
            _ => failed += 1,
        }
    }

    let activated_count = newly_installed.len();
    let skipped_count = total.saturating_sub(activated_count + failed);

    let active_font_ids = {
        let _guard = state.lock.lock().map_err(|_| "Activator lock poisoned".to_string())?;
        let mut manifest = load_manifest(&manifest_path);
        manifest.version = 1;
        let mut stale_to_unregister: Vec<(PathBuf, Option<String>)> = Vec::new();
        for entry in newly_installed {
            if let Some(prev) = manifest.entries.insert(entry.font_id.clone(), entry) {
                let new_paths: HashSet<String> = manifest
                    .entries
                    .get(&prev.font_id)
                    .map(|cur| cur.files.iter().map(|f| f.installed_path.clone()).collect())
                    .unwrap_or_default();
                for old in prev.files {
                    if !new_paths.contains(&old.installed_path) {
                        let old_path = PathBuf::from(&old.installed_path);
                        if !old.external_in_place && old_path.exists() {
                            let _ = fs::remove_file(&old_path);
                        }
                        stale_to_unregister.push((old_path, old.registry_name));
                    }
                }
            }
        }
        if !stale_to_unregister.is_empty() {
            platform_os::unregister_fonts_batch(&stale_to_unregister);
        }
        if activated_count > 0 {
            platform_os::broadcast_font_change();
            save_manifest(&manifest_path, &manifest)?;
        }
        let mut ids: Vec<String> = manifest.entries.keys().cloned().collect();
        ids.sort();
        ids
    };

    Ok(BatchActivationSummary {
        activated: activated_count,
        skipped: skipped_count,
        failed,
        auth_expired: false,
        active_font_ids,
    })
}

/// Zero-lag batch deactivation: unregisters & removes all requested font IDs with ONE OS broadcast.
#[tauri::command]
pub async fn batch_deactivate_os_fonts(
    app: AppHandle,
    font_ids: Vec<String>,
) -> Result<usize, String> {
    tokio::task::spawn_blocking(move || {
        let state = app.state::<FontActivatorState>();
        let manifest_path = resolve_manifest_path(&app)?;
        let _guard = state.lock.lock().map_err(|_| "Activator lock poisoned".to_string())?;
        let mut manifest = load_manifest(&manifest_path);

        let mut removed_entries = 0usize;
        let mut to_unregister: Vec<(PathBuf, Option<String>)> = Vec::new();
        let mut to_delete: Vec<PathBuf> = Vec::new();

        for fid in &font_ids {
            if let Some(entry) = manifest.entries.remove(fid) {
                removed_entries += 1;
                for file in &entry.files {
                    let path = PathBuf::from(&file.installed_path);
                    to_unregister.push((path.clone(), file.registry_name.clone()));
                    if !file.external_in_place && path.exists() {
                        to_delete.push(path);
                    }
                }
            }
        }

        if !to_unregister.is_empty() {
            platform_os::unregister_fonts_batch(&to_unregister);
        }
        for path in to_delete {
            let _ = fs::remove_file(path);
        }

        if removed_entries > 0 {
            platform_os::broadcast_font_change();
            save_manifest(&manifest_path, &manifest)?;

            if state.auto_prune_inactive.load(Ordering::Relaxed) {
                if let Ok(cache_root) = resolve_font_cache_root(&app) {
                    for fid in &font_ids {
                        prune_single_cache_folder_if_unused(&cache_root, &manifest, fid);
                    }
                }
            }
        }

        Ok(removed_entries)
    })
    .await
    .map_err(|e| format!("Failed batch deactivating fonts: {e}"))?
}

/// Auto-detects locally synced Google Drive for Desktop folders on macOS & Windows
/// for instant zero-copy activation (RightFont-style).
#[tauri::command]
pub fn detect_local_google_drive_folders() -> Vec<DetectedLocalDriveFolder> {
    let mut found = Vec::new();

    #[cfg(target_os = "macos")]
    {
        if let Some(home) = dirs::home_dir() {
            let cloud_storage = home.join("Library").join("CloudStorage");
            if let Ok(entries) = fs::read_dir(&cloud_storage) {
                for entry in entries.flatten() {
                    let name = entry.file_name().to_string_lossy().to_string();
                    if name.starts_with("GoogleDrive-") && entry.path().is_dir() {
                        let my_drive = entry.path().join("My Drive");
                        let target = if my_drive.is_dir() { my_drive } else { entry.path() };
                        let label = name.replace("GoogleDrive-", "Google Drive (") + ")";
                        found.push(DetectedLocalDriveFolder {
                            label,
                            path: target.to_string_lossy().to_string(),
                        });
                    }
                }
            }
        }
    }

    #[cfg(target_os = "windows")]
    {
        for drive_letter in ['G', 'H', 'D', 'E'] {
            let candidate = PathBuf::from(format!("{drive_letter}:\\My Drive"));
            if candidate.is_dir() {
                found.push(DetectedLocalDriveFolder {
                    label: format!("Google Drive ({drive_letter}:\\My Drive)"),
                    path: candidate.to_string_lossy().to_string(),
                });
            }
        }
        if let Some(home) = dirs::home_dir() {
            let legacy = home.join("Google Drive");
            if legacy.is_dir() {
                found.push(DetectedLocalDriveFolder {
                    label: "Google Drive".to_string(),
                    path: legacy.to_string_lossy().to_string(),
                });
            }
        }
    }

    found
}

/// Deduplicates local folder font files per family using the global Variable-First rule
/// (Variable `.ttf` -> Static `.ttf` -> `.otf`) and skips `WEB/` or `__MACOSX` duplicates.
fn filter_folder_fonts_variable_first(paths: Vec<PathBuf>) -> Vec<PathBuf> {
    let mut by_family: HashMap<String, (Vec<PathBuf>, Vec<PathBuf>, Vec<PathBuf>)> = HashMap::new();
    for path in paths {
        let full_lower = path.to_string_lossy().to_ascii_lowercase();
        if full_lower.contains("__macosx")
            || full_lower.contains("/web/")
            || full_lower.contains("\\web\\")
        {
            continue;
        }
        let ext = path
            .extension()
            .and_then(|e| e.to_str())
            .unwrap_or("")
            .to_ascii_lowercase();
        if ext != "ttf" && ext != "otf" {
            continue;
        }
        let Some(stem) = path.file_stem().and_then(|s| s.to_str()) else {
            continue;
        };
        let normalized_stem = stem
            .split('[')
            .next()
            .unwrap_or(stem)
            .trim_end_matches("VF")
            .trim_end_matches("vf")
            .trim_end_matches(['-', '_', ' ']);
        let (family, _, _, _) = parse_filename_family_and_style(normalized_stem);
        let entry = by_family
            .entry(family.to_ascii_lowercase())
            .or_insert_with(|| (Vec::new(), Vec::new(), Vec::new()));
        if ext == "ttf" {
            if is_variable_font_path(&full_lower) {
                entry.0.push(path);
            } else {
                entry.1.push(path);
            }
        } else {
            entry.2.push(path);
        }
    }

    let mut out = Vec::new();
    for (_, (var_ttf, static_ttf, otf)) in by_family {
        if !var_ttf.is_empty() {
            out.extend(var_ttf);
        } else if !static_ttf.is_empty() {
            out.extend(static_ttf);
        } else {
            out.extend(otf);
        }
    }
    out.sort();
    out
}

/// Instant Zero-Copy Activation: scans a local synced Google Drive (or any local folder)
/// and registers every .ttf/.otf file IN-PLACE with macOS CoreText / Windows GDI without copying files.
fn run_activate_local_drive_folder_zero_copy(
    app: &AppHandle,
    folder_path: String,
) -> Result<ZeroCopyFolderResult, String> {
    let state = app.state::<FontActivatorState>();
    let root = PathBuf::from(&folder_path);
    if !root.is_dir() {
        return Err(format!("Folder does not exist: {folder_path}"));
    }

    let mut raw_font_files = Vec::new();
    walk_font_dir(&root, 0, &mut raw_font_files);
    let font_files = filter_folder_fonts_variable_first(raw_font_files);

    let manifest_path = resolve_manifest_path(app)?;
    let mut grouped: HashMap<String, ScannedSystemFont> = HashMap::new();
    let mut new_entries: Vec<ManifestFontEntry> = Vec::new();
    let mut activated_count = 0usize;

    for path in font_files {
        let ext = path
            .extension()
            .and_then(|e| e.to_str())
            .unwrap_or("")
            .to_ascii_lowercase();
        if ext != "ttf" && ext != "otf" {
            continue;
        }
        let Some(stem) = path.file_stem().and_then(|s| s.to_str()) else {
            continue;
        };
        let Some(file_name) = path.file_name().and_then(|n| n.to_str()) else {
            continue;
        };
        let (family, style_name, weight, italic) = parse_filename_family_and_style(stem);
        let size_kb = fs::metadata(&path).map(|m| (m.len() / 1024).max(1)).unwrap_or(0);
        let format = if ext == "otf" { "OTF" } else { "TTF" }.to_string();

        let reg_name = platform_os::register_font(&path, &family).ok().flatten();
        activated_count += 1;

        let font_id = format!("localzc-{}", sanitize_segment(&format!("{family}-{stem}")));
        new_entries.push(ManifestFontEntry {
            font_id,
            display_name: family.clone(),
            source: "local-zero-copy".to_string(),
            temporary: false,
            files: vec![InstalledFontFile {
                file_name: file_name.to_string(),
                installed_path: path.to_string_lossy().to_string(),
                registry_name: reg_name,
                external_in_place: true,
            }],
        });

        let key = family.to_ascii_lowercase();
        let entry = grouped.entry(key).or_insert_with(|| ScannedSystemFont {
            family: family.clone(),
            format,
            source_path: path.to_string_lossy().to_string(),
            styles: Vec::new(),
        });
        let ps_name = format!("{}-{}", family.replace(' ', ""), style_name.replace(' ', ""));
        if !entry.styles.iter().any(|s| s.weight == weight && s.italic == italic) {
            entry.styles.push(ScannedSystemStyle {
                name: style_name,
                weight,
                italic,
                post_script_name: ps_name,
                file_size_kb: size_kb,
            });
        }
    }

    if activated_count > 0 {
        let _guard = state.lock.lock().map_err(|_| "Activator lock poisoned".to_string())?;
        let mut manifest = load_manifest(&manifest_path);
        manifest.version = 1;
        for entry in new_entries {
            manifest.entries.insert(entry.font_id.clone(), entry);
        }
        platform_os::broadcast_font_change();
        save_manifest(&manifest_path, &manifest)?;
    }

    let mut fonts: Vec<ScannedSystemFont> = grouped
        .into_values()
        .map(|mut f| {
            f.styles.sort_by(|a, b| a.weight.cmp(&b.weight).then(a.italic.cmp(&b.italic)));
            f
        })
        .collect();
    fonts.sort_by(|a, b| a.family.to_ascii_lowercase().cmp(&b.family.to_ascii_lowercase()));

    Ok(ZeroCopyFolderResult {
        folder_path,
        activated_count,
        fonts,
    })
}

#[tauri::command]
pub async fn activate_local_drive_folder_zero_copy(
    app: AppHandle,
    folder_path: String,
) -> Result<ZeroCopyFolderResult, String> {
    tokio::task::spawn_blocking(move || run_activate_local_drive_folder_zero_copy(&app, folder_path))
        .await
        .map_err(|e| format!("Failed activating folder in-place: {e}"))?
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FontshareBatchFontItem {
    pub font_id: String,
    pub slug: String,
    pub family_name: String,
}

async fn download_and_cache_fontshare_zip(
    client: &reqwest::Client,
    clean_slug: &str,
    family_name: &str,
    cache_dir: &Path,
) -> Result<Vec<String>, String> {
    let download_url = format!("https://api.fontshare.com/v2/fonts/download/{clean_slug}");
    let resp = client
        .get(&download_url)
        .send()
        .await
        .map_err(|e| format!("Unable to reach Fontshare for \"{family_name}\": {e}"))?;
    if !resp.status().is_success() {
        return Err(format!(
            "Fontshare returned HTTP {} for \"{}\"",
            resp.status(),
            family_name
        ));
    }

    let zip_bytes = resp
        .bytes()
        .await
        .map_err(|e| format!("Failed reading Fontshare zip for \"{family_name}\": {e}"))?
        .to_vec();

    // Decompress zip on blocking pool so Tokio async workers stay responsive
    let extracted = tokio::task::spawn_blocking(move || extract_fontshare_desktop_files(&zip_bytes))
        .await
        .map_err(|e| format!("Zip extraction task failed for \"{family_name}\": {e}"))??;

    if extracted.is_empty() {
        return Err(format!(
            "No .otf or .ttf desktop files found inside Fontshare package for \"{family_name}\"."
        ));
    }

    clear_cached_font_files(cache_dir);

    let mut cached_names = Vec::with_capacity(extracted.len());
    for (name, bytes) in extracted {
        fs::write(cache_dir.join(&name), &bytes)
            .map_err(|e| format!("Failed caching Fontshare file {name}: {e}"))?;
        cached_names.push(name);
    }

    let _ = fs::write(cache_dir.join(FORMAT_POLICY_MARKER), b"v2");
    Ok(cached_names)
}

fn sanitize_fontshare_slug(slug: &str) -> Result<String, String> {
    let clean_slug: String = slug
        .trim()
        .to_ascii_lowercase()
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '-')
        .collect();
    if clean_slug.is_empty() {
        return Err("Invalid Fontshare font slug".to_string());
    }
    Ok(clean_slug)
}

/// Downloads & extracts official Fontshare desktop .otf/.ttf files from Fontshare's official zip,
/// caches them locally, and activates them in-place on macOS (or Windows/Linux Fonts folder).
#[tauri::command]
pub async fn activate_fontshare_font(
    app: AppHandle,
    state: tauri::State<'_, FontActivatorState>,
    font_id: String,
    slug: String,
    family_name: String,
) -> Result<ActivationResult, String> {
    let clean_slug = sanitize_fontshare_slug(&slug)?;
    let safe_id = sanitize_segment(&font_id);
    let fonts_dir = resolve_os_fonts_dir()?;
    let manifest_path = resolve_manifest_path(&app)?;
    let cache_dir = resolve_font_cache_dir(&app, &safe_id)?;

    // Fast path: already active on disk
    {
        let _guard = state.lock.lock().map_err(|_| "Activator lock poisoned".to_string())?;
        let manifest = load_manifest(&manifest_path);
        if let Some(existing) = manifest.entries.get(&font_id) {
            if !existing.files.is_empty()
                && existing.files.iter().all(|f| Path::new(&f.installed_path).exists())
            {
                return Ok(ActivationResult {
                    font_id,
                    installed: true,
                    already_active: true,
                    file_count: existing.files.len(),
                    fonts_dir: fonts_dir.to_string_lossy().to_string(),
                });
            }
        }
    }

    let mut cached_names = list_cached_font_names(&cache_dir);
    let needs_refresh = cached_names.is_empty() || should_refresh_fontshare_cache(&cache_dir, &cached_names);
    if needs_refresh {
        let client = reqwest::Client::builder()
            .user_agent("Fontainer/1.0")
            .timeout(std::time::Duration::from_secs(30))
            .build()
            .map_err(|e| format!("Failed to initialize HTTP client: {e}"))?;
        match download_and_cache_fontshare_zip(&client, &clean_slug, &family_name, &cache_dir).await {
            Ok(fresh_names) => cached_names = fresh_names,
            Err(err) if cached_names.is_empty() => return Err(err),
            Err(_) => {}
        }
    }

    let _guard = state.lock.lock().map_err(|_| "Activator lock poisoned".to_string())?;
    let installed = register_cached_paths_in_os(
        &fonts_dir,
        &cache_dir,
        &safe_id,
        &family_name,
        &cached_names,
        true,
    )?;
    let mut manifest = load_manifest(&manifest_path);
    manifest.version = 1;
    manifest.entries.insert(
        font_id.clone(),
        ManifestFontEntry {
            font_id: font_id.clone(),
            display_name: family_name,
            source: "fontshare".to_string(),
            temporary: state.session_only.load(Ordering::Relaxed),
            files: installed.clone(),
        },
    );
    save_manifest(&manifest_path, &manifest)?;

    Ok(ActivationResult {
        font_id,
        installed: true,
        already_active: false,
        file_count: installed.len(),
        fonts_dir: fonts_dir.to_string_lossy().to_string(),
    })
}

/// Zero-lag parallel batch activator for Fontshare families:
/// bounded workers (4), blocking-pool zip extraction, macOS in-place registration,
/// single manifest commit, and live `font-sync-progress` events.
#[tauri::command]
pub async fn batch_activate_fontshare_fonts(
    app: AppHandle,
    state: tauri::State<'_, FontActivatorState>,
    items: Vec<FontshareBatchFontItem>,
) -> Result<BatchActivationSummary, String> {
    let total = items.len();
    if total == 0 {
        return Ok(BatchActivationSummary {
            activated: 0,
            skipped: 0,
            failed: 0,
            auth_expired: false,
            active_font_ids: Vec::new(),
        });
    }

    let fonts_dir = resolve_os_fonts_dir()?;
    let manifest_path = resolve_manifest_path(&app)?;
    #[cfg(not(target_os = "macos"))]
    fs::create_dir_all(&fonts_dir).map_err(|e| format!("Failed creating fonts dir: {e}"))?;

    state.cancel_batch.store(false, Ordering::Relaxed);
    let session_only = state.session_only.load(Ordering::Relaxed);
    let already_active: HashSet<String> = {
        let _guard = state.lock.lock().map_err(|_| "Activator lock poisoned".to_string())?;
        let manifest = load_manifest(&manifest_path);
        manifest
            .entries
            .iter()
            .filter(|(_, e)| {
                !e.files.is_empty() && e.files.iter().all(|f| Path::new(&f.installed_path).exists())
            })
            .map(|(k, _)| k.clone())
            .collect()
    };

    let client = reqwest::Client::builder()
        .user_agent("Fontainer/1.0")
        .timeout(std::time::Duration::from_secs(30))
        .build()
        .map_err(|e| format!("Failed initializing HTTP client: {e}"))?;

    let semaphore = Arc::new(Semaphore::new(4));
    let done_counter = Arc::new(AtomicUsize::new(0));
    let mut handles = Vec::with_capacity(total);
    let mut skipped_already = 0usize;

    for item in items {
        if state.cancel_batch.load(Ordering::Relaxed) {
            break;
        }
        if already_active.contains(&item.font_id) {
            skipped_already += 1;
            let done = done_counter.fetch_add(1, Ordering::Relaxed) + 1;
            let _ = app.emit(
                "font-sync-progress",
                BatchProgressPayload {
                    phase: "activate".to_string(),
                    completed: done,
                    total,
                    current_name: item.family_name.clone(),
                },
            );
            continue;
        }

        let sem = semaphore.clone();
        let client = client.clone();
        let app_clone = app.clone();
        let fonts_dir_clone = fonts_dir.clone();
        let done_counter = done_counter.clone();

        handles.push(tokio::spawn(async move {
            let _permit = sem.acquire_owned().await.ok()?;
            if app_clone
                .state::<FontActivatorState>()
                .cancel_batch
                .load(Ordering::Relaxed)
            {
                return None;
            }

            let clean_slug = sanitize_fontshare_slug(&item.slug).ok()?;
            let safe_id = sanitize_segment(&item.font_id);
            let cache_dir = resolve_font_cache_dir(&app_clone, &safe_id).ok()?;

            let mut cached_names = list_cached_font_names(&cache_dir);
            if cached_names.is_empty() || should_refresh_fontshare_cache(&cache_dir, &cached_names) {
                if let Ok(fresh_names) = download_and_cache_fontshare_zip(
                    &client,
                    &clean_slug,
                    &item.family_name,
                    &cache_dir,
                )
                .await
                {
                    cached_names = fresh_names;
                } else if cached_names.is_empty() {
                    return None;
                }
            }

            let installed = register_cached_paths_in_os(
                &fonts_dir_clone,
                &cache_dir,
                &safe_id,
                &item.family_name,
                &cached_names,
                false,
            )
            .ok()?;

            let done = done_counter.fetch_add(1, Ordering::Relaxed) + 1;
            let _ = app_clone.emit(
                "font-sync-progress",
                BatchProgressPayload {
                    phase: "activate".to_string(),
                    completed: done,
                    total,
                    current_name: item.family_name.clone(),
                },
            );

            if installed.is_empty() {
                return None;
            }

            Some(ManifestFontEntry {
                font_id: item.font_id,
                display_name: item.family_name,
                source: "fontshare".to_string(),
                temporary: session_only,
                files: installed,
            })
        }));
    }

    let mut newly_installed = Vec::new();
    let mut failed = 0usize;
    for handle in handles {
        match handle.await {
            Ok(Some(entry)) => newly_installed.push(entry),
            _ => failed += 1,
        }
    }

    let activated_count = newly_installed.len();
    let skipped_count = skipped_already.max(total.saturating_sub(activated_count + failed));

    let active_font_ids = {
        let _guard = state.lock.lock().map_err(|_| "Activator lock poisoned".to_string())?;
        let mut manifest = load_manifest(&manifest_path);
        manifest.version = 1;
        let mut stale_to_unregister: Vec<(PathBuf, Option<String>)> = Vec::new();
        for entry in newly_installed {
            if let Some(prev) = manifest.entries.insert(entry.font_id.clone(), entry) {
                let new_paths: HashSet<String> = manifest
                    .entries
                    .get(&prev.font_id)
                    .map(|cur| cur.files.iter().map(|f| f.installed_path.clone()).collect())
                    .unwrap_or_default();
                for old in prev.files {
                    if !new_paths.contains(&old.installed_path) {
                        let old_path = PathBuf::from(&old.installed_path);
                        if !old.external_in_place && old_path.exists() {
                            let _ = fs::remove_file(&old_path);
                        }
                        stale_to_unregister.push((old_path, old.registry_name));
                    }
                }
            }
        }
        if !stale_to_unregister.is_empty() {
            platform_os::unregister_fonts_batch(&stale_to_unregister);
        }
        if activated_count > 0 {
            platform_os::broadcast_font_change();
            save_manifest(&manifest_path, &manifest)?;
        }
        let mut ids: Vec<String> = manifest.entries.keys().cloned().collect();
        ids.sort();
        ids
    };

    Ok(BatchActivationSummary {
        activated: activated_count,
        skipped: skipped_count,
        failed,
        auth_expired: false,
        active_font_ids,
    })
}

/// Downloads verified open-source .otf/.ttf files from jsDelivr / GitHub CDN (Collletttivo, UNCUT,
/// Open Foundry, or user-imported GitHub repos), caches them locally, and activates them in the OS.
#[tauri::command]
pub async fn activate_url_font(
    app: AppHandle,
    state: tauri::State<'_, FontActivatorState>,
    font_id: String,
    family_name: String,
    asset_urls: Vec<String>,
) -> Result<ActivationResult, String> {
    let safe_id = sanitize_segment(&font_id);
    let fonts_dir = resolve_os_fonts_dir()?;
    let manifest_path = resolve_manifest_path(&app)?;
    let cache_dir = resolve_font_cache_dir(&app, &safe_id)?;

    {
        let _guard = state.lock.lock().map_err(|_| "Activator lock poisoned".to_string())?;
        let manifest = load_manifest(&manifest_path);
        if let Some(existing) = manifest.entries.get(&font_id) {
            if !existing.files.is_empty()
                && existing.files.iter().all(|f| Path::new(&f.installed_path).exists())
            {
                return Ok(ActivationResult {
                    font_id,
                    installed: true,
                    already_active: true,
                    file_count: existing.files.len(),
                    fonts_dir: fonts_dir.to_string_lossy().to_string(),
                });
            }
        }
    }

    let raw_valid_urls: Vec<String> = asset_urls
        .into_iter()
        .filter(|u| {
            let lower = u.to_ascii_lowercase();
            (lower.starts_with("https://cdn.jsdelivr.net/gh/")
                || lower.starts_with("https://raw.githubusercontent.com/"))
                && (lower.ends_with(".otf") || lower.ends_with(".ttf"))
        })
        .collect();

    // Global Variable-First rule: Variable .ttf -> Static .ttf -> .otf
    let var_ttf_urls: Vec<String> = raw_valid_urls
        .iter()
        .filter(|u| u.to_ascii_lowercase().ends_with(".ttf") && is_variable_font_path(u))
        .cloned()
        .collect();
    let static_ttf_urls: Vec<String> = raw_valid_urls
        .iter()
        .filter(|u| u.to_ascii_lowercase().ends_with(".ttf") && !is_variable_font_path(u))
        .cloned()
        .collect();
    let otf_urls: Vec<String> = raw_valid_urls
        .iter()
        .filter(|u| u.to_ascii_lowercase().ends_with(".otf"))
        .cloned()
        .collect();
    let valid_urls: Vec<String> = if !var_ttf_urls.is_empty() {
        var_ttf_urls
    } else if !static_ttf_urls.is_empty() {
        static_ttf_urls
    } else {
        otf_urls
    }
    .into_iter()
    .take(18)
    .collect();

    let mut cached_names = list_cached_font_names(&cache_dir);
    let cache_is_legacy_otf = !cached_names.is_empty()
        && cached_names
            .iter()
            .all(|name| name.to_ascii_lowercase().ends_with(".otf"));
    let incoming_prefers_ttf = valid_urls
        .iter()
        .any(|u| u.to_ascii_lowercase().ends_with(".ttf"));
    let should_upgrade_cache = cache_is_legacy_otf && incoming_prefers_ttf;

    if cached_names.is_empty() || should_upgrade_cache {
        if valid_urls.is_empty() {
            return Err(format!(
                "No downloadable .otf or .ttf desktop files available for \"{family_name}\"."
            ));
        }

        let client = reqwest::Client::builder()
            .user_agent("Fontainer/1.0")
            .timeout(std::time::Duration::from_secs(25))
            .build()
            .map_err(|e| format!("Failed to initialize HTTP client: {e}"))?;

        let mut downloaded: Vec<(String, Vec<u8>)> = Vec::new();
        for (idx, url) in valid_urls.iter().enumerate() {
            let Ok(resp) = client.get(url).send().await else {
                continue;
            };
            if !resp.status().is_success() {
                continue;
            }
            let Ok(bytes) = resp.bytes().await else {
                continue;
            };
            let vec = bytes.to_vec();
            if vec.len() < 256 {
                continue;
            }
            let ext = if url.to_ascii_lowercase().ends_with(".otf") {
                "otf"
            } else {
                "ttf"
            };
            downloaded.push((format!("style_{idx}.{ext}"), vec));
        }

        if downloaded.is_empty() {
            if cached_names.is_empty() {
                return Err(format!("Failed to download font files for \"{family_name}\"."));
            }
        } else {
            clear_cached_font_files(&cache_dir);
            cached_names.clear();
            for (cache_name, vec) in downloaded {
                fs::write(cache_dir.join(&cache_name), &vec)
                    .map_err(|e| format!("Failed caching font file {cache_name}: {e}"))?;
                cached_names.push(cache_name);
            }
        }
    }

    let _guard = state.lock.lock().map_err(|_| "Activator lock poisoned".to_string())?;
    let installed = register_cached_paths_in_os(
        &fonts_dir,
        &cache_dir,
        &safe_id,
        &family_name,
        &cached_names,
        true,
    )?;
    let mut manifest = load_manifest(&manifest_path);
    manifest.version = 1;
    manifest.entries.insert(
        font_id.clone(),
        ManifestFontEntry {
            font_id: font_id.clone(),
            display_name: family_name,
            source: "indie".to_string(),
            temporary: state.session_only.load(Ordering::Relaxed),
            files: installed.clone(),
        },
    );
    save_manifest(&manifest_path, &manifest)?;

    Ok(ActivationResult {
        font_id,
        installed: true,
        already_active: false,
        file_count: installed.len(),
        fonts_dir: fonts_dir.to_string_lossy().to_string(),
    })
}

// ============================================================================
// Watched / Auto-Active Local Folders (FontBase / RightFont style)
// ============================================================================

fn resolve_watched_folders_path(app: &AppHandle) -> Result<PathBuf, String> {
    let data_dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Failed to resolve app data directory: {e}"))?;
    fs::create_dir_all(&data_dir)
        .map_err(|e| format!("Failed to create app data directory: {e}"))?;
    Ok(data_dir.join("watched_folders.json"))
}

fn load_watched_folders(path: &Path) -> Vec<String> {
    fs::read_to_string(path)
        .ok()
        .and_then(|s| serde_json::from_str::<Vec<String>>(&s).ok())
        .unwrap_or_default()
}

fn save_watched_folders(path: &Path, folders: &[String]) -> Result<(), String> {
    let json = serde_json::to_string_pretty(folders)
        .map_err(|e| format!("Failed to serialize watched folders: {e}"))?;
    fs::write(path, json).map_err(|e| format!("Failed to save watched folders: {e}"))
}

#[tauri::command]
pub fn list_watched_folders(app: AppHandle) -> Result<Vec<String>, String> {
    let path = resolve_watched_folders_path(&app)?;
    Ok(load_watched_folders(&path))
}

#[tauri::command]
pub async fn watch_local_folder(
    app: AppHandle,
    folder_path: String,
) -> Result<ZeroCopyFolderResult, String> {
    tokio::task::spawn_blocking(move || {
        let trimmed = folder_path.trim().to_string();
        if trimmed.is_empty() || !Path::new(&trimmed).is_dir() {
            return Err(format!("Folder does not exist: {trimmed}"));
        }
        let wf_path = resolve_watched_folders_path(&app)?;
        let mut folders = load_watched_folders(&wf_path);
        if !folders.iter().any(|f| f == &trimmed) {
            folders.push(trimmed.clone());
            save_watched_folders(&wf_path, &folders)?;
        }
        run_activate_local_drive_folder_zero_copy(&app, trimmed)
    })
    .await
    .map_err(|e| format!("Failed watching folder: {e}"))?
}

#[tauri::command]
pub fn unwatch_local_folder(app: AppHandle, folder_path: String) -> Result<Vec<String>, String> {
    let wf_path = resolve_watched_folders_path(&app)?;
    let mut folders = load_watched_folders(&wf_path);
    folders.retain(|f| f != folder_path.trim());
    save_watched_folders(&wf_path, &folders)?;
    Ok(folders)
}

/// Lightweight background poller (every 5s) that auto-activates any newly added .ttf/.otf
/// files dropped into watched folders, emitting `watched-folder-updated` to refresh the UI.
pub fn start_watched_folder_poller(app: AppHandle) {
    tauri::async_runtime::spawn(async move {
        let mut known_paths: HashSet<String> = HashSet::new();
        loop {
            tokio::time::sleep(std::time::Duration::from_secs(5)).await;
            let Ok(wf_path) = resolve_watched_folders_path(&app) else {
                continue;
            };
            let folders = load_watched_folders(&wf_path);
            if folders.is_empty() {
                continue;
            }
            let Ok(manifest_path) = resolve_manifest_path(&app) else {
                continue;
            };

            let mut newly_registered = 0usize;
            let mut new_entries = Vec::new();

            for folder in &folders {
                let root = PathBuf::from(folder);
                if !root.is_dir() {
                    continue;
                }
                let mut found = Vec::new();
                walk_font_dir(&root, 0, &mut found);
                for path in found {
                    let ext = path
                        .extension()
                        .and_then(|e| e.to_str())
                        .unwrap_or("")
                        .to_ascii_lowercase();
                    if ext != "ttf" && ext != "otf" {
                        continue;
                    }
                    let path_str = path.to_string_lossy().to_string();
                    if !known_paths.insert(path_str.clone()) {
                        continue;
                    }
                    let Some(stem) = path.file_stem().and_then(|s| s.to_str()) else {
                        continue;
                    };
                    let Some(file_name) = path.file_name().and_then(|n| n.to_str()) else {
                        continue;
                    };
                    let (family, _, _, _) = parse_filename_family_and_style(stem);
                    let reg_name = platform_os::register_font(&path, &family).ok().flatten();
                    newly_registered += 1;
                    let font_id = format!("localzc-{}", sanitize_segment(&format!("{family}-{stem}")));
                    new_entries.push(ManifestFontEntry {
                        font_id,
                        display_name: family,
                        source: "watched-folder".to_string(),
                        temporary: false,
                        files: vec![InstalledFontFile {
                            file_name: file_name.to_string(),
                            installed_path: path_str,
                            registry_name: reg_name,
                            external_in_place: true,
                        }],
                    });
                }
            }

            if newly_registered > 0 {
                if let Some(state) = app.try_state::<FontActivatorState>() {
                    if let Ok(_guard) = state.lock.lock() {
                        let mut manifest = load_manifest(&manifest_path);
                        manifest.version = 1;
                        for entry in new_entries {
                            manifest.entries.insert(entry.font_id.clone(), entry);
                        }
                        platform_os::broadcast_font_change();
                        let _ = save_manifest(&manifest_path, &manifest);
                    }
                }
                let _ = app.emit("watched-folder-updated", newly_registered);
            }
        }
    });
}

// ============================================================================
// Disk Cache Reporting, Safe Pruning & Adobe Core Sync Health Check
// ============================================================================

#[tauri::command]
pub async fn get_font_cache_stats(app: AppHandle) -> Result<FontCacheStats, String> {
    tokio::task::spawn_blocking(move || {
        let state = app.state::<FontActivatorState>();
        let _guard = state.lock.lock().map_err(|_| "Activator lock poisoned".to_string())?;
        let manifest_path = resolve_manifest_path(&app)?;
        let cache_root = resolve_font_cache_root(&app)?;
        let manifest = load_manifest(&manifest_path);
        let auto_prune = state.auto_prune_inactive.load(Ordering::Relaxed);
        Ok(compute_cache_stats(&cache_root, &manifest, auto_prune))
    })
    .await
    .map_err(|e| format!("Failed computing font cache stats: {e}"))?
}

#[tauri::command]
pub async fn prune_inactive_font_cache(app: AppHandle) -> Result<PruneCacheResult, String> {
    tokio::task::spawn_blocking(move || {
        let state = app.state::<FontActivatorState>();
        let _guard = state.lock.lock().map_err(|_| "Activator lock poisoned".to_string())?;
        let manifest_path = resolve_manifest_path(&app)?;
        let cache_root = resolve_font_cache_root(&app)?;
        let manifest = load_manifest(&manifest_path);
        Ok(prune_inactive_cache_dirs(&cache_root, &manifest))
    })
    .await
    .map_err(|e| format!("Failed pruning inactive font cache: {e}"))?
}

#[tauri::command]
pub fn set_auto_prune_cache(
    app: AppHandle,
    state: tauri::State<'_, FontActivatorState>,
    enabled: bool,
) -> Result<bool, String> {
    state.auto_prune_inactive.store(enabled, Ordering::Relaxed);
    let settings_path = resolve_cache_settings_path(&app)?;
    save_cache_settings(
        &settings_path,
        &CacheSettings {
            auto_prune_inactive: enabled,
        },
    )?;
    Ok(enabled)
}

const ADOBE_ENTITLEMENTS_STALE_HOURS: u64 = 24 * 14;

fn evaluate_adobe_core_sync_health(
    platform: &str,
    supported: bool,
    installed: bool,
    running: bool,
    entitlements_found: bool,
    entitlements_age_hours: Option<u64>,
    entitlements_empty: bool,
) -> AdobeCoreSyncHealth {
    let entitlements_stale = entitlements_found
        && (entitlements_empty
            || entitlements_age_hours
                .map(|hours| hours >= ADOBE_ENTITLEMENTS_STALE_HOURS)
                .unwrap_or(false));

    let (healthy, message) = if !supported {
        (true, None)
    } else if !running {
        if !installed && !entitlements_found {
            (
                false,
                Some(
                    "Adobe Creative Cloud Core Sync is not running. Open Creative Cloud to sync Adobe desktop fonts."
                        .to_string(),
                ),
            )
        } else {
            (
                false,
                Some(
                    "Adobe Core Sync is stopped — open Creative Cloud to keep Adobe desktop fonts synced."
                        .to_string(),
                ),
            )
        }
    } else if entitlements_stale {
        (
            false,
            Some(
                "Adobe Fonts entitlements look stale — open Creative Cloud to refresh synced desktop fonts."
                    .to_string(),
            ),
        )
    } else {
        (true, None)
    };

    AdobeCoreSyncHealth {
        platform: platform.to_string(),
        supported,
        installed,
        running,
        entitlements_found,
        entitlements_stale,
        entitlements_age_hours,
        healthy,
        message,
    }
}

fn check_adobe_core_sync_health_sync() -> AdobeCoreSyncHealth {
    #[cfg(target_os = "macos")]
    {
        let installed = Path::new("/Applications/Utilities/Adobe Sync/CoreSync/Core Sync.app")
            .exists()
            || Path::new("/Library/Application Support/Adobe/CoreSync/Core Sync.app").exists();

        let running = std::process::Command::new("pgrep")
            .args(["-x", "Core Sync"])
            .output()
            .map(|o| o.status.success())
            .unwrap_or(false)
            || std::process::Command::new("pgrep")
                .args(["-f", "Core Sync.app/Contents/MacOS/Core Sync"])
                .output()
                .map(|o| o.status.success())
                .unwrap_or(false);

        let mut entitlements_found = false;
        let mut entitlements_age_hours: Option<u64> = None;
        let mut entitlements_empty = false;

        if let Some(home) = dirs::home_dir() {
            let livetype_root = home
                .join("Library")
                .join("Application Support")
                .join("Adobe")
                .join("CoreSync")
                .join("plugins")
                .join("livetype");
            let candidates = [
                livetype_root.join(".r").join("entitlements.xml"),
                livetype_root.join("r").join("entitlements.xml"),
                livetype_root.join(".c").join("entitlements.xml"),
                livetype_root.join("c").join("entitlements.xml"),
            ];
            for candidate in candidates {
                if let Ok(meta) = fs::metadata(&candidate) {
                    if meta.is_file() {
                        entitlements_found = true;
                        entitlements_empty = meta.len() == 0;
                        if let Ok(modified) = meta.modified() {
                            if let Ok(elapsed) = std::time::SystemTime::now().duration_since(modified) {
                                entitlements_age_hours = Some(elapsed.as_secs() / 3600);
                            }
                        }
                        break;
                    }
                }
            }
        }

        evaluate_adobe_core_sync_health(
            "macos",
            true,
            installed,
            running,
            entitlements_found,
            entitlements_age_hours,
            entitlements_empty,
        )
    }

    #[cfg(not(target_os = "macos"))]
    {
        evaluate_adobe_core_sync_health(current_platform(), false, false, false, false, None, false)
    }
}

#[tauri::command]
pub async fn get_adobe_core_sync_health() -> Result<AdobeCoreSyncHealth, String> {
    tokio::task::spawn_blocking(check_adobe_core_sync_health_sync)
        .await
        .map_err(|e| format!("Failed checking Adobe Core Sync health: {e}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_google_css2_ttf_blocks() {
        let sample = r#"
@font-face {
  font-family: 'Inter';
  font-style: normal;
  font-weight: 400;
  src: url(https://fonts.gstatic.com/s/inter/v20/regular.ttf) format('truetype');
}
@font-face {
  font-family: 'Inter';
  font-style: italic;
  font-weight: 700;
  src: url(https://fonts.gstatic.com/s/inter/v20/bold-italic.ttf) format('truetype');
}
"#;
        let faces = extract_google_ttf_faces(sample);
        assert_eq!(faces.len(), 2);
        assert_eq!(faces[0].weight, "400");
        assert!(!faces[0].italic);
        assert_eq!(faces[1].weight, "700");
        assert!(faces[1].italic);
    }

    #[test]
    fn rejects_non_gstatic_urls() {
        assert!(!is_safe_google_font_asset_url("https://evil.example.com/font.ttf"));
        assert!(!is_safe_google_font_asset_url("https://fonts.gstatic.com/s/inter/v20/a.woff2"));
        assert!(is_safe_google_font_asset_url("https://fonts.gstatic.com/s/inter/v20/a.ttf"));
    }

    #[test]
    fn sanitizes_path_traversal_segments() {
        assert_eq!(sanitize_segment("../../etc/passwd"), "etc_passwd");
        assert_eq!(sanitize_segment("gdrive-1AbC_xYz"), "gdrive-1AbC_xYz");
    }

    #[test]
    fn builds_css2_query_with_italics_and_weights() {
        let url = build_google_css2_url(
            "Playfair Display",
            &[
                GoogleFontStyleInput { weight: 400, italic: false },
                GoogleFontStyleInput { weight: 700, italic: true },
            ],
        );
        assert_eq!(
            url,
            "https://fonts.googleapis.com/css2?family=Playfair+Display:ital,wght@0,400;1,700&display=swap"
        );
    }

    #[test]
    fn extracts_fontshare_desktop_variable_ttf_first_and_skips_web_duplicates() {
        use std::io::Write;
        let mut buf = Vec::new();
        {
            let mut writer = zip::ZipWriter::new(Cursor::new(&mut buf));
            let opts = zip::write::SimpleFileOptions::default();
            let payload = vec![0x42u8; 300];
            writer.start_file("Satoshi/Fonts/OTF/Satoshi-Regular.otf", opts).unwrap();
            writer.write_all(&payload).unwrap();
            writer.start_file("Satoshi/Fonts/OTF/Satoshi-Bold.otf", opts).unwrap();
            writer.write_all(&payload).unwrap();
            writer.start_file("Satoshi/Fonts/TTF/Satoshi-Variable.ttf", opts).unwrap();
            writer.write_all(&payload).unwrap();
            writer.start_file("Satoshi/Fonts/WEB/fonts/Satoshi-Regular.ttf", opts).unwrap();
            writer.write_all(&payload).unwrap();
            writer.start_file("Satoshi/Fonts/WEB/fonts/Satoshi-Regular.woff2", opts).unwrap();
            writer.write_all(&payload).unwrap();
            writer.finish().unwrap();
        }
        let extracted = extract_fontshare_desktop_files(&buf).unwrap();
        assert_eq!(extracted.len(), 1);
        assert_eq!(extracted[0].0, "Satoshi-Variable.ttf");
    }

    #[test]
    fn extracts_fontshare_falls_back_to_otf_when_no_ttf_exists() {
        use std::io::Write;
        let mut buf = Vec::new();
        {
            let mut writer = zip::ZipWriter::new(Cursor::new(&mut buf));
            let opts = zip::write::SimpleFileOptions::default();
            let payload = vec![0x42u8; 300];
            writer.start_file("Aktura/Fonts/OTF/Aktura-Regular.otf", opts).unwrap();
            writer.write_all(&payload).unwrap();
            writer.start_file("Aktura/Fonts/WEB/fonts/Aktura-Regular.ttf", opts).unwrap();
            writer.write_all(&payload).unwrap();
            writer.finish().unwrap();
        }
        let extracted = extract_fontshare_desktop_files(&buf).unwrap();
        assert_eq!(extracted.len(), 1);
        assert_eq!(extracted[0].0, "Aktura-Regular.otf");
    }

    #[test]
    fn detects_stale_single_file_google_font_cache() {
        let dir = std::env::temp_dir().join(format!("fontainer_gf_cache_test_{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();

        let multi_styles = vec![
            GoogleFontStyleInput { weight: 200, italic: false },
            GoogleFontStyleInput { weight: 400, italic: false },
            GoogleFontStyleInput { weight: 700, italic: false },
        ];
        // Empty cache always refreshes
        assert!(should_refresh_google_cache(&dir, &[], &multi_styles));
        // Pre-v1.3.5 single-file cache without marker refreshes when multiple styles exist
        assert!(should_refresh_google_cache(
            &dir,
            &["Cairo_400_0.ttf".to_string()],
            &multi_styles
        ));
        // Single style request does not refresh when 1 file is already cached
        assert!(!should_refresh_google_cache(
            &dir,
            &["Cairo_400_0.ttf".to_string()],
            &[GoogleFontStyleInput { weight: 400, italic: false }]
        ));
        // Once marker is written, never re-downloads even if Google returned fewer files
        fs::write(dir.join(GOOGLE_STYLE_CACHE_MARKER), b"1").unwrap();
        assert!(!should_refresh_google_cache(
            &dir,
            &["Material_400_0.ttf".to_string()],
            &multi_styles
        ));
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn dedupes_local_folder_fonts_with_variable_first_rule() {
        let input = vec![
            PathBuf::from("/fonts/Satoshi/OTF/Satoshi-Regular.otf"),
            PathBuf::from("/fonts/Satoshi/OTF/Satoshi-Bold.otf"),
            PathBuf::from("/fonts/Satoshi/TTF/Satoshi-Variable.ttf"),
            PathBuf::from("/fonts/Satoshi/WEB/Satoshi-Regular.ttf"),
            PathBuf::from("/fonts/Aktura/Aktura-Regular.otf"),
        ];
        let deduped = filter_folder_fonts_variable_first(input);
        assert_eq!(
            deduped,
            vec![
                PathBuf::from("/fonts/Aktura/Aktura-Regular.otf"),
                PathBuf::from("/fonts/Satoshi/TTF/Satoshi-Variable.ttf"),
            ]
        );
    }

    #[test]
    fn computes_and_prunes_only_inactive_cache_folders_safely() {
        let base = std::env::temp_dir().join(format!("fontainer_cache_prune_test_{}", std::process::id()));
        let _ = fs::remove_dir_all(&base);
        let cache_root = base.join("font-cache");
        let external_dir = base.join("external-zero-copy");
        let active_dir = cache_root.join("gf-inter");
        let inactive_dir_a = cache_root.join("gf-roboto");
        let inactive_dir_b = cache_root.join("fs-satoshi");

        fs::create_dir_all(&active_dir).unwrap();
        fs::create_dir_all(&inactive_dir_a).unwrap();
        fs::create_dir_all(&inactive_dir_b).unwrap();
        fs::create_dir_all(&external_dir).unwrap();

        let active_file = active_dir.join("w400_normal_0.ttf");
        let external_file = external_dir.join("CustomFont-Regular.ttf");
        fs::write(&active_file, vec![1u8; 1024]).unwrap();
        fs::write(inactive_dir_a.join("w400_normal_0.ttf"), vec![2u8; 2048]).unwrap();
        fs::write(inactive_dir_b.join("Satoshi-Variable.ttf"), vec![3u8; 4096]).unwrap();
        fs::write(&external_file, vec![4u8; 512]).unwrap();

        let mut entries = HashMap::new();
        entries.insert(
            "gf-inter".to_string(),
            ManifestFontEntry {
                font_id: "gf-inter".to_string(),
                display_name: "Inter".to_string(),
                source: "google".to_string(),
                temporary: false,
                files: vec![InstalledFontFile {
                    file_name: "w400_normal_0.ttf".to_string(),
                    installed_path: active_file.to_string_lossy().to_string(),
                    registry_name: None,
                    external_in_place: true,
                }],
            },
        );
        entries.insert(
            "localzc-custom".to_string(),
            ManifestFontEntry {
                font_id: "localzc-custom".to_string(),
                display_name: "CustomFont".to_string(),
                source: "local-drive".to_string(),
                temporary: false,
                files: vec![InstalledFontFile {
                    file_name: "CustomFont-Regular.ttf".to_string(),
                    installed_path: external_file.to_string_lossy().to_string(),
                    registry_name: None,
                    external_in_place: true,
                }],
            },
        );
        let manifest = ActivatorManifest { version: 1, entries };

        let stats = compute_cache_stats(&cache_root, &manifest, true);
        assert_eq!(stats.active_count, 1);
        assert_eq!(stats.active_bytes, 1024);
        assert_eq!(stats.inactive_count, 2);
        assert_eq!(stats.inactive_bytes, 6144);
        assert!(stats.auto_prune_inactive);

        let pruned = prune_inactive_cache_dirs(&cache_root, &manifest);
        assert_eq!(pruned.removed_folders, 2);
        assert_eq!(pruned.freed_bytes, 6144);
        assert_eq!(pruned.active_bytes, 1024);
        assert_eq!(pruned.inactive_bytes, 0);
        assert_eq!(pruned.inactive_count, 0);
        assert!(active_file.exists(), "Active manifest font must never be deleted");
        assert!(external_file.exists(), "External zero-copy font must never be deleted");
        assert!(!inactive_dir_a.exists());
        assert!(!inactive_dir_b.exists());

        let _ = fs::remove_dir_all(&base);
    }

    #[test]
    fn evaluates_adobe_core_sync_health_states() {
        let stopped = evaluate_adobe_core_sync_health("macos", true, true, false, true, Some(2), false);
        assert!(!stopped.healthy);
        assert!(stopped.message.unwrap().contains("Core Sync is stopped"));

        let stale = evaluate_adobe_core_sync_health("macos", true, true, true, true, Some(400), false);
        assert!(!stale.healthy);
        assert!(stale.entitlements_stale);

        let ok = evaluate_adobe_core_sync_health("macos", true, true, true, true, Some(12), false);
        assert!(ok.healthy);
        assert!(ok.message.is_none());

        let non_mac = evaluate_adobe_core_sync_health("windows", false, false, false, false, None, false);
        assert!(non_mac.healthy);
        assert!(!non_mac.supported);
    }

    #[test]
    #[ignore]
    fn live_fontshare_batch_smoke_test() {
        let rt = tokio::runtime::Builder::new_multi_thread()
            .enable_all()
            .build()
            .unwrap();
        rt.block_on(async {
            let slugs = [
                "satoshi",
                "clash-display",
                "general-sans",
                "cabinet-grotesk",
                "switzer",
                "ranade",
                "zodiak",
                "alpino",
                "bespoke-sans",
                "erode",
            ];
            let temp_root = std::env::temp_dir().join(format!("fontainer_fs_test_{}", std::process::id()));
            let _ = fs::remove_dir_all(&temp_root);
            fs::create_dir_all(&temp_root).unwrap();

            let before_fonts_dir_count = resolve_os_fonts_dir()
                .ok()
                .and_then(|d| fs::read_dir(d).ok())
                .map(|it| it.count())
                .unwrap_or(0);

            let client = reqwest::Client::builder()
                .user_agent("Fontainer/1.0")
                .timeout(std::time::Duration::from_secs(30))
                .build()
                .unwrap();
            let sem = Arc::new(Semaphore::new(4));
            let started = std::time::Instant::now();
            let mut handles = Vec::new();

            for slug in slugs {
                let sem = sem.clone();
                let client = client.clone();
                let family_cache = temp_root.join(format!("fs-{slug}"));
                fs::create_dir_all(&family_cache).unwrap();
                handles.push(tokio::spawn(async move {
                    let _permit = sem.acquire_owned().await.unwrap();
                    let names = download_and_cache_fontshare_zip(&client, slug, slug, &family_cache)
                        .await
                        .unwrap();
                    let fonts_dir = resolve_os_fonts_dir().unwrap();
                    let installed = register_cached_paths_in_os(
                        &fonts_dir,
                        &family_cache,
                        &format!("fs-{slug}"),
                        slug,
                        &names,
                        false,
                    )
                    .unwrap();
                    (slug, installed)
                }));
            }

            let mut total_files = 0usize;
            let mut all_installed = Vec::new();
            for h in handles {
                let (slug, installed) = h.await.unwrap();
                assert!(!installed.is_empty(), "No files installed for {slug}");
                for f in &installed {
                    assert!(f.external_in_place, "Expected in-place macOS registration for {slug}");
                }
                total_files += installed.len();
                all_installed.extend(installed);
            }
            let elapsed = started.elapsed();

            let after_fonts_dir_count = resolve_os_fonts_dir()
                .ok()
                .and_then(|d| fs::read_dir(d).ok())
                .map(|it| it.count())
                .unwrap_or(0);
            assert!(
                after_fonts_dir_count <= before_fonts_dir_count,
                "~/Library/Fonts file count must not grow!"
            );

            // Exercise batch CoreText registration + unregistration & clean up temp directory
            let paths: Vec<PathBuf> = all_installed
                .iter()
                .map(|f| PathBuf::from(&f.installed_path))
                .collect();
            #[cfg(target_os = "macos")]
            platform_os::register_fonts_batch(&paths);
            let unreg_items: Vec<(PathBuf, Option<String>)> = all_installed
                .iter()
                .map(|f| (PathBuf::from(&f.installed_path), f.registry_name.clone()))
                .collect();
            platform_os::unregister_fonts_batch(&unreg_items);
            let _ = fs::remove_dir_all(&temp_root);

            println!(
                "Live Fontshare smoke test OK: {} families ({} font files) downloaded, extracted, registered in-place & unregistered in {:.2?} (~/Library/Fonts untouched: {} files)",
                slugs.len(),
                total_files,
                elapsed,
                after_fonts_dir_count
            );
        });
    }
}
