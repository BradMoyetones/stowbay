import { invoke } from '@tauri-apps/api/core';

export interface Settings {
    /** Closing the window leaves the app next to the clock. */
    background: boolean;
    /** It opens, hidden, when the person starts their session. */
    autostart: boolean;
    /** Notices of the system: a copy ended, something needs attention, the transfers ended. */
    notify_backups: boolean;
    notify_problems: boolean;
    notify_transfers: boolean;
}

export const settings = {
    get: () => invoke<Settings>('get_settings'),
    save: (settings: Settings) => invoke<void>('save_settings', { settings }),
};
