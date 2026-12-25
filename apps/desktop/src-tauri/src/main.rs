// Prevents an extra console window on Windows in release. DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod commands;
mod error;
mod passwords;
mod sites;

use tauri::Manager;
use tauri::webview::PageLoadEvent;

fn main() {
    tauri::Builder::default()
        // Two copies would fight over the same database: opening it again shows the one already open.
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.show();
                let _ = window.set_focus();
            }
        }))
        // The window starts hidden: it is shown once the page has its theme, so it does not flash white.
        .on_page_load(|webview, payload| {
            if payload.event() == PageLoadEvent::Finished {
                let _ = webview.window().show();
            }
        })
        .setup(|app| {
            let folder = app.path().app_data_dir()?;
            std::fs::create_dir_all(&folder)?;
            app.manage(commands::App::new(sites::Sites::open(&folder.join("stowbay.db"))?));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::list_sites,
            commands::save_site,
            commands::delete_site,
            commands::connect,
            commands::list_folder,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Stowbay");
}
