// What the system does for the app: its window, its dialogs, its notices, and what is dragged from other programs.
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWebview } from '@tauri-apps/api/webview';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { open } from '@tauri-apps/plugin-dialog';

export const isMac = navigator.userAgent.includes('Mac');

export type FileDrop = { type: 'over'; x: number; y: number } | { type: 'drop'; x: number; y: number; paths: string[] };

/** Where a notice takes when the person clicks on it. */
export interface Place {
    section: string;
    site: number;
}

export const system = {
    window: getCurrentWindow,
    /** The person has it in front. One that opened hidden says that it has the focus, and so does its page. */
    async isInFront() {
        const appWindow = getCurrentWindow();
        return (await appWindow.isVisible()) && (await appWindow.isFocused());
    },
    /** `stay` says whether something is pending and the window must not close yet. */
    onClose: (stay: () => boolean) =>
        getCurrentWindow().onCloseRequested((event) => {
            if (stay()) event.preventDefault();
        }),
    /** The person chose to leave, in the icon next to the clock. */
    onQuit: (listener: () => void) => listen('quit', listener),
    notify: (title: string, text: string, place?: Place) => invoke<void>('notify', { title, text, place }),
    /** The person clicked on a notice. The window is already on screen. */
    onOpen: (listener: (place: Place) => void) => listen<Place>('open', ({ payload }) => listener(payload)),
    /** In the browser of the person. Only `https`. */
    openLink: (url: string) => invoke<void>('open_link', { url }),
    /** Null if the person changes their mind. */
    pickFiles: (title: string) => open({ title, multiple: true }),
    pickFolder: (title: string, defaultPath?: string) => open({ title, directory: true, defaultPath }),
    /** Files dragged from other programs. Null when they leave. The position is in CSS pixels. */
    onFileDrop: (listener: (drop: FileDrop | null) => void) =>
        getCurrentWebview().onDragDropEvent(({ payload }) => {
            if (payload.type === 'leave') return listener(null);
            const { x, y } = payload.position.toLogical(window.devicePixelRatio);
            if (payload.type === 'drop') listener({ type: 'drop', x, y, paths: payload.paths });
            else listener({ type: 'over', x, y });
        }),
};
