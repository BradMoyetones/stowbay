// What was deleted from the open site. It is in a folder of the server.
import { api, toApiError, type ApiError, type Entry, type Trash } from '@stowbay/api';
import { toast } from 'sonner';
import { create } from 'zustand';
import { reload, select, useFiles } from '@/modules/files/store';
import { isOpen, onConnection, siteId, stillConnected, useSites } from '@/modules/sites/store';
import { displayName, nameAll } from '@/shared/format';
import { tell } from '@/shared/notify';
import { baseName, parent } from '@/shared/path';

export type TrashQuestion =
    | { kind: 'trash'; folder: string; names: string[] }
    /** `titles`, if the person knows them by another name. `reason`, if it is because the trash could not be used. */
    | { kind: 'forever'; folder: string; names: string[]; titles?: string[]; reason?: ApiError };

interface State {
    content?: Trash;
    loading: boolean;
    error?: ApiError;
    question: TrashQuestion | null;
}

const NOTHING = { content: undefined, loading: false, error: undefined, question: null };

export const useTrash = create<State>(() => NOTHING);

const { getState: get, setState: set } = useTrash;

onConnection(() => set(NOTHING));

export async function loadTrash() {
    if (!useSites.getState().site) return;
    const current = stillConnected();
    set({ loading: true });
    try {
        const content = await api.trash.list(siteId());
        if (current()) set({ content, loading: false, error: undefined });
    } catch (error) {
        if (current()) set({ loading: false, error: toApiError(error) });
    }
}

/** Something changed in a folder, that may be the one of the trash. */
export function reloadTrash(site: number, folder: string) {
    if (isOpen(site) && get().content?.folder === folder) void loadTrash();
}

export const ask = (question: TrashQuestion | null) => set({ question });

export function askToTrash(entries: Entry[]) {
    const names = entries.map((entry) => entry.name);
    if (names.length) ask({ kind: 'trash', folder: useFiles.getState().path, names });
}

export async function moveToTrash(folder: string, names: string[]) {
    const site = siteId();
    // One by one, the server takes its time.
    const id = toast.loading(`Moviendo ${nameAll(names)} a la papelera…`);
    try {
        const { names: moved, problem } = await api.trash.move(site, folder, names);
        if (moved.length) {
            const text = `${nameAll(names.slice(0, moved.length))} en la papelera`;
            toast.success(text, { id, action: { label: 'Deshacer', onClick: () => void restore(site, moved) } });
        } else toast.dismiss(id);
        const left = names.slice(moved.length);
        // The question would be about the site that is open now.
        if (isOpen(site) && (problem?.code === 'refused' || problem?.code === 'pathTooLong')) {
            ask({ kind: 'forever', folder, names: left, reason: problem });
        } else if (problem) tell(`${nameAll(left)} sigue en su sitio`, problem);
    } catch (error) {
        toast.dismiss(id);
        tell('No se pudo mover a la papelera', error);
    }
    if (isOpen(site) && useFiles.getState().path === folder) select(null);
    reload(site, folder);
}

export async function restore(site: number, names: string[]) {
    try {
        const { names: paths, problem } = await api.trash.restore(site, names);
        if (paths.length) {
            const where = paths.length === 1 ? ` a ${displayName(parent(paths[0]))}` : ' a su sitio';
            toast.success(`${nameAll(paths.map(baseName))} ${paths.length === 1 ? 'volvió' : 'volvieron'}${where}`);
        }
        if (problem) tell('No se pudo restaurar', problem);
        for (const folder of new Set(paths.map(parent))) reload(site, folder);
        if (isOpen(site) && get().content) await loadTrash();
    } catch (error) {
        tell('No se pudo restaurar', error);
    }
}

export async function deleteForever(folder: string, names: string[]) {
    try {
        await api.trash.deleteForever(siteId(), folder, names);
    } catch (error) {
        tell('No se pudo borrar', error);
    }
}
