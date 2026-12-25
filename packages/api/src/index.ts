// The only place that talks to Tauri: the interface never imports `@tauri-apps` on its own.
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWebview } from '@tauri-apps/api/webview';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { open } from '@tauri-apps/plugin-dialog';

export const isMac = navigator.userAgent.includes('Mac');

export interface Site {
    /** Null until it is saved. */
    id: number | null;
    name: string;
    host: string;
    port: number;
    user: string;
    encrypted: boolean;
    /** Fingerprint of the certificate the person accepted, when the system does not trust it. */
    certificate: string | null;
}

export interface Connected {
    site: Site;
    /** The folder the server starts in. */
    home: string;
    /** The keychain did not take the password: it will have to be typed next time. */
    password_lost: boolean;
}

export interface Entry {
    name: string;
    kind: 'file' | 'folder' | 'link';
    /** Where a link leads. */
    target: string | null;
    /** It can be entered: a folder, or a link to one. */
    folder: boolean;
    size: number;
    /** Seconds since 1970. */
    modified: number;
    /** As in `chmod`. Null on servers that do not have them. */
    permissions: number | null;
}

export interface Folder {
    entries: Entry[];
    /** The server cut the list: there are more files. */
    truncated: boolean;
    /** Entries that could not be understood and are not in the list. */
    unreadable: number;
    /** Milliseconds the server takes to answer. */
    latency: number;
}

/** What every command throws. `detail` is what the server or the system said, in its language. */
export interface ApiError {
    code:
        | 'untrustedCertificate'
        | 'timeout'
        | 'login'
        | 'refused'
        | 'tls'
        | 'noEncryption'
        | 'connection'
        | 'io'
        | 'passwordNeeded'
        | 'keychain'
        | 'database'
        | 'noSite'
        | 'tooMany'
        | 'incomplete'
        | 'incompleteList'
        | 'pathTooLong'
        | 'taken'
        | 'badName'
        | 'serverChanged'
        | 'unexpected';
    detail: string;
}

/** What to do with an upload whose name is taken on the server. */
export type Existing = 'replace' | 'keepBoth' | 'skip';

export interface Transfer {
    id: number;
    site: number;
    kind: 'upload' | 'download' | 'delete';
    /** The first of the things chosen, and how many they were. */
    name: string;
    roots: number;
    /** Where it arrives. When deleting, where it is. */
    folder: string;
    state: 'queued' | 'paused' | 'done';
    /** Why it stopped or, if it is still in the queue, why it is waiting. */
    problem: ApiError | null;
    /** Files known so far: folders are opened along the way. */
    files: number;
    files_done: number;
    files_skipped: number;
    failed: number;
    bytes: number;
    bytes_done: number;
    /** Seconds since 1970. */
    finished: number | null;
    /** Files on their way right now. */
    active: { target: string; size: number; done: number }[];
}

export interface QueueReport {
    transfers: Transfer[];
    /** Site and path of the folders whose content changed since the last report. */
    touched: [number, string][];
}

/** If something fails halfway, what was already done is also needed. */
export interface Moved {
    names: string[];
    problem: ApiError | null;
}

export interface Trashed {
    /** The one it has in the trash. */
    name: string;
    /** Where it was. */
    path: string;
    folder: boolean;
    size: number;
    /** Seconds since 1970. */
    deleted: number;
}

export interface Trash {
    /** Where the things in the trash are. */
    folder: string;
    entries: Trashed[];
}

export type FileDrop = { type: 'over'; x: number; y: number } | { type: 'drop'; x: number; y: number; paths: string[] };

/** Tauri rejects with a plain text when the call itself is wrong. */
export function toApiError(error: unknown): ApiError {
    if (typeof error === 'object' && error && 'code' in error) return error as ApiError;
    return { code: 'unexpected', detail: String(error) };
}

export const api = {
    window: getCurrentWindow,
    sites: {
        list: () => invoke<Site[]>('list_sites'),
        /** Connects, and only if that works saves the site. Without a password, uses the one it had for that same server. */
        save: (site: Site, password?: string) => invoke<Connected>('save_site', { site, password }),
        remove: (id: number) => invoke<void>('delete_site', { id }),
        connect: (id: number, answer: { password?: string; certificate?: string } = {}) =>
            invoke<Connected>('connect', { id, ...answer }),
    },
    listFolder: (id: number, path: string) => invoke<Folder>('list_folder', { id, path }),
    files: {
        /** If some names are taken and `existing` does not say what to do, returns them and does nothing. */
        upload: (id: number, folder: string, paths: string[], existing?: Existing) =>
            invoke<string[]>('upload', { id, folder, paths, existing }),
        download: (id: number, folder: string, chosen: Pick<Entry, 'name' | 'folder' | 'size'>[], to: string) =>
            invoke<void>('download', { id, folder, chosen, to }),
        /** Returns the names they have in the trash. */
        trash: (id: number, folder: string, names: string[]) => invoke<Moved>('trash', { id, folder, names }),
        listTrash: (id: number) => invoke<Trash>('list_trash', { id }),
        /** Returns the paths where they are now. */
        restore: (id: number, names: string[]) => invoke<Moved>('restore', { id, names }),
        deleteForever: (id: number, folder: string, names: string[]) =>
            invoke<void>('delete_forever', { id, folder, names }),
        rename: (id: number, folder: string, from: string, to: string) =>
            invoke<void>('rename', { id, folder, from, to }),
        makeFolder: (id: number, folder: string, name: string) => invoke<void>('make_folder', { id, folder, name }),
    },
    /** Without an id, all of them. */
    transfers: {
        list: () => invoke<Transfer[]>('list_transfers'),
        pause: (transfer?: number) => invoke<void>('pause_transfers', { transfer }),
        resume: (transfer?: number) => invoke<void>('resume_transfers', { transfer }),
        retry: (transfer: number) => invoke<void>('retry_transfer', { transfer }),
        /** Finished or not. What was halfway is cleaned. */
        remove: (transfers: number[]) => invoke<void>('remove_transfers', { transfers }),
        /** Path and reason of what failed. */
        failures: (transfer: number) => invoke<[string, ApiError][]>('list_failures', { transfer }),
        /** Shows a download in the file manager of the system. */
        reveal: (transfer: number) => invoke<void>('reveal', { transfer }),
        onReport: (listener: (report: QueueReport) => void) =>
            listen<QueueReport>('queue', ({ payload }) => listener(payload)),
    },
    /** The dialogs of the system. Null if the person changes their mind. */
    pick: {
        files: (title: string) => open({ title, multiple: true }),
        folder: (title: string, defaultPath?: string) => open({ title, directory: true, defaultPath }),
    },
    /** Files dragged from other programs. Null when they leave. The position is in CSS pixels. */
    onFileDrop: (listener: (drop: FileDrop | null) => void) =>
        getCurrentWebview().onDragDropEvent(({ payload }) => {
            if (payload.type === 'leave') return listener(null);
            const { x, y } = payload.position.toLogical(window.devicePixelRatio);
            if (payload.type === 'drop') listener({ type: 'drop', x, y, paths: payload.paths });
            else listener({ type: 'over', x, y });
        }),
    /** `stay` says whether something is pending and the window must not close yet. */
    onClose: (stay: () => boolean) =>
        getCurrentWindow().onCloseRequested((event) => {
            if (stay()) event.preventDefault();
        }),
};
