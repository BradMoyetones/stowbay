//! The files that come from other programs. Windows gives them to the window under the cursor, and here that one is
//! inside of the webview and belongs to its process. wry prepares those windows when it makes the webview, but some
//! arrive later, and they refuse the files: https://github.com/tauri-apps/wry/issues/1639

use tauri::Window;

/// Has to be called when the windows of the webview can have changed.
#[cfg(not(windows))]
pub fn prepare(_: &Window) {}

/// Has to be called when the windows of the webview can have changed. The target is the one that wry made, so the page
/// hears of the files as always.
// shortcut: Windows does not document the property where it keeps the target. Take this away when wry does it.
#[cfg(windows)]
pub fn prepare(window: &Window) {
    use std::cell::Cell;

    use windows::Win32::System::Ole::{IDropTarget, RegisterDragDrop, RevokeDragDrop};
    use windows::core::Interface;

    thread_local!(static BUSY: Cell<bool> = const { Cell::new(false) });

    let Ok(window) = window.hwnd() else { return };
    // Registering attends to other messages meanwhile, and one of them can bring here again.
    if BUSY.replace(true) {
        return;
    }
    let (ours, theirs): (Vec<_>, Vec<_>) =
        native::inside(window).into_iter().partition(|&window| native::process_of(window) == std::process::id());
    if let Some(raw) = ours.into_iter().map(native::target_of).find(|target| !target.is_null()) {
        // SAFETY: it is of a window of this process, that keeps it alive, and nothing else runs in this thread.
        let target = unsafe { IDropTarget::from_raw_borrowed(&raw) };
        for window in theirs.into_iter().filter(|&window| native::target_of(window) != raw) {
            // SAFETY: at worst the window is already gone, and then both say so.
            unsafe {
                let _ = RevokeDragDrop(window);
                let _ = RegisterDragDrop(window, target);
            }
        }
    }
    BUSY.set(false);
}

#[cfg(windows)]
mod native {
    use std::ffi::c_void;

    use windows::Win32::Foundation::{HWND, LPARAM};
    use windows::Win32::UI::WindowsAndMessaging::{EnumChildWindows, GetPropW, GetWindowThreadProcessId};
    use windows::core::{BOOL, w};

    pub fn inside(window: HWND) -> Vec<HWND> {
        unsafe extern "system" fn add(window: HWND, found: LPARAM) -> BOOL {
            // SAFETY: it is the list of below, that outlives the call.
            unsafe { (*(found.0 as *mut Vec<HWND>)).push(window) };
            true.into()
        }
        let mut found = Vec::new();
        // SAFETY: it only calls `add`, before returning.
        let _ = unsafe { EnumChildWindows(Some(window), Some(add), LPARAM(&raw mut found as isize)) };
        found
    }

    pub fn process_of(window: HWND) -> u32 {
        let mut process = 0;
        // SAFETY: it only writes the number.
        unsafe { GetWindowThreadProcessId(window, Some(&mut process)) };
        process
    }

    /// Null if it takes no files. It is only good in the process that registered it.
    pub fn target_of(window: HWND) -> *mut c_void {
        // SAFETY: it only reads.
        unsafe { GetPropW(window, w!("OleDropTargetInterface")).0 }
    }
}
