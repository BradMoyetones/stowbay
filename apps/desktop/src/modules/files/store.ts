// The folders of the open site, as the server said last, and where the person is.
import { api, toApiError, type ApiError, type Entry, type Existing, type Folder } from '@stowbay/api';
import { create } from 'zustand';
import { isOpen, noteAnswer, noteFailure, onConnection, stillConnected, useSites } from '@/modules/sites/store';
import { setTab, showTab } from '@/shared/navigation';
import { baseName, parent } from '@/shared/path';
import type { Sort, SortKey } from './sort';

export type View = 'list' | 'grid';

const VIEW = 'filesView';

export interface FolderState {
    /** What the server said last. It stays on screen while it is asked again. */
    folder?: Folder;
    loading: boolean;
    error?: ApiError;
}

export type FilesQuestion =
    | { kind: 'newFolder' }
    | { kind: 'newFile' }
    | { kind: 'rename'; entry: Entry }
    /** Names that something that is being uploaded has too. */
    | { kind: 'taken'; folder: string; names: string[]; answer: (existing: Existing) => void };

interface State {
    view: View;
    sort: Sort;
    path: string;
    back: string[];
    forward: string[];
    /** By path. */
    folders: Record<string, FolderState>;
    /** Names of the selected entries in the open folder. */
    selected: ReadonlySet<string>;
    /** The one where the keyboard is. */
    current: string | null;
    question: FilesQuestion | null;
    /** Folder that would receive the files being dragged over the window. */
    dropping: string | null;
}

const only = (name?: string | null) => ({ selected: new Set(name ? [name] : []), current: name ?? null });

const NOTHING = { path: '/', back: [], forward: [], folders: {}, ...only(), question: null, dropping: null };

export const useFiles = create<State>(() => ({
    view: localStorage.getItem(VIEW) === 'grid' ? 'grid' : 'list',
    sort: { key: 'name', descending: false },
    ...NOTHING,
}));

const { getState: get, setState: set } = useFiles;

onConnection((connection) => {
    set({ ...NOTHING, path: connection?.home ?? '/' });
    setTab(null);
    if (connection) void loadFolder(connection.home);
});

/** Folders that changed while the server was being asked for them. */
const outdated = new Set<string>();

/** `changed`, if what is already on its way may be old. */
export async function loadFolder(path: string, changed = false) {
    const { site } = useSites.getState();
    const { folders } = get();
    if (!site) return;
    if (folders[path]?.loading) {
        if (changed) outdated.add(path);
        return;
    }
    const update = (state: FolderState) => set(({ folders }) => ({ folders: { ...folders, [path]: state } }));
    const known = folders[path]?.folder;
    // The last error stays too, or it would blink with each attempt.
    update({ folder: known, loading: true, error: folders[path]?.error });
    // The answer is only for the connection that asked.
    const current = stillConnected();
    try {
        const folder = await api.files.list(site.id!, path);
        if (!current()) return;
        update({ folder, loading: false });
        noteAnswer(folder.latency);
    } catch (thrown) {
        if (!current()) return;
        const error = toApiError(thrown);
        update({ folder: known, loading: false, error });
        noteFailure(error);
    }
    if (outdated.delete(path)) await loadFolder(path);
}

/** Something changed in a folder. Only those that are known are read again. */
export function reload(site: number, folder: string) {
    if (isOpen(site) && get().folders[folder]) void loadFolder(folder, true);
}

/** A file is on its way. On the server it has another name until it is complete: it is shown since it starts. */
export function showArriving(path: string, size: number) {
    const [folder, name] = [parent(path), baseName(path)];
    const known = get().folders[folder];
    if (!known?.folder || known.folder.entries.some((entry) => entry.name === name)) return;
    const modified = Date.now() / 1000;
    const entry: Entry = { name, kind: 'file', target: null, folder: false, size, modified, permissions: null };
    const shown = { ...known.folder, entries: [...known.folder.entries, entry] };
    set(({ folders }) => ({ folders: { ...folders, [folder]: { ...known, folder: shown } } }));
}

/** The selected entries of the open folder. */
export function selection(): Entry[] {
    const { path, folders, selected } = get();
    return folders[path]?.folder?.entries.filter((entry) => selected.has(entry.name)) ?? [];
}

export const select = (name: string | null) => set(only(name));

/** `current` is where the keyboard stays. */
export const selectMany = (names: Iterable<string>, current = get().current) =>
    set({ selected: new Set(names), current });

/** Again by the same, the other way around. */
export const sortBy = (key: SortKey) =>
    set(({ sort }) => ({ sort: { key, descending: sort.key === key && !sort.descending } }));

export function setView(view: View) {
    localStorage.setItem(VIEW, view);
    set({ view });
}

export const ask = (question: FilesQuestion | null) => set({ question });

export function setDropping(dropping: string | null) {
    if (get().dropping !== dropping) set({ dropping });
}

function show(path: string, history: Pick<State, 'back' | 'forward'>, selected?: string) {
    set({ path, ...only(selected), ...history });
    void loadFolder(path);
}

export function visit(path: string, selected?: string) {
    const { path: from, back } = get();
    showTab(null);
    if (path !== from) show(path, { back: [...back, from], forward: [] }, selected);
    else if (selected) select(selected);
}

export function goBack() {
    const { path, back, forward } = get();
    if (back.length) show(back.at(-1)!, { back: back.slice(0, -1), forward: [path, ...forward] });
}

export function goForward() {
    const { path, back, forward } = get();
    if (forward.length) show(forward[0], { back: [...back, path], forward: forward.slice(1) });
}

/** Leaves selected the folder it comes out of. */
export function goUp() {
    const { path } = get();
    visit(parent(path), baseName(path));
}

export const refresh = () => void loadFolder(get().path);
