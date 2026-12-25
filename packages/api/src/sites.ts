import { invoke } from '@tauri-apps/api/core';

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

export const sites = {
    list: () => invoke<Site[]>('list_sites'),
    /** Connects, and only if that works saves the site. Without a password, uses the one it had for that same server. */
    save: (site: Site, password?: string) => invoke<Connected>('save_site', { site, password }),
    remove: (id: number) => invoke<void>('delete_site', { id }),
    connect: (id: number, answer: { password?: string; certificate?: string } = {}) =>
        invoke<Connected>('connect', { id, ...answer }),
};
