// The Windows application: the same pages as on the site, in a window of their own.
// It only adds what a page cannot do: open a circuit with a double click, and open links in the browser.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::{fs, path::Path, sync::Mutex};

use tauri::{
    webview::{NewWindowResponse, WebviewWindowBuilder},
    Emitter, Manager, State, WebviewUrl,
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

/// The first .pstn file among the arguments, `args[0]` is the program itself
fn file_in(args: &[String], folder: &Path) -> Option<Opened> {
    let path = args
        .iter()
        .skip(1)
        .map(|a| folder.join(a))
        .find(|p| p.extension().is_some_and(|e| e.eq_ignore_ascii_case("pstn")))?;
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
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![waiting_file])
        .setup(|app| {
            let args: Vec<String> = std::env::args().collect();
            let folder = std::env::current_dir().unwrap_or_default();
            app.manage(Waiting(Mutex::new(file_in(&args, &folder))));

            let handle = app.handle().clone();
            WebviewWindowBuilder::new(app, "main", WebviewUrl::default())
                .title("PistonPad")
                .inner_size(1440.0, 900.0)
                .min_inner_size(400.0, 500.0)
                .maximized(true)
                .on_new_window(move |url, _| {
                    // the sheet, the program and the diagram on a second monitor are empty windows the page fills
                    if url.scheme() == "about" {
                        return NewWindowResponse::Allow;
                    }
                    if matches!(url.scheme(), "https" | "mailto") {
                        let _ = handle.opener().open_url(url.as_str(), None::<&str>);
                    }
                    NewWindowResponse::Deny
                })
                .build()?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("PistonPad could not start");
}
