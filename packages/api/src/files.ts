import { invoke } from '@tauri-apps/api/core';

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

/** What to do with an upload whose name is taken on the server. */
export type Existing = 'replace' | 'keepBoth' | 'skip';

export const files = {
    list: (id: number, path: string) => invoke<Folder>('list_folder', { id, path }),
    /** If some names are taken and `existing` does not say what to do, returns them and does nothing. */
    upload: (id: number, folder: string, paths: string[], existing?: Existing) =>
        invoke<string[]>('upload', { id, folder, paths, existing }),
    download: (id: number, folder: string, chosen: Pick<Entry, 'name' | 'folder' | 'size'>[], to: string) =>
        invoke<void>('download', { id, folder, chosen, to }),
    rename: (id: number, folder: string, from: string, to: string) => invoke<void>('rename', { id, folder, from, to }),
    makeFolder: (id: number, folder: string, name: string) => invoke<void>('make_folder', { id, folder, name }),
    /** An empty one. */
    makeFile: (id: number, folder: string, name: string) => invoke<void>('make_file', { id, folder, name }),
};
