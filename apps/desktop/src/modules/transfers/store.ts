// What the queue is doing. The work is in Rust: here it is only followed.
import { api, type QueueReport, type Transfer } from '@stowbay/api';
import { toast } from 'sonner';
import { create } from 'zustand';
import { checkFolders } from '@/modules/editor/sync';
import { reload, showArriving } from '@/modules/files/store';
import { isOpen } from '@/modules/sites/store';
import { reloadTrash } from '@/modules/trash/store';
import { count } from '@/shared/format';
import { goTo } from '@/shared/navigation';
import { tell } from '@/shared/notify';
import { reveal } from './actions';
import { measure, type Speeds } from './speeds';
import { label } from './texts';

interface State {
    transfers: Transfer[];
    speeds: Speeds;
}

export const useTransfers = create<State>(() => ({ transfers: [], speeds: {} }));

const { getState: get, setState: set } = useTransfers;

export const isPending = (transfer: Transfer) => transfer.state !== 'done';
export const isRunning = (transfer: Transfer) => transfer.state === 'queued';

export async function watchTransfers() {
    try {
        set({ transfers: await api.transfers.list() });
        await api.transfers.onReport(onReport);
    } catch (error) {
        tell('No se pudieron leer las transferencias', error);
    }
}

function onReport({ transfers, touched }: QueueReport) {
    const { transfers: before, speeds } = get();
    set({ transfers, speeds: measure(transfers, speeds) });
    for (const transfer of transfers) {
        if (!isPending(transfer)) {
            if (before.find(({ id }) => id === transfer.id)?.state !== 'done') announce(transfer);
        } else if (transfer.kind === 'upload' && isOpen(transfer.site)) {
            for (const { target, size } of transfer.active) showArriving(target, size);
        }
    }
    for (const [site, folder] of touched) if (isOpen(site)) refreshSoon(site, folder);
    if (touched.length) checkFolders(touched);
}

/** Between two refreshes of the same folder. */
const REFRESH = 700;
const waiting = new Set<string>();

function refreshSoon(site: number, folder: string) {
    const place = `${site}${folder}`;
    if (waiting.has(place)) return;
    waiting.add(place);
    setTimeout(() => {
        waiting.delete(place);
        reload(site, folder);
        reloadTrash(site, folder);
    }, REFRESH);
}

const VERBS = { upload: 'subir', download: 'bajar', delete: 'borrar' };

function announce(transfer: Transfer) {
    const { id, kind, files_done, files_skipped, failed } = transfer;
    if (failed) {
        toast.error(
            `No se ${failed === 1 ? 'pudo' : 'pudieron'} ${VERBS[kind]} ${count(failed, 'archivo', 'archivos')}`,
            {
                description: label(transfer),
                action: { label: 'Ver', onClick: () => goTo('transfers') },
            }
        );
    } else if (kind === 'download') {
        toast.success(`${label(transfer)} ya está en tu equipo`, {
            action: { label: 'Mostrar', onClick: () => reveal(id) },
        });
    } else if (kind === 'upload') {
        const skipped = files_skipped ? `, ${count(files_skipped, 'omitido', 'omitidos')}` : '';
        toast.success(`${label(transfer)} ya está en el servidor${skipped}`);
    } else toast.success(`${count(files_done, 'elemento borrado', 'elementos borrados')} para siempre`);
}
