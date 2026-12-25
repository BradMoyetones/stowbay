// Prevents an extra console window on Windows in release. DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod app;
mod commands;
mod error;
mod passwords;
mod sites;

use std::sync::Arc;

use stowbay_history::History;
use stowbay_queue::Queue;
use tauri::webview::PageLoadEvent;
use tauri::{Emitter, Manager};

use app::App;
use sites::Sites;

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
        .plugin(tauri_plugin_dialog::init())
        // The window starts hidden: it is shown once the page has its theme, so it does not flash white.
        .on_page_load(|webview, payload| {
            if payload.event() == PageLoadEvent::Finished {
                let _ = webview.window().show();
            }
        })
        .setup(|app| {
            let folder = app.path().app_data_dir()?;
            std::fs::create_dir_all(&folder)?;
            let (asking, telling) = (app.handle().clone(), app.handle().clone());
            let history = Arc::new(History::open(&folder.join("history.db"))?);
            let queue = Queue::open(
                &folder.join("queue.db"),
                tauri::async_runtime::handle().inner().clone(),
                history.clone(),
                move |site| asking.state::<App>().server(site).map_err(|e| e.problem()),
                move |report| {
                    let _ = telling.emit("queue", report);
                },
            )?;
            app.manage(App::new(Sites::open(&folder.join("stowbay.db"))?, queue, history));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::sites::list_sites,
            commands::sites::save_site,
            commands::sites::delete_site,
            commands::sites::connect,
            commands::files::list_folder,
            commands::files::upload,
            commands::files::download,
            commands::files::rename,
            commands::files::make_folder,
            commands::files::make_file,
            commands::trash::trash,
            commands::trash::list_trash,
            commands::trash::restore,
            commands::trash::delete_forever,
            commands::editor::open_file,
            commands::editor::check_file,
            commands::editor::save_file,
            commands::versions::list_versions,
            commands::versions::read_version,
            commands::versions::restore_version,
            commands::transfers::list_transfers,
            commands::transfers::pause_transfers,
            commands::transfers::resume_transfers,
            commands::transfers::retry_transfer,
            commands::transfers::remove_transfers,
            commands::transfers::list_failures,
            commands::transfers::reveal,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Stowbay");
}
