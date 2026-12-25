//! The icon next to the clock, for when the window is closed and the backups go on.

use tauri::App;
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};

use crate::menu;
use crate::window::show;

pub fn add(app: &App) -> tauri::Result<()> {
    let mut tray = TrayIconBuilder::with_id("main").tooltip("Stowbay").menu(&menu::of_the_icon(app.handle())?);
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
        .build(app)?;
    Ok(())
}
