// The only place that talks to Tauri: the interface never imports `@tauri-apps` on its own.
import { getCurrentWindow } from '@tauri-apps/api/window';

export const isMac = navigator.userAgent.includes('Mac');

export const api = {
    window: getCurrentWindow,
};
