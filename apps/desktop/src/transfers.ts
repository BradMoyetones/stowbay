// What the queue is doing. The work is in Rust: here it is only followed.
import { api, toApiError, type Entry, type QueueReport, type Transfer } from '@stowbay/api';
import { toast } from 'sonner';
import { create } from 'zustand';
import { checkFolders } from './editor';
import { tell } from './files';
import { count, displayName, formatProgress, formatSize, formatTime } from './lib/format';
import { baseName, parent } from './lib/path';
import { explain } from './lib/problems';
import { loadFolder, loadTrash, useStore } from './store';

interface State {
    transfers: Transfer[];
    /** Bytes per second, by transfer. */
    speeds: Record<number, number>;
}

export const useTransfers = create<State>(() => ({ transfers: [], speeds: {} }));

/** Seconds that weigh in the speed: without this, it would jump with each file. */
const SMOOTH = 3;
/** Between two refreshes of the same folder. */
const REFRESH = 700;

let last = { at: 0, bytes: new Map<number, number>() };
/** Transfers that already moved something since they started or continued. */
const moving = new Set<number>();
const waiting = new Map<string, number>();

/** Something to do with the queue, that says so if it does not work. */
export const act = (action: Promise<void>) => void action.catch((error) => tell('No se pudo hacer', error));

export async function watchTransfers() {
    try {
        useTransfers.setState({ transfers: await api.transfers.list() });
        await api.transfers.onReport(onReport);
    } catch (error) {
        tell('No se pudieron leer las transferencias', error);
    }
}

function onReport({ transfers, touched }: QueueReport) {
    const { transfers: before, speeds } = useTransfers.getState();
    useTransfers.setState({ transfers, speeds: measure(transfers, speeds) });
    for (const transfer of transfers) {
        if (transfer.state !== 'done') showArriving(transfer);
        else if (before.find(({ id }) => id === transfer.id)?.state !== 'done') announce(transfer);
    }
    for (const [site, folder] of touched) if (site === useStore.getState().site?.id) refreshSoon(folder);
    if (touched.length) checkFolders(touched);
}

function measure(transfers: Transfer[], before: State['speeds']) {
    const now = performance.now();
    const seconds = (now - last.at) / 1000;
    const bytes = new Map(transfers.map((transfer) => [transfer.id, transfer.bytes_done]));
    const speeds: State['speeds'] = {};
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

/** On the server it has another name until it is complete: it is shown since it starts. */
function showArriving({ site, kind, active }: Transfer) {
    if (kind !== 'upload' || site !== useStore.getState().site?.id) return;
    for (const { target, size } of active) {
        const [folder, name] = [parent(target), baseName(target)];
        const known = useStore.getState().folders[folder];
        if (!known?.folder || known.folder.entries.some((entry) => entry.name === name)) continue;
        const modified = Date.now() / 1000;
        const entry: Entry = { name, kind: 'file', target: null, folder: false, size, modified, permissions: null };
        const shown = { ...known.folder, entries: [...known.folder.entries, entry] };
        useStore.setState(({ folders }) => ({ folders: { ...folders, [folder]: { ...known, folder: shown } } }));
    }
}

function refreshSoon(folder: string) {
    if (waiting.has(folder)) return;
    const refresh = () => {
        waiting.delete(folder);
        const { folders, trash } = useStore.getState();
        if (folders[folder]) void loadFolder(folder, true);
        if (trash.content?.folder === folder) void loadTrash();
    };
    waiting.set(folder, window.setTimeout(refresh, REFRESH));
}

const VERBS = { upload: 'subir', download: 'bajar', delete: 'borrar' };

function announce(transfer: Transfer) {
    const { id, kind, files_done, files_skipped, failed } = transfer;
    if (failed) {
        toast.error(
            `No se ${failed === 1 ? 'pudo' : 'pudieron'} ${VERBS[kind]} ${count(failed, 'archivo', 'archivos')}`,
            {
                description: label(transfer),
                action: { label: 'Ver', onClick: () => useStore.setState({ section: 'transfers' }) },
            }
        );
    } else if (kind === 'download') {
        toast.success(`${label(transfer)} ya está en tu equipo`, {
            action: { label: 'Mostrar', onClick: () => act(api.transfers.reveal(id)) },
        });
    } else if (kind === 'upload') {
        const skipped = files_skipped ? `, ${count(files_skipped, 'omitido', 'omitidos')}` : '';
        toast.success(`${label(transfer)} ya está en el servidor${skipped}`);
    } else toast.success(`${count(files_done, 'elemento borrado', 'elementos borrados')} para siempre`);
}

export const isPending = (transfer: Transfer) => transfer.state !== 'done';

/** What was chosen: `foto.jpg y 3 más`. */
export const label = ({ name, roots }: Transfer) =>
    roots === 1 ? displayName(name) : `${displayName(name)} y ${(roots - 1).toLocaleString('es')} más`;

/** From 0 to 100, or null if it is not known. */
export const percent = ({ kind, bytes, bytes_done, files, files_done }: Transfer) => {
    if (kind === 'delete' || !files) return null;
    return Math.min(100, (bytes ? bytes_done / bytes : files_done / files) * 100);
};

/** How it is going, in a few words. */
export function describe(transfer: Transfer): string {
    const { state, kind, problem, files, files_done, files_skipped, failed, bytes, bytes_done } = transfer;
    if (state === 'queued' && problem) return `${explain(problem)} Volvemos a intentarlo.`;
    if (problem) return explain(problem);
    const parts = [];
    if (state === 'paused') parts.push('en pausa');
    if (kind === 'delete') parts.push(count(files_done, 'borrado', 'borrados'));
    else if (state === 'done') parts.push(count(files_done, 'archivo', 'archivos'), formatSize(bytes_done));
    else if (files === 1) parts.push(formatProgress(bytes_done, bytes));
    else if (files) parts.push(`${files_done.toLocaleString('es')} de ${count(files, 'archivo', 'archivos')}`);
    else parts.push('mirando qué hay');
    if (files_skipped) parts.push(count(files_skipped, 'omitido', 'omitidos'));
    if (failed) parts.push(count(failed, 'fallo', 'fallos'));
    const text = parts.join(', ');
    return text[0].toUpperCase() + text.slice(1);
}

/** `3 en curso, 2,4 MB/s, faltan 40 segundos` */
export function summary({ transfers, speeds }: State): string {
    const running = transfers.filter((transfer) => transfer.state === 'queued');
    const paused = transfers.filter((transfer) => transfer.state === 'paused').length;
    const parts = [];
    if (running.length) parts.push(`${running.length} en curso`);
    if (paused) parts.push(`${paused} en pausa`);
    const speed = running.reduce((sum, { id }) => sum + (speeds[id] ?? 0), 0);
    if (speed >= 1) {
        const left = running.reduce((sum, { bytes, bytes_done }) => sum + Math.max(0, bytes - bytes_done), 0);
        parts.push(`${formatSize(speed)}/s`);
        const time = formatTime(left / speed);
        if (left) parts.push(`${time.startsWith('1 ') ? 'falta' : 'faltan'} ${time}`);
    }
    return parts.join(', ');
}

export async function readFailures(id: number) {
    try {
        return await api.transfers.failures(id);
    } catch (error) {
        return [['', toApiError(error)]] as [string, ReturnType<typeof toApiError>][];
    }
}
