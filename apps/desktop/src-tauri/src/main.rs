// Prevents an extra console window on Windows in release. DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod app;
mod commands;
mod error;
mod file_drop;
mod menu;
mod passwords;
mod settings;
mod sites;
mod tray;
mod updates;
mod window;

use std::sync::Arc;

use stowbay_backup::Backups;
use stowbay_history::History;
use stowbay_queue::Queue;
use tauri::webview::PageLoadEvent;
use tauri::{Emitter, Manager, WindowEvent};
use tauri_plugin_autostart::MacosLauncher;

use app::App;
use settings::Settings;
use sites::Sites;
use updates::Updates;

fn main() {
    tauri::Builder::default()
        // Two copies would fight over the same database: opening it again shows the one already open.
        .plugin(tauri_plugin_single_instance::init(|app, _, _| window::show(app)))
        .plugin(tauri_plugin_autostart::init(MacosLauncher::LaunchAgent, Some(vec![window::HIDDEN])))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .on_menu_event(menu::on_event)
        // The window starts hidden: it is shown once the page has its theme, so it does not flash white.
        .on_page_load(|webview, payload| {
            if payload.event() != PageLoadEvent::Finished {
                return;
            }
            file_drop::prepare(&webview.window());
            // The updater opens the app as it was opened before, hidden if it was with the session. And whoever has
            // just updated is waiting for it.
            if webview.state::<Updates>().just_updated() || !window::starts_hidden() {
                window::show(webview.app_handle());
            }
        })
        // Whoever goes to another program for the files takes the focus away from here.
        .on_window_event(|window, event| {
            if let WindowEvent::Focused(_) = event {
                file_drop::prepare(window);
            }
        })
        .setup(|app| {
            let folder = app.path().app_data_dir()?;
            std::fs::create_dir_all(&folder)?;
            let database = folder.join("stowbay.db");
            let version = app.package_info().version.to_string();
            app.manage(Updates::open(&folder.join("version"), &version, database.exists()));
            let (asking, telling) = (app.handle().clone(), app.handle().clone());
            let (asking_backups, telling_backups) = (app.handle().clone(), app.handle().clone());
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
            let backups = Backups::open(
                &folder.join("backups.db"),
                tauri::async_runtime::handle().inner().clone(),
                move |site| asking_backups.state::<App>().server(site).map_err(|e| e.problem()),
                move |report| {
                    let _ = telling_backups.emit("backups", report);
                },
            )?;
            let sites = Sites::open(&database)?;
            let settings = Settings::open(folder.join("settings.json"));
            app.manage(App::new(sites, queue, history, backups, settings));
            if cfg!(target_os = "macos") {
                app.set_menu(menu::of_the_screen(app.handle())?)?;
            }
            window::open_from_notices(app.handle())?;
            // Without it, opening the app again brings its window back.
            if let Err(e) = tray::add(app) {
                eprintln!("there is no tray: {e}");
            }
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
            commands::backups::backup_overview,
            commands::backups::create_backup,
            commands::backups::reschedule_backup,
            commands::backups::follow_backup,
            commands::backups::relocate_backup,
            commands::backups::forget_backup,
            commands::backups::start_backup,
            commands::backups::stop_backup,
            commands::backups::list_changes,
            commands::backups::list_left_out,
            commands::backups::list_backup_folder,
            commands::backups::prepare_restore,
            commands::backups::accept_restore,
            commands::backups::reveal_backup,
            commands::system::get_settings,
            commands::system::save_settings,
            commands::system::notify,
            commands::system::open_link,
            commands::updates::just_updated,
            commands::updates::look_for_update,
            commands::updates::download_update,
            commands::updates::install_update,
        ])
        .build(tauri::generate_context!())
        .expect("error while building Stowbay")
        .run(|app, event| match event {
            tauri::RunEvent::Exit => app.state::<App>().close(),
            // The icon of the Dock, with the window hidden.
            #[cfg(target_os = "macos")]
            tauri::RunEvent::Reopen { .. } => window::show(app),
            _ => {}
        });
}
