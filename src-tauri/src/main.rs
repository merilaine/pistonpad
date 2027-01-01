// The Windows application: the same pages as on the site, in a window of their own.
// It only adds what a page cannot do: open a circuit with a double click, and open links in the browser.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::{
    fs,
    path::{Path, PathBuf},
    sync::Mutex,
    time::Duration,
};

use tauri::{
    webview::{DownloadEvent, NewWindowFeatures, NewWindowResponse, WebviewWindowBuilder},
    window::Color,
    AppHandle, Emitter, Manager, State, Url, WebviewUrl, WindowEvent, Wry,
};
use tauri_plugin_opener::OpenerExt;

/// A larger file is certainly not a circuit
const MOST_BYTES: u64 = 50 * 1024 * 1024;

#[derive(Clone, serde::Serialize)]
struct Opened {
    name: String,
    text: String,
}

/// The circuit the program was started with. The page asks for it when it is ready
struct Waiting(Mutex<Option<Opened>>);

#[tauri::command]
fn waiting_file(waiting: State<Waiting>) -> Option<Opened> {
    waiting.0.lock().ok()?.take()
}

/// The ground of the start page
const PAPER: Color = Color(0xf1, 0xf6, 0xf7, 0xff);

/// The window is made hidden: an empty frame would be seen until the page is drawn
fn show_main(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        if !window.is_visible().unwrap_or(false) {
            let _ = window.show();
            let _ = window.set_focus();
        }
    }
}

#[tauri::command]
fn page_ready(app: AppHandle) {
    show_main(&app);
}

/// The file that was saved last. The page only says "show it" and never names a path
struct Saved(Mutex<Option<PathBuf>>);

#[tauri::command]
fn show_saved(app: AppHandle, saved: State<Saved>) {
    let path = saved.0.lock().ok().and_then(|p| p.clone());
    if let Some(path) = path {
        let _ = app.opener().reveal_item_in_dir(path);
    }
}

/// A browser shows that a file has been saved, here the page is told to do it. Without a name it did not work
fn after_download(app: &AppHandle, event: DownloadEvent) {
    if let DownloadEvent::Finished { path, success, .. } = event {
        let path = path.filter(|_| success);
        let name = path
            .as_ref()
            .and_then(|p| p.file_name())
            .map(|n| n.to_string_lossy().into_owned());
        if let Ok(mut last) = app.state::<Saved>().0.lock() {
            *last = path;
        }
        let _ = app.emit_to("main", "saved", name);
    }
}

// ---- the sheet, the program and the diagram on a second monitor ----
/// The page opens an empty window with the address about:blank#program1 and fills it. Here it gets the looks of a window
/// of the program: with the icon and the title, without the line for an address
const OUTSIDE: &str = "outside-";

fn outside_window(
    app: &AppHandle,
    url: &Url,
    features: NewWindowFeatures,
) -> NewWindowResponse<Wry> {
    let Some(id) = url.fragment().map(str::to_owned) else {
        return NewWindowResponse::Allow;
    };
    let Ok(blank) = "about:blank".parse() else {
        return NewWindowResponse::Allow;
    };
    let built =
        WebviewWindowBuilder::new(app, format!("{OUTSIDE}{id}"), WebviewUrl::External(blank))
            .title("PistonPad")
            .window_features(features)
            .background_color(PAPER)
            .on_document_title_changed(|window, title| {
                let _ = window.set_title(&title);
            })
            .build();
    match built {
        Ok(window) => {
            let app = app.clone();
            window.on_window_event(move |event| {
                if matches!(event, WindowEvent::Destroyed) {
                    let _ = app.emit_to("main", "outside-closed", &id);
                }
            });
            NewWindowResponse::Create { window }
        }
        // rather a plain window than none
        Err(_) => NewWindowResponse::Allow,
    }
}

/// `false`: there is no such window here, the page closes it itself
#[tauri::command]
fn close_outside(app: AppHandle, id: &str) -> bool {
    app.get_webview_window(&format!("{OUTSIDE}{id}"))
        .is_some_and(|w| w.destroy().is_ok())
}

#[tauri::command]
fn show_outside(app: AppHandle, id: &str) {
    if let Some(window) = app.get_webview_window(&format!("{OUTSIDE}{id}")) {
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

/// The first .pstn file among the arguments, `args[0]` is the program itself
fn file_in(args: &[String], folder: &Path) -> Option<Opened> {
    let path = args.iter().skip(1).map(|a| folder.join(a)).find(|p| {
        p.extension()
            .is_some_and(|e| e.eq_ignore_ascii_case("pstn"))
    })?;
    if fs::metadata(&path).ok()?.len() > MOST_BYTES {
        return None;
    }
    Some(Opened {
        name: path.file_name()?.to_string_lossy().into_owned(),
        text: fs::read_to_string(&path).ok()?,
    })
}

fn main() {
    tauri::Builder::default()
        // has to be the first one: a second start only hands its file over to the window that is open
        .plugin(tauri_plugin_single_instance::init(|app, args, folder| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
            if let Some(file) = file_in(&args, Path::new(&folder)) {
                let _ = app.emit("open-file", file);
            }
        }))
        // the plugin would catch clicks on links itself and ask for a permission the page does not have
        .plugin(
            tauri_plugin_opener::Builder::new()
                .open_js_links_on_click(false)
                .build(),
        )
        .invoke_handler(tauri::generate_handler![
            waiting_file,
            page_ready,
            show_saved,
            close_outside,
            show_outside
        ])
        .setup(|app| {
            let args: Vec<String> = std::env::args().collect();
            let folder = std::env::current_dir().unwrap_or_default();
            app.manage(Saved(Mutex::new(None)));
            app.manage(Waiting(Mutex::new(file_in(&args, &folder))));

            let handle = app.handle().clone();
            let main = WebviewWindowBuilder::new(app, "main", WebviewUrl::default())
                .title("PistonPad")
                .inner_size(1440.0, 900.0)
                .min_inner_size(400.0, 500.0)
                .maximized(true)
                .visible(false)
                .background_color(PAPER)
                .on_download(|webview, event| {
                    after_download(webview.app_handle(), event);
                    true
                })
                .on_new_window(move |url, features| {
                    if url.scheme() == "about" {
                        return outside_window(&handle, &url, features);
                    }
                    // a finished PDF to look at
                    if url.scheme() == "blob" {
                        return NewWindowResponse::Allow;
                    }
                    if matches!(url.scheme(), "https" | "mailto") {
                        let _ = handle.opener().open_url(url.as_str(), None::<&str>);
                    }
                    NewWindowResponse::Deny
                })
                .build()?;
            // a page that does not answer is shown as it is
            let handle = app.handle().clone();
            std::thread::spawn(move || {
                std::thread::sleep(Duration::from_secs(5));
                show_main(&handle);
            });
            // the other windows show what the main one calculates
            let handle = app.handle().clone();
            main.on_window_event(move |event| {
                if matches!(event, WindowEvent::Destroyed) {
                    for (name, window) in handle.webview_windows() {
                        if name.starts_with(OUTSIDE) {
                            let _ = window.destroy();
                        }
                    }
                }
            });
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("PistonPad could not start");
}
