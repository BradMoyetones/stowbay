import {
    api,
    toApiError,
    type ApiError,
    type Connected,
    type Entry,
    type Existing,
    type Folder,
    type Site,
    type Trash,
} from '@stowbay/api';
import { create } from 'zustand';
import type { Sort } from './lib/format';
import { parent } from './lib/path';

const LAST_SITE = 'lastSite';

export interface FolderState {
    /** What the server said last. It stays on screen while it is asked again. */
    folder?: Folder;
    loading: boolean;
    error?: ApiError;
}

/** What is being asked. One thing at a time. */
export type Question =
    | { kind: 'newFolder' }
    | { kind: 'rename'; entry: Entry }
    | { kind: 'trash'; folder: string; names: string[] }
    /** `reason`, if it is because the trash could not be used. */
    | { kind: 'forever'; folder: string; names: string[]; titles?: string[]; reason?: ApiError }
    | { kind: 'taken'; folder: string; names: string[]; answer: (existing: Existing) => void }
    | { kind: 'newFile' }
    /** Closing a file with changes, by its id. */
    | { kind: 'unsaved'; doc: number }
    /** A character that the encoding of the file does not have. */
    | { kind: 'encoding'; doc: number; character: string }
    | { kind: 'close' };

export type Section = 'files' | 'transfers' | 'backups' | 'trash';

interface State {
    section: Section;
    /** The open file that is on screen in the files section. Null is the folder. */
    tab: number | null;
    sort: Sort;
    /** Null until they are read. */
    sites: Site[] | null;
    site: Site | null;
    status: 'connecting' | 'connected' | 'failed';
    /** Why it could not connect. */
    problem: ApiError | null;
    passwordLost: boolean;
    latency: number;
    /** The connection was lost and could not be made again. */
    offline: boolean;
    path: string;
    back: string[];
    forward: string[];
    /** By path. */
    folders: Record<string, FolderState>;
    /** Names of the selected entries in the open folder. */
    selected: ReadonlySet<string>;
    /** The one where the keyboard is. */
    current: string | null;
    trash: { content?: Trash; loading: boolean; error?: ApiError };
    question: Question | null;
    /** Folder that would receive the files being dragged over the window. */
    dropping: string | null;
    /** The form of a site: a new one, or the one to edit. */
    form: { site: Site | null } | null;
}

const only = (name?: string | null) => ({ selected: new Set(name ? [name] : []), current: name ?? null });

const NO_CONNECTION = {
    tab: null,
    problem: null,
    passwordLost: false,
    latency: 0,
    offline: false,
    path: '/',
    back: [],
    forward: [],
    folders: {},
    ...only(),
    trash: { loading: false },
    question: null,
    dropping: null,
};

export const useStore = create<State>(() => ({
    section: 'files',
    sort: { key: 'name', descending: false },
    sites: null,
    site: null,
    status: 'connecting',
    form: null,
    ...NO_CONNECTION,
}));

const { getState: get, setState: set } = useStore;

/** Reads the saved sites and goes back to the last one. */
export async function start() {
    try {
        const sites = await api.sites.list();
        set({ sites });
        const last = sites.find((site) => String(site.id) === localStorage.getItem(LAST_SITE)) ?? sites[0];
        if (last) await connect(last);
    } catch (error) {
        set({ sites: [], status: 'failed', problem: toApiError(error) });
    }
}

/** What the person has answered since the last connection. A server can ask for the password and the certificate, and
 * both are needed at once. */
let answers: { site?: number | null; password?: string; certificate?: string } = {};

export async function connect(site: Site, answer?: { password?: string; certificate?: string }) {
    answers = { ...(answers.site === site.id && answers), ...answer, site: site.id };
    set({ site, status: 'connecting', ...NO_CONNECTION });
    const { password, certificate } = answers;
    try {
        const connected = await api.sites.connect(site.id!, { password, certificate });
        // Meanwhile the person may have gone to another site, or edited this one.
        if (get().site === site) enter(connected);
    } catch (error) {
        if (get().site === site) set({ status: 'failed', problem: toApiError(error) });
    }
}

/** Rejects with an `ApiError` if it cannot connect: nothing is saved then. */
export async function saveSite(site: Site, password?: string) {
    const connected = await api.sites.save(site, password);
    set({ sites: await api.sites.list(), form: null });
    enter(connected);
}

export async function removeSite(site: Site) {
    await api.sites.remove(site.id!);
    const sites = await api.sites.list();
    set({ sites });
    if (get().site?.id !== site.id) return;
    set({ site: null, ...NO_CONNECTION });
    if (sites[0]) await connect(sites[0]);
}

function enter({ site, home, password_lost }: Connected) {
    answers = {};
    localStorage.setItem(LAST_SITE, String(site.id));
    set({ site, status: 'connected', ...NO_CONNECTION, passwordLost: password_lost, path: home });
    void loadFolder(home);
}

/** Folders that changed while the server was being asked for them. */
const outdated = new Set<string>();

/** `changed`, if what is already on its way may be old. */
export async function loadFolder(path: string, changed = false) {
    const { site, folders } = get();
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
    const current = () => get().site === site && get().status === 'connected';
    try {
        const folder = await api.listFolder(site.id!, path);
        if (!current()) return;
        update({ folder, loading: false });
        set({ latency: folder.latency, offline: false });
    } catch (thrown) {
        if (!current()) return;
        const error = toApiError(thrown);
        // The server changed its certificate or its password: it is the whole connection, not this folder.
        if (error.code === 'untrustedCertificate' || error.code === 'login') set({ status: 'failed', problem: error });
        else {
            update({ folder: known, loading: false, error });
            // A server that refuses something is there.
            set({ offline: error.code !== 'refused' });
        }
    }
    if (outdated.delete(path)) await loadFolder(path);
}

export async function loadTrash() {
    const { site, trash } = get();
    if (!site) return;
    set({ trash: { ...trash, loading: true } });
    try {
        const content = await api.files.listTrash(site.id!);
        if (get().site === site) set({ trash: { content, loading: false } });
    } catch (error) {
        if (get().site === site) set({ trash: { ...get().trash, loading: false, error: toApiError(error) } });
    }
}

export const select = (name: string | null) => set(only(name));

function show(path: string, history: Pick<State, 'back' | 'forward'>, selected?: string) {
    set({ path, ...only(selected), ...history });
    void loadFolder(path);
}

export function visit(path: string, selected?: string) {
    const { path: from, back } = get();
    set({ tab: null });
    if (path !== from) show(path, { back: [...back, from], forward: [] }, selected);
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
    visit(parent(path), path.slice(path.lastIndexOf('/') + 1));
}

export const refresh = () => loadFolder(get().path);
