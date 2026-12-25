import { invoke } from '@tauri-apps/api/core';
import type { ApiError } from './errors';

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

export const trash = {
    list: (id: number) => invoke<Trash>('list_trash', { id }),
    /** Returns the names they have in the trash. */
    move: (id: number, folder: string, names: string[]) => invoke<Moved>('trash', { id, folder, names }),
    /** Returns the paths where they are now. */
    restore: (id: number, names: string[]) => invoke<Moved>('restore', { id, names }),
    /** Without going through the trash, or from it. */
    deleteForever: (id: number, folder: string, names: string[]) =>
        invoke<void>('delete_forever', { id, folder, names }),
};
