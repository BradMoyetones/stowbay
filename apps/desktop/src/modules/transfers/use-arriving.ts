import { useShallow } from 'zustand/react/shallow';
import { baseName, parent } from '@/shared/path';
import { useTransfers } from './store';

/** How much has arrived of what is being uploaded to a folder, from 0 to 100. By name. */
export const useArriving = (site: number, folder: string): Record<string, number> =>
    useTransfers(
        useShallow(({ transfers }) => {
            const arriving: Record<string, number> = {};
            for (const transfer of transfers) {
                if (transfer.kind !== 'upload' || transfer.site !== site) continue;
                for (const { target, size, done } of transfer.active) {
                    if (parent(target) !== folder) continue;
                    arriving[baseName(target)] = size ? Math.floor((done / size) * 100) : 0;
                }
            }
            return arriving;
        })
    );
