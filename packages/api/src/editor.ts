import { invoke } from '@tauri-apps/api/core';

/** How a text is written in its file. */
export interface Format {
    encoding: 'utf8' | 'utf8Bom' | 'utf16Le' | 'utf16Be' | 'windows1252';
    line_break: 'lf' | 'crLf' | 'cr';
}

export interface FileText {
    /** Its lines always end in `\n`. */
    content: string;
    format: Format;
    /** It had more than one kind of line break. It is saved with the most common one. */
    mixed: boolean;
}

/** What is needed to know later whether a file is still as it was seen. */
export interface Seen {
    hash: string;
    size: number;
    /** Seconds since 1970. Null if the server does not say it. */
    modified: number | null;
    permissions: number | null;
}

export interface OpenedFile extends FileText {
    /** Its own, after following links. */
    path: string;
    seen: Seen;
}

/** What there was on the server: what was expected, or something else. When saving, the latter is not touched. */
export type Found = { state: 'same'; seen: Seen } | { state: 'changed'; file: OpenedFile } | { state: 'missing' };

export const editor = {
    /** Null if it is not there. */
    open: (id: number, path: string) => invoke<OpenedFile | null>('open_file', { id, path }),
    /** Whether a file is still as it was seen. */
    check: (id: number, path: string, known: Seen) => invoke<Found>('check_file', { id, path, known }),
    /** Without `known`, the hash of what the person saw, it takes the place of whatever there is. */
    save: (id: number, path: string, content: string, format: Format, known?: string) =>
        invoke<Found>('save_file', { id, path, content, format, known }),
};
