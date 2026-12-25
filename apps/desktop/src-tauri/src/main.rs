// Prevents an extra console window on Windows in release. DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod commands;
mod editor;
mod error;
mod files;
mod passwords;
mod sites;
mod transfers;

use std::sync::Arc;

use stowbay_history::History;
use stowbay_queue::Queue;
use tauri::webview::PageLoadEvent;
use tauri::{Emitter, Manager};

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
                move |site| asking.state::<commands::App>().server(site).map_err(|e| e.problem()),
                move |report| {
                    let _ = telling.emit("queue", report);
                },
            )?;
            app.manage(commands::App::new(sites::Sites::open(&folder.join("stowbay.db"))?, queue, history));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::list_sites,
            commands::save_site,
            commands::delete_site,
            commands::connect,
            commands::list_folder,
            files::upload,
            files::download,
            files::trash,
            files::list_trash,
            files::restore,
            files::delete_forever,
            files::rename,
            files::make_folder,
            files::reveal,
            editor::open_file,
            editor::check_file,
            editor::save_file,
            editor::make_file,
            editor::list_versions,
            editor::read_version,
            editor::restore_version,
            transfers::list_transfers,
            transfers::pause_transfers,
            transfers::resume_transfers,
            transfers::retry_transfer,
            transfers::remove_transfers,
            transfers::list_failures,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Stowbay");
}
