// What the person does with the files of the open folder.
import { api, toApiError, type ApiError, type Entry, type Existing } from '@stowbay/api';
import { toast } from 'sonner';
import { openFile, renamed } from '@/modules/editor/open';
import { siteId } from '@/modules/sites/store';
import { displayName } from '@/shared/format';
import { tell } from '@/shared/notify';
import { join } from '@/shared/path';
import { explainAll } from '@/shared/problems';
import { ask, loadFolder, select, useFiles } from './store';

const LAST_DOWNLOADS = 'lastDownloads';

const { getState: get } = useFiles;

export async function upload(paths: string[], folder: string, existing?: Existing) {
    const id = siteId();
    try {
        const names = await api.files.upload(id, folder, paths, existing);
        if (names.length && siteId() === id) {
            const answer = (existing: Existing) => void upload(paths, folder, existing);
            ask({ kind: 'taken', folder, names, answer });
        }
    } catch (error) {
        tell('No se pudo subir', error);
    }
}

export async function pickAndUpload(what: 'files' | 'folder') {
    const { path } = get();
    const picked = await (what === 'files'
        ? api.system.pickFiles('Elige los archivos que quieres subir')
        : api.system.pickFolder('Elige la carpeta que quieres subir'));
    if (picked) await upload([picked].flat(), path);
}

export async function download(entries: Entry[], path = get().path) {
    const id = siteId();
    if (!entries.length) return;
    const last = localStorage.getItem(LAST_DOWNLOADS) ?? undefined;
    const to = await api.system.pickFolder('Elige dónde guardarlo', last);
    if (!to) return;
    localStorage.setItem(LAST_DOWNLOADS, to);
    try {
        await api.files.download(id, path, entries, to);
    } catch (error) {
        tell('No se pudo bajar', error);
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
            description: explainAll(error),
            action: instead && { label: 'Bajar', onClick: () => void download([entry], path) },
        });
    }
}

/** These three reject with an `ApiError`: the form stays open to try another name. */
export async function makeFolder(name: string) {
    const { path } = get();
    await api.files.makeFolder(siteId(), path, name);
    await showChanged(path, name);
}

/** An empty one, that opens to write in it. */
export async function makeFile(name: string) {
    const { path } = get();
    await api.files.makeFile(siteId(), path, name);
    void loadFolder(path, true);
    openFile(join(path, name)).catch((error) => tell(`No se pudo abrir ${name}`, error));
}

export async function rename(entry: Entry, name: string) {
    const { path } = get();
    const id = siteId();
    await api.files.rename(id, path, entry.name, name);
    renamed(id, join(path, entry.name), join(path, name));
    await showChanged(path, name);
}

async function showChanged(folder: string, name: string) {
    await loadFolder(folder, true);
    if (get().path === folder) select(name);
}
