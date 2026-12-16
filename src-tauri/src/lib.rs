mod db;
mod lock;
mod server;
mod sync;

#[cfg(any(desktop, test))]
use serde::{Deserialize, Serialize};
use std::fs;
#[cfg(any(desktop, test))]
use std::path::Path;
use std::path::PathBuf;
#[cfg(any(desktop, test))]
use std::sync::Arc;
use std::time::Duration;
use tauri::{WebviewUrl, WebviewWindowBuilder};
#[cfg(desktop)]
use std::io::{Read, Write};
#[cfg(desktop)]
use std::net::{SocketAddr, TcpListener, TcpStream};
#[cfg(not(desktop))]
use std::net::TcpListener;
#[cfg(desktop)]
use std::sync::atomic::{AtomicBool, Ordering};
#[cfg(desktop)]
use std::sync::Mutex;
#[cfg(desktop)]
use tauri::WindowEvent;

#[cfg(target_os = "windows")]
#[repr(C)]
struct OpenFileNameW {
    l_struct_size: u32,
    hwnd_owner: isize,
    h_instance: isize,
    lpstr_filter: *const u16,
    lpstr_custom_filter: *mut u16,
    n_max_cust_filter: u32,
    n_filter_index: u32,
    lpstr_file: *mut u16,
    n_max_file: u32,
    lpstr_file_title: *mut u16,
    n_max_file_title: u32,
    lpstr_initial_dir: *const u16,
    lpstr_title: *const u16,
    flags: u32,
    n_file_offset: u16,
    n_file_extension: u16,
    lpstr_def_ext: *const u16,
    l_cust_data: isize,
    lpfn_hook: isize,
    lp_template_name: *const u16,
    pv_reserved: *mut std::ffi::c_void,
    dw_reserved: u32,
    flags_ex: u32,
}

#[cfg(target_os = "windows")]
fn to_wide_null(s: &str) -> Vec<u16> {
    use std::os::windows::ffi::OsStrExt;
    std::ffi::OsStr::new(s)
        .encode_wide()
        .chain(std::iter::once(0))
        .collect()
}

#[cfg(target_os = "windows")]
fn pick_save_markdown_path(hwnd_owner: isize, suggested_filename: &str) -> Option<PathBuf> {
    use std::ffi::OsString;
    use std::os::windows::ffi::{OsStrExt, OsStringExt};

    #[link(name = "comdlg32")]
    extern "system" {
        fn GetSaveFileNameW(lpofn: *mut OpenFileNameW) -> i32;
    }

    #[link(name = "ole32")]
    extern "system" {
        fn CoInitializeEx(pv_reserved: *mut std::ffi::c_void, dw_co_init: u32) -> i32;
        fn CoUninitialize();
    }

    const COINIT_APARTMENTTHREADED: u32 = 0x2;
    const COINIT_DISABLE_OLE1DDE: u32 = 0x4;
    const OFN_OVERWRITEPROMPT: u32 = 0x0000_0002;
    const OFN_NOCHANGEDIR: u32 = 0x0000_0008;
    const OFN_PATHMUSTEXIST: u32 = 0x0000_0800;
    const OFN_EXPLORER: u32 = 0x0008_0000;

    let filter: Vec<u16> = std::ffi::OsStr::new("Markdown (*.md)\0*.md\0All Files (*.*)\0*.*\0\0")
        .encode_wide()
        .collect();
    let title = to_wide_null("Export Note as Markdown");
    let def_ext = to_wide_null("md");

    let mut file_buf = vec![0u16; 4096];
    let suggested_wide: Vec<u16> = std::ffi::OsStr::new(suggested_filename)
        .encode_wide()
        .collect();
    let copy_len = suggested_wide.len().min(file_buf.len().saturating_sub(1));
    file_buf[..copy_len].copy_from_slice(&suggested_wide[..copy_len]);

    let mut ofn = OpenFileNameW {
        l_struct_size: std::mem::size_of::<OpenFileNameW>() as u32,
        hwnd_owner,
        h_instance: 0,
        lpstr_filter: filter.as_ptr(),
        lpstr_custom_filter: std::ptr::null_mut(),
        n_max_cust_filter: 0,
        n_filter_index: 1,
        lpstr_file: file_buf.as_mut_ptr(),
        n_max_file: file_buf.len() as u32,
        lpstr_file_title: std::ptr::null_mut(),
        n_max_file_title: 0,
        lpstr_initial_dir: std::ptr::null(),
        lpstr_title: title.as_ptr(),
        flags: OFN_EXPLORER | OFN_OVERWRITEPROMPT | OFN_PATHMUSTEXIST | OFN_NOCHANGEDIR,
        n_file_offset: 0,
        n_file_extension: 0,
        lpstr_def_ext: def_ext.as_ptr(),
        l_cust_data: 0,
        lpfn_hook: 0,
        lp_template_name: std::ptr::null(),
        pv_reserved: std::ptr::null_mut(),
        dw_reserved: 0,
        flags_ex: 0,
    };

    unsafe {
        let hr = CoInitializeEx(
            std::ptr::null_mut(),
            COINIT_APARTMENTTHREADED | COINIT_DISABLE_OLE1DDE,
        );
        let ok = GetSaveFileNameW(&mut ofn) != 0;
        if hr == 0 || hr == 1 {
            CoUninitialize();
        }
        if !ok {
            return None;
        }
    }

    let end = file_buf.iter().position(|&c| c == 0).unwrap_or(file_buf.len());
    if end == 0 {
        return None;
    }
    Some(PathBuf::from(OsString::from_wide(&file_buf[..end])))
}

