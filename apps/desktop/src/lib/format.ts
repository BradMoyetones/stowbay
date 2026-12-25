import type { Entry } from '@stowbay/api';

const UNITS = ['B', 'KB', 'MB', 'GB', 'TB'];

export function formatSize(bytes: number): string {
    const unit = Math.min(Math.floor(Math.log(Math.max(bytes, 1)) / Math.log(1024)), UNITS.length - 1);
    const value = bytes / 1024 ** unit;
    return `${value.toLocaleString('es', { maximumFractionDigits: value < 10 ? 1 : 0 })} ${UNITS[unit]}`;
}

/** `194 de 312 KB`: both in the unit of the total. */
export function formatProgress(done: number, total: number): string {
    const [value, unit] = formatSize(total).split(' ');
    const digits = value.includes(',') ? 1 : 0;
    const part = Math.min(done, total) / 1024 ** UNITS.indexOf(unit);
    return `${part.toLocaleString('es', { maximumFractionDigits: digits })} de ${value} ${unit}`;
}

export function formatTime(seconds: number): string {
    if (seconds < 60) return count(Math.max(1, Math.round(seconds)), 'segundo', 'segundos');
    if (seconds < 3600) return count(Math.round(seconds / 60), 'minuto', 'minutos');
    return count(Math.round(seconds / 3600), 'hora', 'horas');
}

export const count = (n: number, one: string, many: string) => `${n.toLocaleString('es')} ${n === 1 ? one : many}`;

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

const shortDay = new Intl.DateTimeFormat('es', { day: 'numeric', month: 'short' });

/** `Hoy, 10:38` or `22 dic, 10:38`: always with the hour. */
export function formatMoment(seconds: number): string {
    const date = new Date(seconds * 1000);
    const text = formatDate(seconds);
    return text.includes(':')
        ? text[0].toUpperCase() + text.slice(1)
        : `${shortDay.format(date)}, ${hour.format(date)}`;
}

/** `a las 10:38` or `el 22 dic a las 10:38` */
export function formatTimeOfDay(seconds: number): string {
    const date = new Date(seconds * 1000);
    const today = date.toDateString() === new Date().toDateString();
    const time = hour.format(date);
    return `${today ? '' : `el ${shortDay.format(date)} `}${time.startsWith('1:') ? 'a la' : 'a las'} ${time}`;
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
