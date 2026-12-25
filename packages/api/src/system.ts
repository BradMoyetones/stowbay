// What the system does for the app: its window, its dialogs, and what is dragged from other programs.
import { getCurrentWebview } from '@tauri-apps/api/webview';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { open } from '@tauri-apps/plugin-dialog';

export const isMac = navigator.userAgent.includes('Mac');

export type FileDrop = { type: 'over'; x: number; y: number } | { type: 'drop'; x: number; y: number; paths: string[] };

export const system = {
    window: getCurrentWindow,
    /** `stay` says whether something is pending and the window must not close yet. */
    onClose: (stay: () => boolean) =>
        getCurrentWindow().onCloseRequested((event) => {
            if (stay()) event.preventDefault();
        }),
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