#[cfg(not(target_os = "windows"))]
fn pick_save_markdown_path(_hwnd_owner: isize, _suggested_filename: &str) -> Option<PathBuf> {
    None
}

#[cfg(all(test, target_os = "windows", target_pointer_width = "64"))]
mod win_picker_tests {
    #[test]
    fn open_file_name_w_layout_matches_win32_x64() {
        assert_eq!(std::mem::size_of::<super::OpenFileNameW>(), 152);
    }
}

#[cfg(target_os = "windows")]
fn open_external_url_in_os(url: &str) -> Result<(), String> {
    #[link(name = "shell32")]
    extern "system" {
        fn ShellExecuteW(
            hwnd: isize,
            lp_operation: *const u16,
            lp_file: *const u16,
            lp_parameters: *const u16,
            lp_directory: *const u16,
            n_show_cmd: i32,
        ) -> isize;
    }
    const SW_SHOWNORMAL: i32 = 1;
    let op = to_wide_null("open");
    let target = to_wide_null(url);
    let result = unsafe {
        ShellExecuteW(
            0,
            op.as_ptr(),
            target.as_ptr(),
            std::ptr::null(),
            std::ptr::null(),
            SW_SHOWNORMAL,
        )
    };
    if result > 32 {
        Ok(())
    } else {
        Err(format!("Failed to open URL in system browser (code {result})."))
    }
}

#[cfg(target_os = "macos")]
fn open_external_url_in_os(url: &str) -> Result<(), String> {
    std::process::Command::new("open")
        .arg(url)
        .spawn()
        .map(|_| ())
        .map_err(|e| format!("Failed to launch browser: {e}"))
}

#[cfg(all(unix, not(target_os = "macos"), not(target_os = "android")))]
fn open_external_url_in_os(url: &str) -> Result<(), String> {
    std::process::Command::new("xdg-open")
        .arg(url)
        .spawn()
        .map(|_| ())
        .map_err(|e| format!("Failed to launch browser: {e}"))
}

#[cfg(target_os = "android")]
#[allow(dead_code)]
fn open_external_url_in_os(_url: &str) -> Result<(), String> {
    Err("External links open directly inside mobile WebView window.".to_string())
}

#[cfg(target_os = "windows")]
fn trim_process_memory() {
    #[link(name = "kernel32")]
    extern "system" {
        fn GetCurrentProcess() -> isize;
        fn SetProcessWorkingSetSize(
            h_process: isize,
            dw_minimum_working_set_size: usize,
            dw_maximum_working_set_size: usize,
        ) -> i32;
    }
    unsafe {
        let _ = SetProcessWorkingSetSize(GetCurrentProcess(), usize::MAX, usize::MAX);
    }
}

#[cfg(not(target_os = "windows"))]
fn trim_process_memory() {}

#[cfg(any(desktop, test))]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct WindowState {
    width: f64,
    height: f64,
    x: Option<f64>,
    y: Option<f64>,
    maximized: bool,
    #[serde(default)]
    always_on_top: bool,
}

#[cfg(any(desktop, test))]
impl Default for WindowState {
    fn default() -> Self {
        Self {
            width: 1280.0,
            height: 820.0,
            x: None,
            y: None,
            maximized: false,
            always_on_top: false,
        }
    }
}

