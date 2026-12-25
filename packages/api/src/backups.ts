import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import type { ApiError } from './errors';

/** When a copy starts on its own. */
export interface Schedule {
    every: 'day' | 'week' | 'never';
    /** From 1, Monday, to 7. Only for the ones of each week. */
    weekday: number;
    /** Of the day. */
    minute: number;
}

/** What is copied of a site, and where. */
export interface Plan extends Schedule {
    site: number;
    /** The folder of the server. */
    remote: string;
    /** The one of this computer. */
    folder: string;
}

/** One copy. */
export interface Run {
    id: number;
    /** `incomplete`: it ended, but something is missing. `stopped`: halfway, and the next one goes on from there. */
    state: 'running' | 'done' | 'incomplete' | 'stopped';
    /** Seconds since 1970. */
    started: number;
    finished: number | null;
    /** Files on the server. */
    checked: number;
    /** Downloaded. */
    bytes: number;
    added: number;
    changed: number;
    removed: number;
    /** So many files are not on the server any more that nothing was taken out of the copy. */
    missing: number;
    /** Files that could not be copied, and what is left out on purpose. */
    failed: number;
    skipped: number;
    /** Why it stopped. */
    problem: ApiError | null;
}

export interface BackupProgress {
    /** Null until it is known. */
    run: number | null;
    /** Files seen on the server. */
    checked: number;
    /** The ones that have to be downloaded. Null while it is still looking. */
    files: number | null;
    files_done: number;
    bytes: number;
    bytes_done: number;
    /** One that is arriving. */
    path: string | null;
    /** Why nothing moves forward. */
    problem: ApiError | null;
}

export interface BackupOverview {
    plan: Plan | null;
    /** The last one first. */
    runs: Run[];
    progress: BackupProgress | null;
    /** When the next one starts on its own, in seconds since 1970. */
    next: number | null;
    /** Bytes of all that is kept. */
    size: number;
    /** The folder is there: its disk may not be plugged in. */
    available: boolean;
    /** The last database that some other tool left on the server: its path and date. */
    dump: [string, number] | null;
}

export interface BackupReport {
    site: number;
    /** Null if nothing is being copied. */
    progress: BackupProgress | null;
    /** The copy that just ended. */
    ended: Run | null;
}

/** What a copy found different from the one before. */
export interface Change {
    what: 'added' | 'changed' | 'removed';
    /** What there is to bring back: what there was before if it changed or was deleted, and otherwise the file itself. */
    version: number;
    path: string;
    size: number;
}

export interface LeftOut {
    path: string;
    problem: ApiError;
    /** On purpose. Otherwise, it could not be copied. */
    chosen: boolean;
}

/** Something that a copy had. */
export interface BackupFile {
    /** Its version. */
    id: number;
    path: string;
    kind: 'file' | 'folder' | 'link';
    size: number;
    /** Seconds since 1970. */
    modified: number;
}

/** What to bring back: a file as it was, or a folder with everything that a copy had inside. */
export type Chosen = { kind: 'file'; version: number } | { kind: 'folder'; run: number; path: string };

/** What restoring would do. All of them are numbers of files. */
export interface RestorePreview {
    id: number;
    /** Not on the server now. */
    added: number;
    /** There is another content on the server. */
    replaced: number;
    /** The same on both sides. */
    same: number;
    /** Files of the server that the copy did not have. They stay. */
    others: number;
    /** What there is on the server is too big to keep it before replacing it. */
    unkept: number;
    /** They are not on this computer as they were downloaded. */
    lost: number;
    /** FTP cannot make them. */
    links: number;
    bytes: number;
    /** Some of the ones that change. */
    paths: string[];
}

export const backups = {
    overview: (site: number) => invoke<BackupOverview>('backup_overview', { site }),
    /** Prepares them in a new folder inside `parent`, and starts the first one. The site has to be connected. */
    create: (site: number, remote: string, parent: string, schedule: Schedule) =>
        invoke<void>('create_backup', { site, remote, parent, ...schedule }),
    reschedule: (site: number, schedule: Schedule) => invoke<void>('reschedule_backup', { site, ...schedule }),
    /** The site has another address, but it is the same server. */
    follow: (site: number) => invoke<void>('follow_backup', { site }),
    /** Where the folder of the copies is now. */
    relocate: (site: number, folder: string) => invoke<void>('relocate_backup', { site, folder }),
    /** There will not be more. The files that were copied stay. */
    forget: (site: number) => invoke<void>('forget_backup', { site }),
    /** `accept`, if the person knows that many files were deleted from the server. */
    start: (site: number, accept = false) => invoke<void>('start_backup', { site, accept }),
    stop: (site: number) => invoke<void>('stop_backup', { site }),
    changes: (run: number) => invoke<Change[]>('list_changes', { run }),
    leftOut: (run: number) => invoke<LeftOut[]>('list_left_out', { run }),
    /** What a copy had in a folder. */
    folder: (run: number, path: string) => invoke<BackupFile[]>('list_backup_folder', { run, path }),
    /** What would change on the server. Nothing does until it is accepted. */
    prepare: (site: number, chosen: Chosen) => invoke<RestorePreview>('prepare_restore', { site, chosen }),
    /** Uploads what was shown, as any other transfer. */
    accept: (site: number, preview: number) => invoke<void>('accept_restore', { site, preview }),
    /** Opens the folder in the file manager of the system. */
    reveal: (site: number) => invoke<void>('reveal_backup', { site }),
    onReport: (listener: (report: BackupReport) => void) =>
        listen<BackupReport>('backups', ({ payload }) => listener(payload)),
};
