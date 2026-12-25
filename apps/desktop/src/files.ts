// What the person does with the files of the open site.
import { api, toApiError, type ApiError, type Entry, type Existing } from '@stowbay/api';
import { toast } from 'sonner';
import { openFile, renamed } from './editor';
import { count, displayName } from './lib/format';
import { baseName, join, parent } from './lib/path';
import { explain } from './lib/problems';
import { loadFolder, loadTrash, select, useStore } from './store';

const LAST_DOWNLOADS = 'lastDownloads';

const { getState: get, setState: set } = useStore;
const siteId = () => get().site!.id!;

export function tell(title: string, thrown: unknown) {
    const error = toApiError(thrown);
    toast.error(title, { description: `${explain(error)} ${error.detail}` });
}

/** `foto.jpg` or `3 elementos`. */
export const title = (names: string[]) =>
    names.length === 1 ? displayName(names[0]) : count(names.length, 'elemento', 'elementos');

/** The selected entries of the open folder. */
export function selection(): Entry[] {
    const { path, folders, selected } = get();
    return folders[path]?.folder?.entries.filter((entry) => selected.has(entry.name)) ?? [];
}

export async function upload(paths: string[], folder: string, existing?: Existing) {
    const id = siteId();
    try {
        const names = await api.files.upload(id, folder, paths, existing);
        if (names.length && siteId() === id) {
            const answer = (existing: Existing) => void upload(paths, folder, existing);
            set({ question: { kind: 'taken', folder, names, answer } });
        }
    } catch (error) {
        tell('No se pudo subir', error);
    }
}

export async function pickAndUpload(what: 'files' | 'folder') {
    const { path } = get();
    const picked = await (what === 'files'
        ? api.pick.files('Elige los archivos que quieres subir')
        : api.pick.folder('Elige la carpeta que quieres subir'));
    if (picked) await upload([picked].flat(), path);
}

export async function download(entries: Entry[], path = get().path) {
    const id = siteId();
    if (!entries.length) return;
    const last = localStorage.getItem(LAST_DOWNLOADS) ?? undefined;
    const to = await api.pick.folder('Elige dónde guardarlo', last);
    if (!to) return;
    localStorage.setItem(LAST_DOWNLOADS, to);
    try {
        await api.files.download(id, path, entries, to);
    } catch (error) {
        tell('No se pudo bajar', error);
    }
}

export function askToTrash(entries: Entry[]) {
    const names = entries.map((entry) => entry.name);
    if (names.length) set({ question: { kind: 'trash', folder: get().path, names } });
}

export async function moveToTrash(folder: string, names: string[]) {
    const id = siteId();
    // One by one, the server takes its time.
    const id_ = toast.loading(`Moviendo ${title(names)} a la papelera…`);
    try {
        const { names: moved, problem } = await api.files.trash(id, folder, names);
        if (moved.length) {
            const text = `${title(names.slice(0, moved.length))} en la papelera`;
            toast.success(text, { id: id_, action: { label: 'Deshacer', onClick: () => void restore(id, moved) } });
        } else toast.dismiss(id_);
        const left = names.slice(moved.length);
        // The question would be about the site that is open now.
        const here = get().site?.id === id;
        if (here && (problem?.code === 'refused' || problem?.code === 'pathTooLong')) {
            set({ question: { kind: 'forever', folder, names: left, reason: problem } });
        } else if (problem) tell(`${title(left)} sigue en su sitio`, problem);
    } catch (error) {
        toast.dismiss(id_);
        tell('No se pudo mover a la papelera', error);
    }
    if (get().site?.id !== id) return;
    if (get().path === folder) select(null);
    await loadFolder(folder, true);
}

export async function restore(id: number, names: string[]) {
    try {
        const { names: paths, problem } = await api.files.restore(id, names);
        if (paths.length) {
            const where = paths.length === 1 ? ` a ${displayName(parent(paths[0]))}` : ' a su sitio';
            toast.success(`${title(paths.map(baseName))} ${paths.length === 1 ? 'volvió' : 'volvieron'}${where}`);
        }
        if (problem) tell('No se pudo restaurar', problem);
        if (get().site?.id !== id) return;
        for (const folder of new Set(paths.map(parent))) if (get().folders[folder]) void loadFolder(folder, true);
        if (get().trash.content) await loadTrash();
    } catch (error) {
        tell('No se pudo restaurar', error);
    }
}

export async function deleteForever(folder: string, names: string[]) {
    try {
        await api.files.deleteForever(siteId(), folder, names);
    } catch (error) {
        tell('No se pudo borrar', error);
    }
}

/** What nobody edits as a text. It is only so as not to download it: whoever opens a file looks at what it has. */
const NOT_TEXT =
    /\.(png|jpe?g|gif|webp|avif|ico|bmp|tiff?|psd|mp[34]|m4[av]|mov|avi|webm|og[gv]|wav|pdf|docx?|xlsx?|pptx?|zip|gz|tgz|bz2|xz|rar|7z|tar|jar|exe|dll|so|woff2?|ttf|otf|eot|sqlite3?|db|mo|pack|idx)$/i;

export const canEdit = (entry: Entry) => !entry.folder && !NOT_TEXT.test(entry.name);

export async function edit(entry: Entry) {
    const { path } = get();
    try {
        if (!canEdit(entry)) throw { code: 'notText', detail: '' } satisfies ApiError;
        await openFile(join(path, entry.name));
    } catch (thrown) {
        const error = toApiError(thrown);
        const instead = error.code === 'notText' || error.code === 'tooBig';
        toast.error(`No se puede editar ${displayName(entry.name)}`, {
            description: `${explain(error)} ${error.detail}`,
            action: instead && { label: 'Bajar', onClick: () => void download([entry], path) },
        });
    }
}

/** These three reject with an `ApiError`: the form stays open to try another name. */
export async function makeFolder(name: string) {
    const { path } = get();
    await api.files.makeFolder(siteId(), path, name);
    await loadFolder(path, true);
    if (get().path === path) select(name);
}

/** An empty one, that opens to write in it. */
export async function makeFile(name: string) {
    const { path } = get();
    await api.editor.make(siteId(), path, name);
    void loadFolder(path, true);
    openFile(join(path, name)).catch((error) => tell(`No se pudo abrir ${name}`, error));
}

export async function rename(entry: Entry, name: string) {
    const { path } = get();
    const id = siteId();
    await api.files.rename(id, path, entry.name, name);
    renamed(id, join(path, entry.name), join(path, name));
    await loadFolder(path, true);
    if (get().path === path) select(name);
}