#[cfg(any(desktop, test))]
const MIN_WINDOW_WIDTH: f64 = 360.0;
#[cfg(any(desktop, test))]
const MAX_WINDOW_WIDTH: f64 = 7680.0;
#[cfg(any(desktop, test))]
const MIN_WINDOW_HEIGHT: f64 = 480.0;
#[cfg(any(desktop, test))]
const MAX_WINDOW_HEIGHT: f64 = 4320.0;
#[cfg(any(desktop, test))]
const MEDIUM_WINDOW_WIDTH: f64 = 1040.0;
#[cfg(any(desktop, test))]
const MEDIUM_WINDOW_HEIGHT: f64 = 700.0;

#[cfg(any(desktop, test))]
fn compute_medium_window_size(monitor_logical: Option<(f64, f64)>) -> (f64, f64) {
    if let Some((mw, mh)) = monitor_logical {
        if mw.is_finite() && mh.is_finite() && mw > 0.0 && mh > 0.0 {
            let max_w = (mw - 64.0).max(MIN_WINDOW_WIDTH);
            let max_h = (mh - 80.0).max(MIN_WINDOW_HEIGHT);
            return (
                MEDIUM_WINDOW_WIDTH.min(max_w),
                MEDIUM_WINDOW_HEIGHT.min(max_h),
            );
        }
    }
    (MEDIUM_WINDOW_WIDTH, MEDIUM_WINDOW_HEIGHT)
}

#[cfg(desktop)]
fn monitor_logical_size(window: &tauri::WebviewWindow) -> Option<(f64, f64)> {
    window.current_monitor().ok().flatten().map(|m| {
        let scale = m.scale_factor().max(0.5);
        let size = m.size();
        (
            f64::from(size.width) / scale,
            f64::from(size.height) / scale,
        )
    })
}

#[cfg(desktop)]
fn is_near_fullscreen(
    logical_width: f64,
    logical_height: f64,
    monitor_logical: Option<(f64, f64)>,
) -> bool {
    match monitor_logical {
        Some((mw, mh)) if mw > 0.0 && mh > 0.0 => {
            logical_width >= mw * 0.94 && logical_height >= mh * 0.92
        }
        _ => false,
    }
}

#[cfg(desktop)]
fn resize_window_to_medium(window: &tauri::WebviewWindow) -> Result<(), String> {
    let (target_w, target_h) = compute_medium_window_size(monitor_logical_size(window));
    if window.is_minimized().unwrap_or(false) {
        let _ = window.unminimize();
    }
    if window.is_maximized().unwrap_or(false) {
        window
            .unmaximize()
            .map_err(|e| format!("Failed to unmaximize window: {e}"))?;
    }
    window
        .set_size(tauri::Size::Logical(tauri::LogicalSize::new(
            target_w, target_h,
        )))
        .map_err(|e| format!("Failed to resize window: {e}"))?;
    let _ = window.center();
    let _ = window.set_focus();
    Ok(())
}

#[cfg(any(desktop, test))]
fn has_maximized_frame_offset(pos_x: Option<f64>, pos_y: Option<f64>) -> bool {
    pos_x.is_some_and(|x| x <= -4.0) && pos_y.is_some_and(|y| y <= -4.0)
}

#[cfg(any(desktop, test))]
fn normalize_window_state(parsed: WindowState) -> WindowState {
    if !parsed.maximized && has_maximized_frame_offset(parsed.x, parsed.y) {
        return WindowState {
            width: MEDIUM_WINDOW_WIDTH,
            height: MEDIUM_WINDOW_HEIGHT,
            x: None,
            y: None,
            maximized: false,
            always_on_top: parsed.always_on_top,
        };
    }

    let width = if parsed.width.is_finite() {
        parsed.width.clamp(MIN_WINDOW_WIDTH, MAX_WINDOW_WIDTH)
    } else {
        1280.0
    };
    let height = if parsed.height.is_finite() {
        parsed.height.clamp(MIN_WINDOW_HEIGHT, MAX_WINDOW_HEIGHT)
    } else {
        820.0
    };
    let x = parsed
        .x
        .filter(|v| v.is_finite() && *v >= -3200.0 && *v <= 10000.0);
    let y = parsed
        .y
        .filter(|v| v.is_finite() && *v >= -2000.0 && *v <= 6000.0);

    WindowState {
        width,
        height,
        x,
        y,
        maximized: parsed.maximized,
        always_on_top: parsed.always_on_top,
    }
}

#[cfg(desktop)]
fn load_window_state(path: &Path) -> WindowState {
    let Ok(raw) = fs::read_to_string(path) else {
        return WindowState::default();
    };
    let Ok(parsed) = serde_json::from_str::<WindowState>(&raw) else {
        return WindowState::default();
    };
    normalize_window_state(parsed)
}

