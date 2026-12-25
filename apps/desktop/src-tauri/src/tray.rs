//! The icon next to the clock, for when the window is closed and the backups go on.

use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{App, Emitter};

use crate::window::show;

pub fn add(app: &App) -> tauri::Result<()> {
    let open = MenuItem::with_id(app, "open", "Abrir Stowbay", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Salir", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&open, &PredefinedMenuItem::separator(app)?, &quit])?;
    let mut tray = TrayIconBuilder::with_id("main").tooltip("Stowbay").menu(&menu);
    if let Some(icon) = app.default_window_icon() {
        tray = tray.icon(icon.clone());
    }
    // On macOS, a click opens the menu of whatever is up there.
    tray.show_menu_on_left_click(cfg!(target_os = "macos"))
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = event
                && !cfg!(target_os = "macos")
            {
                show(tray.app_handle());
            }
        })
        .on_menu_event(|app, event| match event.id.as_ref() {
            "open" => show(app),
            // The interface knows whether something would be lost, and asks.
            "quit" => {
                let _ = app.emit("quit", ());
            }
            _ => {}
        })
        .build(app)?;
    Ok(())
}
