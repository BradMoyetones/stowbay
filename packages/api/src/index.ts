// The only place that talks to Tauri: the interface never imports `@tauri-apps` on its own.
import { invoke } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';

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
        | 'unexpected';
    detail: string;
}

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
};