#[cfg(any(desktop, test))]
fn compute_next_window_state(
    prev: &WindowState,
    maximized: bool,
    minimized: bool,
    always_on_top: bool,
    logical_width: f64,
    logical_height: f64,
    pos_x: Option<f64>,
    pos_y: Option<f64>,
) -> Option<WindowState> {
    if minimized {
        return None;
    }

    if maximized {
        return Some(WindowState {
            width: prev.width.clamp(MIN_WINDOW_WIDTH, MAX_WINDOW_WIDTH),
            height: prev.height.clamp(MIN_WINDOW_HEIGHT, MAX_WINDOW_HEIGHT),
            x: prev.x,
            y: prev.y,
            maximized: true,
            always_on_top,
        });
    }

    if has_maximized_frame_offset(pos_x, pos_y) {
        return None;
    }

    Some(normalize_window_state(WindowState {
        width: logical_width,
        height: logical_height,
        x: pos_x.or(prev.x),
        y: pos_y.or(prev.y),
        maximized: false,
        always_on_top,
    }))
}

#[cfg(desktop)]
fn save_window_state(
    path: &Path,
    window: &tauri::WebviewWindow,
    state_lock: &Mutex<WindowState>,
    last_flush_lock: &Mutex<Option<std::time::Instant>>,
    save_ready: &AtomicBool,
    always_on_top_flag: &AtomicBool,
    write_now: bool,
) {
    if !save_ready.load(Ordering::SeqCst) {
        return;
    }

    let minimized = window.is_minimized().unwrap_or(false);
    let maximized = window.is_maximized().unwrap_or(false);
    let always_on_top = always_on_top_flag.load(Ordering::SeqCst);
    let scale = window.scale_factor().unwrap_or(1.0).max(0.5);
    let Ok(size) = window.inner_size() else {
        return;
    };
    if size.width == 0 || size.height == 0 {
        return;
    }

    let logical_width = f64::from(size.width) / scale;
    let logical_height = f64::from(size.height) / scale;

    let (pos_x, pos_y) = match window.outer_position() {
        Ok(pos) if pos.x > -30000 && pos.y > -30000 => (
            Some(f64::from(pos.x) / scale),
            Some(f64::from(pos.y) / scale),
        ),
        _ => (None, None),
    };

    let Ok(mut guard) = state_lock.lock() else {
        return;
    };
    let Some(next) = compute_next_window_state(
        &guard,
        maximized,
        minimized,
        always_on_top,
        logical_width,
        logical_height,
        pos_x,
        pos_y,
    ) else {
        return;
    };
    if *guard == next && !write_now {
        return;
    }
    *guard = next.clone();
    drop(guard);

    let should_write = if write_now {
        true
    } else if let Ok(mut last) = last_flush_lock.lock() {
        let now = std::time::Instant::now();
        let due = last
            .map(|prev| now.duration_since(prev) >= Duration::from_millis(400))
            .unwrap_or(true);
        if due {
            *last = Some(now);
        }
        due
    } else {
        true
    };

    if should_write {
        if let Ok(json) = serde_json::to_string_pretty(&next) {
            let _ = fs::write(path, json);
        }
    }
}

#[cfg(desktop)]
fn try_focus_existing_instance(port_file: &Path) -> bool {
    let Ok(raw) = fs::read_to_string(port_file) else {
        return false;
    };
    let Ok(port) = raw.trim().parse::<u16>() else {
        return false;
    };
    if port == 0 {
        return false;
    }

    let addr = SocketAddr::from(([127, 0, 0, 1], port));
    let Ok(mut stream) = TcpStream::connect_timeout(&addr, Duration::from_millis(300)) else {
        return false;
    };
    let _ = stream.set_read_timeout(Some(Duration::from_millis(300)));
    let _ = stream.set_write_timeout(Some(Duration::from_millis(300)));

    let req = format!(
        "POST /api/internal/focus HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"
    );
    if stream.write_all(req.as_bytes()).is_err() {
        return false;
    }

    let mut resp = [0_u8; 128];
    let Ok(n) = stream.read(&mut resp) else {
        return false;
    };
    let head = String::from_utf8_lossy(&resp[..n]);
    head.contains("200")
}

