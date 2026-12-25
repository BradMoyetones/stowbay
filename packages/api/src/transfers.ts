import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import type { ApiError } from './errors';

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

export const transfers = {
    list: () => invoke<Transfer[]>('list_transfers'),
    /** Without an id, all of them. */
    pause: (transfer?: number) => invoke<void>('pause_transfers', { transfer }),
    /** Without an id, all of them. */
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
};
