use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_notification::NotificationExt;

/// The system opens the app with this when the person starts their session: it goes straight to the tray.
pub const HIDDEN: &str = "--hidden";
/// Where the place of a notice goes inside it.
const PLACE: &str = "place";

pub fn starts_hidden() -> bool {
    std::env::args().any(|argument| argument == HIDDEN)
}

pub fn show(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}

/// What a notice is about, so that a click on it takes there.
#[derive(Clone, Debug, serde::Deserialize, Serialize)]
pub struct Place {
    section: String,
    site: i64,
}

pub fn notify(app: &AppHandle, title: &str, text: &str, place: Option<Place>) -> tauri_plugin_notification::Result<()> {
    let mut notice = app.notification().builder().title(title).body(text);
    if let Some(place) = place {
        notice = notice.extra(PLACE, place);
    }
    notice.show()
}

/// Has to be called before the first notice.
pub fn open_from_notices(app: &AppHandle) -> tauri_plugin_notification::Result<()> {
    let handle = app.clone();
    app.notification().on_action(move |action| {
        show(&handle);
        if let Some(place) = action.notification().and_then(|notice| notice.extra().get(PLACE)) {
            let _ = handle.emit("open", place);
        }
    })
}
