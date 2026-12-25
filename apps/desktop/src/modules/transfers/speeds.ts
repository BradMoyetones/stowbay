import type { Transfer } from '@stowbay/api';

/** Bytes per second, by transfer. */
export type Speeds = Record<number, number>;

/** Seconds that weigh in the speed: without this, it would jump with each file. */
const SMOOTH = 3;

let last = { at: 0, bytes: new Map<number, number>() };
/** Transfers that already moved something since they started or continued. */
const moving = new Set<number>();

/** How fast each one goes, from what had arrived the last time that this was asked. */
export function measure(transfers: Transfer[], before: Speeds) {
    const now = performance.now();
    const seconds = (now - last.at) / 1000;
    const bytes = new Map(transfers.map((transfer) => [transfer.id, transfer.bytes_done]));
    const speeds: Speeds = {};
    for (const { id, active } of transfers) {
        const known = last.bytes.get(id);
        // After a rest there is nothing to compare with.
        if (!active.length || known === undefined || seconds > 1) {
            moving.delete(id);
            continue;
        }
        const current = Math.max(0, bytes.get(id)! - known) / seconds;
        // The first step also counts what was already there from before.
        if (current && !moving.has(id)) {
            moving.add(id);
            continue;
        }
        const weight = before[id] === undefined ? 1 : 1 - Math.exp(-seconds / SMOOTH);
        speeds[id] = (before[id] ?? 0) * (1 - weight) + current * weight;
    }
    last = { at: now, bytes };
    return speeds;
}
