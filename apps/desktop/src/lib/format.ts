import type { Entry } from '@stowbay/api';

const UNITS = ['B', 'KB', 'MB', 'GB', 'TB'];

export function formatSize(bytes: number): string {
    const unit = Math.min(Math.floor(Math.log(Math.max(bytes, 1)) / Math.log(1024)), UNITS.length - 1);
    const value = bytes / 1024 ** unit;
    return `${value.toLocaleString('es', { maximumFractionDigits: value < 10 ? 1 : 0 })} ${UNITS[unit]}`;
}

const hour = new Intl.DateTimeFormat('es', { hour: 'numeric', minute: '2-digit' });
const day = new Intl.DateTimeFormat('es', { day: 'numeric', month: 'short', year: 'numeric' });

export function formatDate(seconds: number): string {
    const date = new Date(seconds * 1000);
    const today = new Date();
    const yesterday = new Date();
    yesterday.setDate(today.getDate() - 1);
    if (date.toDateString() === today.toDateString()) return `hoy, ${hour.format(date)}`;
    if (date.toDateString() === yesterday.toDateString()) return `ayer, ${hour.format(date)}`;
    return day.format(date);
}

export const formatPermissions = (mode: number) => mode.toString(8).padStart(3, '0');

export function explainPermissions(mode: number): string {
    if (mode & 0o002) return 'cualquiera puede modificarlo';
    if (mode & 0o004) return 'todos pueden leerlo';
    if (mode & 0o070) return 'tu cuenta y su grupo';
    return 'solo tu cuenta';
}

/** The engine keeps the bytes that are not UTF-8 as private characters. They almost always are Latin-1. */
export const displayName = (name: string) =>
    name.replace(/[\uF780-\uF7FF]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xf700));

const collator = new Intl.Collator('es', { numeric: true, sensitivity: 'base' });

export type SortKey = 'name' | 'size' | 'modified' | 'permissions';
export interface Sort {
    key: SortKey;
    descending: boolean;
}

/** Folders always go first. */
export function sortEntries(entries: Entry[], { key, descending }: Sort): Entry[] {
    const direction = descending ? -1 : 1;
    return [...entries].sort(
        (a, b) =>
            Number(b.folder) - Number(a.folder) ||
            (key === 'name' ? 0 : direction * ((a[key] ?? -1) - (b[key] ?? -1))) ||
            (key === 'name' ? direction : 1) * collator.compare(a.name, b.name)
    );
}
