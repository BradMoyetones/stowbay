//! The menus of the system: that of the icon next to the clock and, on macOS, the one at the top of the screen.

use tauri::menu::{Menu, MenuEvent, MenuItem, PredefinedMenuItem as Item, Submenu};
use tauri::{AppHandle, Emitter, Wry};

use crate::window::show;

const OPEN: &str = "open";
const QUIT: &str = "quit";

pub fn on_event(app: &AppHandle, event: MenuEvent) {
    match event.id.as_ref() {
        OPEN => show(app),
        // The interface knows whether something would be lost, and asks.
        QUIT => {
            let _ = app.emit("quit", ());
        }
        _ => {}
    }
}

pub fn of_the_icon(app: &AppHandle) -> tauri::Result<Menu<Wry>> {
    let open = MenuItem::with_id(app, OPEN, "Abrir Stowbay", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, QUIT, "Salir", true, None::<&str>)?;
    Menu::with_items(app, &[&open, &Item::separator(app)?, &quit])
}

/// Without it, macOS shows one in English where ⌘Q leaves without asking and ⌘W, that is for the tabs, closes the window.
pub fn of_the_screen(app: &AppHandle) -> tauri::Result<Menu<Wry>> {
    let line = || Item::separator(app);
    Menu::with_items(
        app,
        &[
            &Submenu::with_items(
                app,
                "Stowbay",
                true,
                &[
                    &Item::about(app, Some("Acerca de Stowbay"), None)?,
                    &line()?,
                    &Item::services(app, Some("Servicios"))?,
                    &line()?,
                    &Item::hide(app, Some("Ocultar Stowbay"))?,
                    &Item::hide_others(app, Some("Ocultar otros"))?,
                    &line()?,
                    &MenuItem::with_id(app, QUIT, "Salir de Stowbay", true, Some("Cmd+Q"))?,
                ],
            )?,
            // Without these, their keys do nothing in any field.
            &Submenu::with_items(
                app,
                "Edición",
                true,
                &[
                    &Item::undo(app, Some("Deshacer"))?,
                    &Item::redo(app, Some("Rehacer"))?,
                    &line()?,
                    &Item::cut(app, Some("Cortar"))?,
                    &Item::copy(app, Some("Copiar"))?,
                    &Item::paste(app, Some("Pegar"))?,
                    &Item::select_all(app, Some("Seleccionar todo"))?,
                ],
            )?,
            &Submenu::with_items(
                app,
                "Ventana",
                true,
                &[
                    &Item::minimize(app, Some("Minimizar"))?,
                    &Item::maximize(app, Some("Ampliar"))?,
                    &Item::fullscreen(app, Some("Pantalla completa"))?,
                ],
            )?,
        ],
    )
}
