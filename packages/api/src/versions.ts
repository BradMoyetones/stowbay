import { invoke } from '@tauri-apps/api/core';
import type { FileText } from './editor';

/** What a file had until it was replaced. */
export interface Version {
    id: number;
    /** When it was replaced, in seconds since 1970. */
    kept: number;
    size: number;
    /** Lines that changed then. Null if it is not a text. */
    lines: number | null;
}

export const versions = {
    /** The last one first. */
    list: (id: number, path: string) => invoke<Version[]>('list_versions', { id, path }),
    read: (version: number) => invoke<FileText>('read_version', { version }),
    /** What there is now becomes one more version. */
    restore: (id: number, path: string, version: number) => invoke<void>('restore_version', { id, path, version }),
};
