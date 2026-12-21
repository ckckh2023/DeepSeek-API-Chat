#[cfg(target_os = "linux")]
use tauri::Manager;

/// Windows：无边框窗口拖拽区右键时，弹出系统窗口菜单（还原 / 移动 / 大小 / 最小化 / 最大化 / 关闭）。
/// 用 raw-window-handle 取 HWND，再经 windows-sys 调 Win32，避免与 Tauri 内部 windows crate 版本耦合。
#[cfg(target_os = "windows")]
#[tauri::command]
fn show_window_menu(window: tauri::WebviewWindow) -> Result<(), String> {
    use raw_window_handle::{HasWindowHandle, RawWindowHandle};
    use windows_sys::Win32::Foundation::{HWND, POINT};
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        GetCursorPos, GetSystemMenu, PostMessageW, SetForegroundWindow, TrackPopupMenu,
        TPM_LEFTALIGN, TPM_RETURNCMD, TPM_TOPALIGN, WM_SYSCOMMAND,
    };

    let handle = window.window_handle().map_err(|e| e.to_string())?;
    let hwnd = match handle.as_raw() {
        RawWindowHandle::Win32(h) => h.hwnd.get(),
        _ => return Ok(()),
    };

    unsafe {
        let hwnd = hwnd as HWND;
        let hmenu = GetSystemMenu(hwnd, 0);
        if hmenu as isize == 0 {
            return Ok(());
        }
        let mut pt = POINT { x: 0, y: 0 };
        let _ = GetCursorPos(&mut pt);
        let _ = SetForegroundWindow(hwnd);
        let cmd = TrackPopupMenu(
            hmenu,
            TPM_RETURNCMD | TPM_LEFTALIGN | TPM_TOPALIGN,
            pt.x,
            pt.y,
            0,
            hwnd,
            std::ptr::null(),
        );
        // cmd 为用户点选的菜单项命令，0 表示点了菜单外部取消
        if cmd != 0 {
            let _ = PostMessageW(hwnd, WM_SYSCOMMAND, cmd as usize, 0);
        }
    }
    Ok(())
}

/// 非 Windows：无系统菜单实现，空操作（前端也只在 Windows 才调用）。
#[cfg(not(target_os = "windows"))]
#[tauri::command]
fn show_window_menu(_window: tauri::WebviewWindow) -> Result<(), String> {
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default();

    // 单实例：再次点击快捷方式/重复启动时，不新开窗口，而是还原并聚焦已有窗口，然后本实例退出。
    // 该插件必须作为最先注册的插件（早于其它 plugin）。
    #[cfg(desktop)]
    let builder = builder.plugin(tauri_plugin_single_instance::init(|app, _argv, _cwd| {
        use tauri::Manager;
        if let Some(window) = app.get_webview_window("main") {
            let _ = window.unminimize();
            let _ = window.show();
            let _ = window.set_focus();
        }
    }));

    builder
        .invoke_handler(tauri::generate_handler![show_window_menu])
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_http::init())
        .plugin(tauri_plugin_opener::init())
        .on_permission_request(|_webview, kind| {
            // WebKitGTK 没有系统授权弹窗，麦克风请求直接放行；
            // Windows/macOS 保持 Default，继续由系统弹出权限提示。
            #[cfg(target_os = "linux")]
            {
                if matches!(kind, tauri::webview::PermissionKind::Microphone) {
                    return tauri::webview::PermissionResponse::Allow;
                }
            }
            #[cfg(not(target_os = "linux"))]
            let _ = kind;
            tauri::webview::PermissionResponse::Default
        })
        .setup(|app| {
            // WebKitGTK 的 getUserMedia 依赖 enable-media-stream，默认是关闭的。
            #[cfg(target_os = "linux")]
            {
                use webkit2gtk::{SettingsExt, WebViewExt};

                if let Some(window) = app.get_webview_window("main") {
                    window.with_webview(|webview| {
                        let view = webview.inner();
                        if let Some(settings) = view.settings() {
                            settings.set_enable_media_stream(true);
                            settings.set_enable_webrtc(true);
                        }
                    })?;
                }
            }
            #[cfg(not(target_os = "linux"))]
            let _ = app;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
