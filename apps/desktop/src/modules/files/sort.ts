import type { Entry } from '@stowbay/api';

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
