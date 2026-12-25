import { getVersion } from '@tauri-apps/api/app';
import { Channel, invoke } from '@tauri-apps/api/core';

export interface NewVersion {
    version: string;
    /** As they are in `apps/desktop/releases`. */
    notes: string;
}

export const updates = {
    /** The one that is running. */
    version: getVersion,
    /** It is the first time that this version opens, and there was another one before. */
    justUpdated: () => invoke<boolean>('just_updated'),
    /** Null if there is nothing newer. */
    look: () => invoke<NewVersion | null>('look_for_update'),
    /** Brings what `look` found. `onProgress` receives how much has arrived, out of 100. */
    download: (onProgress: (percent: number) => void) =>
        invoke<void>('download_update', { progress: new Channel<number>(onProgress) }),
    /** Closes Stowbay, puts the new version in its place and opens it. */
    install: () => invoke<void>('install_update'),
};
