import { useEffect } from 'react';
import { api } from '@stowbay/api';
import { isCovered } from '@/shared/overlay';
import { upload } from './actions';
import { setDropping } from './store';

/** Files dragged from the system go to the folder under the cursor: the element with its path in `data-folder`. */
export function useFileDrop() {
    useEffect(() => {
        const stop = api.system.onFileDrop((event) => {
            // With a question on screen, the files are not in reach.
            if (!event || isCovered()) return setDropping(null);
            const target = document.elementFromPoint(event.x, event.y)?.closest<HTMLElement>('[data-folder]');
            const folder = target?.dataset.folder ?? null;
            if (event.type === 'over') return setDropping(folder);
            setDropping(null);
            if (folder) void upload(event.paths, folder);
        });
        return () => {
            setDropping(null);
            void stop.then((stop) => stop());
        };
    }, []);
}