#[cfg(desktop)]
pub fn run() {
    let data_dir = db::resolve_data_dir();
    let _ = fs::create_dir_all(&data_dir);
    let port_file: PathBuf = data_dir.join("instance.port");
    let window_state_file: PathBuf = data_dir.join("window-state.json");

    if try_focus_existing_instance(&port_file) {
        return;
    }

    let _rt = tokio::runtime::Builder::new_multi_thread()
        .worker_threads(2)
        .max_blocking_threads(2)
        .enable_all()
        .build()
        .expect("failed to build desktop async runtime");
    tauri::async_runtime::set(_rt.handle().clone());

    let db_state = db::DbState::open(&data_dir).expect("failed to initialize SQLite database");

    let std_listener =
        TcpListener::bind("127.0.0.1:0").expect("failed to bind local desktop server port");
    let port = std_listener
        .local_addr()
        .expect("failed to read bound port")
        .port();
    std_listener
        .set_nonblocking(true)
        .expect("failed to configure nonblocking listener");

    let _ = fs::write(&port_file, port.to_string());
    let cleanup_port_file = port_file.clone();

    tauri::Builder::default()
        .setup(move |app| {
            let initial_bounds = load_window_state(&window_state_file);
            let initial_maximized = initial_bounds.maximized;
            let initial_always_on_top = initial_bounds.always_on_top;
            let live_window_state = Arc::new(Mutex::new(initial_bounds.clone()));
            let last_window_flush = Arc::new(Mutex::new(None::<std::time::Instant>));
            let last_memory_trim = Arc::new(Mutex::new(None::<std::time::Instant>));
            let save_ready = Arc::new(AtomicBool::new(false));
            let always_on_top_flag = Arc::new(AtomicBool::new(initial_always_on_top));

            let window_slot: Arc<std::sync::OnceLock<tauri::WebviewWindow>> =
                Arc::new(std::sync::OnceLock::new());
            let revealed = Arc::new(AtomicBool::new(false));

            let focus_slot = Arc::clone(&window_slot);
            let focus_cb: Arc<dyn Fn() + Send + Sync> = Arc::new(move || {
                if let Some(w) = focus_slot.get() {
                    let _ = w.unminimize();
                    let _ = w.show();
                    let _ = w.set_focus();
                }
            });

            let ready_slot = Arc::clone(&window_slot);
            let ready_flag = Arc::clone(&revealed);
            let ready_save_flag = Arc::clone(&save_ready);
            let ready_cb: Arc<dyn Fn() + Send + Sync> = Arc::new(move || {
                if !ready_flag.swap(true, Ordering::SeqCst) {
                    if let Some(w) = ready_slot.get() {
                        if initial_maximized {
                            let _ = w.maximize();
                            let _ = w.show();
                            let _ = w.maximize();
                        } else {
                            let _ = w.show();
                        }
                        let _ = w.set_focus();
                    }
                    ready_save_flag.store(true, Ordering::SeqCst);
                }
            });

            let picker_slot = Arc::clone(&window_slot);
            let save_picker_cb: Arc<dyn Fn(&str) -> Option<PathBuf> + Send + Sync> =
                Arc::new(move |suggested: &str| {
                    #[cfg(target_os = "windows")]
                    let hwnd = picker_slot
                        .get()
                        .and_then(|w| w.hwnd().ok())
                        .map(|h| h.0 as isize)
                        .unwrap_or(0);
                    #[cfg(not(target_os = "windows"))]
                    let hwnd = {
                        let _ = &picker_slot;
                        0
                    };
                    pick_save_markdown_path(hwnd, suggested)
                });

            let open_url_cb: Arc<dyn Fn(&str) -> Result<(), String> + Send + Sync> =
                Arc::new(|url: &str| open_external_url_in_os(url));

            let action_slot = Arc::clone(&window_slot);
            let action_state_path = window_state_file.clone();
            let action_state_lock = Arc::clone(&live_window_state);
            let action_flush_lock = Arc::clone(&last_window_flush);
            let action_save_ready = Arc::clone(&save_ready);
            let action_pin_flag = Arc::clone(&always_on_top_flag);
            let window_action_cb: Arc<
                dyn Fn(&str) -> Result<server::WindowControlState, String> + Send + Sync,
            > = Arc::new(move |action: &str| {
                let Some(w) = action_slot.get() else {
                    return Ok(server::WindowControlState {
                        maximized: false,
                        always_on_top: action_pin_flag.load(Ordering::SeqCst),
                    });
                };
                match action {
                    "state" => Ok(server::WindowControlState {
                        maximized: w.is_maximized().unwrap_or(false),
                        always_on_top: action_pin_flag.load(Ordering::SeqCst),
                    }),
                    "medium" => {
                        resize_window_to_medium(w)?;
                        save_window_state(
                            &action_state_path,
                            w,
                            &action_state_lock,
                            &action_flush_lock,
                            &action_save_ready,
                            &action_pin_flag,
                            true,
                        );
                        Ok(server::WindowControlState {
                            maximized: false,
                            always_on_top: action_pin_flag.load(Ordering::SeqCst),
                        })
                    }
                    "toggle-always-on-top" => {
                        let next_pinned = !action_pin_flag.load(Ordering::SeqCst);
                        w.set_always_on_top(next_pinned)
                            .map_err(|e| format!("Failed to update always-on-top state: {e}"))?;
                        action_pin_flag.store(next_pinned, Ordering::SeqCst);
                        save_window_state(
                            &action_state_path,
                            w,
                            &action_state_lock,
                            &action_flush_lock,
                            &action_save_ready,
                            &action_pin_flag,
                            true,
                        );
                        Ok(server::WindowControlState {
                            maximized: w.is_maximized().unwrap_or(false),
                            always_on_top: next_pinned,
                        })
                    }
                    "minimize" => {
                        w.minimize()
                            .map_err(|e| format!("Failed to minimize window: {e}"))?;
                        Ok(server::WindowControlState {
                            maximized: w.is_maximized().unwrap_or(false),
                            always_on_top: action_pin_flag.load(Ordering::SeqCst),
                        })
                    }
                    "toggle-maximize" => {
                        if w.is_maximized().unwrap_or(false) {
                            w.unmaximize()
                                .map_err(|e| format!("Failed to restore window: {e}"))?;
                            let mon = monitor_logical_size(w);
                            let scale = w.scale_factor().unwrap_or(1.0).max(0.5);
                            let restored_near_full = w
                                .inner_size()
                                .ok()
                                .map(|s| {
                                    is_near_fullscreen(
                                        f64::from(s.width) / scale,
                                        f64::from(s.height) / scale,
                                        mon,
                                    )
                                })
                                .unwrap_or(false);
                            let prev_near_full = action_state_lock
                                .lock()
                                .ok()
                                .map(|g| is_near_fullscreen(g.width, g.height, mon))
                                .unwrap_or(false);
                            if restored_near_full || prev_near_full {
                                resize_window_to_medium(w)?;
                            }
                            save_window_state(
                                &action_state_path,
                                w,
                                &action_state_lock,
                                &action_flush_lock,
                                &action_save_ready,
                                &action_pin_flag,
                                true,
                            );
                        } else {
                            w.maximize()
                                .map_err(|e| format!("Failed to maximize window: {e}"))?;
                        }
                        Ok(server::WindowControlState {
                            maximized: w.is_maximized().unwrap_or(false),
                            always_on_top: action_pin_flag.load(Ordering::SeqCst),
                        })
                    }
                    "close" => {
                        w.close()
                            .map_err(|e| format!("Failed to close window: {e}"))?;
                        Ok(server::WindowControlState {
                            maximized: false,
                            always_on_top: action_pin_flag.load(Ordering::SeqCst),
                        })
                    }
                    "start-drag" => {
                        w.start_dragging()
                            .map_err(|e| format!("Failed to drag window: {e}"))?;
                        Ok(server::WindowControlState {
                            maximized: w.is_maximized().unwrap_or(false),
                            always_on_top: action_pin_flag.load(Ordering::SeqCst),
                        })
                    }
                    _ => Err("Unknown window action.".to_string()),
                }
            });

            let app_router = server::build_router_with_callbacks(
                db_state.clone(),
                Some(focus_cb),
                Some(Arc::clone(&ready_cb)),
                Some(save_picker_cb),
                Some(open_url_cb),
                Some(window_action_cb),
            );
            let auto_backup_db = db_state.clone();
            tauri::async_runtime::spawn(async move {
                tokio::time::sleep(Duration::from_secs(12)).await;
                let _ = tauri::async_runtime::spawn_blocking(move || {
                    let _ = auto_backup_db.ensure_auto_backup(360);
                    let _ = auto_backup_db.prune_orphan_uploads(3600);
                })
                .await;
            });
            tauri::async_runtime::spawn(async move {
                let listener = tokio::net::TcpListener::from_std(std_listener)
                    .expect("failed to create tokio listener");
                if let Err(err) = axum::serve(listener, app_router).await {
                    eprintln!("Embedded server error: {err}");
                }
            });

            let url = format!("http://127.0.0.1:{port}/")
                .parse()
                .expect("valid localhost url");

            let mut builder = WebviewWindowBuilder::new(app, "main", WebviewUrl::External(url))
                .title("puggyNote")
                .decorations(false)
                .shadow(true)
                .always_on_top(initial_always_on_top)
                .inner_size(initial_bounds.width, initial_bounds.height)
                .min_inner_size(MIN_WINDOW_WIDTH, MIN_WINDOW_HEIGHT)
                .visible(false)
                .background_color(tauri::window::Color(21, 20, 22, 255))
                .additional_browser_args(
                    "--js-flags=--max-old-space-size=128 --optimize-for-size \
                     --disk-cache-size=524288 --media-cache-size=524288 \
                     --disable-gpu-shader-disk-cache \
                     --num-raster-threads=1 --renderer-process-limit=1 \
                     --disable-extensions --disable-sync --disable-background-networking \
                     --disable-component-update --disable-default-apps \
                     --disable-domain-reliability --disable-client-side-phishing-detection \
                     --no-first-run --disable-breakpad \
                     --disable-features=Translate,BackForwardCache,MediaRouter,OptimizationHints,InterestFeedContentSuggestions,msEdgeAccountConsistency,msEdgeSmartScreen",
                )
                .disable_drag_drop_handler();

            if let (Some(x), Some(y)) = (initial_bounds.x, initial_bounds.y) {
                builder = builder.position(x, y);
            } else {
                builder = builder.center();
            }
            if initial_bounds.maximized {
                builder = builder.maximized(true);
            }

            let window = builder.build()?;
            let _ = window_slot.set(window.clone());

            tauri::async_runtime::spawn(async move {
                tokio::time::sleep(Duration::from_millis(900)).await;
                ready_cb();
            });

            let state_window = window.clone();
            let state_path = window_state_file.clone();
            let event_state_lock = Arc::clone(&live_window_state);
            let event_flush_lock = Arc::clone(&last_window_flush);
            let event_save_ready = Arc::clone(&save_ready);
            let event_pin_flag = Arc::clone(&always_on_top_flag);
            let event_trim_lock = Arc::clone(&last_memory_trim);
            let close_port_path = cleanup_port_file.clone();
            let close_db = db_state.clone();
            let maybe_trim_idle_memory = move |force: bool| {
                let due = if force {
                    true
                } else if let Ok(mut guard) = event_trim_lock.lock() {
                    let now = std::time::Instant::now();
                    let ok = guard
                        .map(|prev| now.duration_since(prev) >= Duration::from_secs(20))
                        .unwrap_or(true);
                    if ok {
                        *guard = Some(now);
                    }
                    ok
                } else {
                    false
                };
                if due {
                    close_db.shrink_memory();
                    trim_process_memory();
                }
            };
            let shutdown_db = db_state.clone();
            window.on_window_event(move |event| match event {
                WindowEvent::Focused(false) => {
                    maybe_trim_idle_memory(false);
                }
                WindowEvent::Resized(_) => {
                    if state_window.is_minimized().unwrap_or(false) {
                        maybe_trim_idle_memory(true);
                    }
                    save_window_state(
                        &state_path,
                        &state_window,
                        &event_state_lock,
                        &event_flush_lock,
                        &event_save_ready,
                        &event_pin_flag,
                        false,
                    );
                }
                WindowEvent::Moved(_) => {
                    save_window_state(
                        &state_path,
                        &state_window,
                        &event_state_lock,
                        &event_flush_lock,
                        &event_save_ready,
                        &event_pin_flag,
                        false,
                    );
                }
                WindowEvent::CloseRequested { .. } | WindowEvent::Destroyed => {
                    save_window_state(
                        &state_path,
                        &state_window,
                        &event_state_lock,
                        &event_flush_lock,
                        &event_save_ready,
                        &event_pin_flag,
                        true,
                    );
                    shutdown_db.compact_for_shutdown();
                    let _ = fs::remove_file(&close_port_path);
                }
                _ => {}
            });

            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running puggyNote desktop application");

    let _ = fs::remove_file(port_file);
}

#[cfg(not(desktop))]
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    use tauri::Manager;

    let _rt = tokio::runtime::Builder::new_multi_thread()
        .worker_threads(2)
        .max_blocking_threads(2)
        .enable_all()
        .build()
        .expect("failed to build mobile async runtime");
    tauri::async_runtime::set(_rt.handle().clone());

    tauri::Builder::default()
        .setup(|app| {
            let data_dir = app
                .path()
                .app_data_dir()
                .unwrap_or_else(|_| db::resolve_data_dir());
            let _ = fs::create_dir_all(&data_dir);
            let db_state =
                db::DbState::open(&data_dir).expect("failed to initialize SQLite database");

            let std_listener = TcpListener::bind("127.0.0.1:0")
                .expect("failed to bind local mobile server port");
            let port = std_listener
                .local_addr()
                .expect("failed to read bound port")
                .port();
            std_listener
                .set_nonblocking(true)
                .expect("failed to configure nonblocking listener");

            let app_router =
                server::build_router_with_callbacks(db_state.clone(), None, None, None, None, None);

            let auto_backup_db = db_state.clone();
            tauri::async_runtime::spawn(async move {
                tokio::time::sleep(Duration::from_secs(12)).await;
                let _ = tauri::async_runtime::spawn_blocking(move || {
                    let _ = auto_backup_db.ensure_auto_backup(360);
                    let _ = auto_backup_db.prune_orphan_uploads(3600);
                })
                .await;
            });

            tauri::async_runtime::spawn(async move {
                let listener = tokio::net::TcpListener::from_std(std_listener)
                    .expect("failed to create tokio listener");
                if let Err(err) = axum::serve(listener, app_router).await {
                    eprintln!("Embedded mobile server error: {err}");
                }
            });

            let url = format!("http://127.0.0.1:{port}/")
                .parse()
                .expect("valid localhost url");

            WebviewWindowBuilder::new(app, "main", WebviewUrl::External(url)).build()?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running puggyNote mobile application");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn clamps_compact_and_oversized_bounds() {
        let clamped = normalize_window_state(WindowState {
            width: 240.0,
            height: 320.0,
            x: Some(80.0),
            y: Some(60.0),
            maximized: false,
            always_on_top: false,
        });
        assert_eq!(clamped.width, MIN_WINDOW_WIDTH);
        assert_eq!(clamped.height, MIN_WINDOW_HEIGHT);
        assert!(!clamped.maximized);

        let compact = normalize_window_state(WindowState {
            width: 420.0,
            height: 680.0,
            x: Some(120.0),
            y: Some(140.0),
            maximized: false,
            always_on_top: true,
        });
        assert_eq!(compact.width, 420.0);
        assert_eq!(compact.height, 680.0);
        assert!(compact.always_on_top);
    }

    #[test]
    fn preserves_normal_bounds_when_maximized_and_ignores_minimized() {
        let prev = WindowState {
            width: 502.0,
            height: 700.0,
            x: Some(100.0),
            y: Some(120.0),
            maximized: false,
            always_on_top: true,
        };
        let while_max = compute_next_window_state(
            &prev,
            true,
            false,
            true,
            1920.0,
            1080.0,
            Some(0.0),
            Some(0.0),
        )
        .expect("maximized state returned");
        assert!(while_max.maximized);
        assert!(while_max.always_on_top);
        assert_eq!(while_max.width, 502.0);
        assert_eq!(while_max.height, 700.0);
        assert_eq!(while_max.x, Some(100.0));
        assert_eq!(while_max.y, Some(120.0));

        assert!(
            compute_next_window_state(&while_max, false, true, true, 160.0, 28.0, None, None)
                .is_none()
        );
    }

    #[test]
    fn medium_size_clamps_to_smaller_monitors() {
        assert_eq!(
            compute_medium_window_size(None),
            (MEDIUM_WINDOW_WIDTH, MEDIUM_WINDOW_HEIGHT)
        );
        assert_eq!(
            compute_medium_window_size(Some((1920.0, 1080.0))),
            (MEDIUM_WINDOW_WIDTH, MEDIUM_WINDOW_HEIGHT)
        );
        assert_eq!(
            compute_medium_window_size(Some((900.0, 620.0))),
            (836.0, 540.0)
        );
    }

    #[test]
    fn ignores_maximized_frame_offset_and_recovers_corrupted_bounds() {
        let corrupted = normalize_window_state(WindowState {
            width: 1536.0,
            height: 888.8,
            x: Some(-7.2),
            y: Some(-7.2),
            maximized: false,
            always_on_top: true,
        });
        assert_eq!(corrupted.width, MEDIUM_WINDOW_WIDTH);
        assert_eq!(corrupted.height, MEDIUM_WINDOW_HEIGHT);
        assert_eq!(corrupted.x, None);
        assert_eq!(corrupted.y, None);
        assert!(!corrupted.maximized);
        assert!(corrupted.always_on_top);

        let prev = WindowState::default();
        assert!(
            compute_next_window_state(
                &prev,
                false,
                false,
                false,
                1536.0,
                888.8,
                Some(-7.2),
                Some(-7.2)
            )
            .is_none()
        );
    }

    #[test]
    fn parses_legacy_window_state_without_always_on_top() {
        let legacy_json = r#"{"width":1040,"height":700,"x":120,"y":80,"maximized":false}"#;
        let parsed: WindowState = serde_json::from_str(legacy_json).expect("legacy json");
        assert!(!parsed.always_on_top);
        assert_eq!(parsed.width, 1040.0);
    }
}
