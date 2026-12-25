// Opening and closing files.
import { api, type ApiError } from '@stowbay/api';
import { reload } from '@/modules/files/store';
import { siteId, useSites } from '@/modules/sites/store';
import { setTab, showTab, useNavigation } from '@/shared/navigation';
import { parent } from '@/shared/path';
import { add, ask, docAt, docOf, drop, fill, update, useEditor } from './store';
import { check } from './sync';

/** Shows a file that is open. */
export function show(id: number) {
    showTab(id);
    void check(id);
}

/** Rejects with an `ApiError`. */
export async function openFile(path: string) {
    const site = siteId();
    const known = docAt(site, path);
    if (known) return show(known.id);
    const before = useNavigation.getState().tab;
    const id = add(site, path);
    showTab(id);
    try {
        const file = await api.editor.open(site, path);
        // It was closed before it arrived.
        if (!docOf(id)) return;
        if (!file) {
            reload(site, parent(path));
            throw { code: 'missing', detail: '' } satisfies ApiError;
        }
        // A link to another one that is open.
        const twin = file.path !== path && docAt(site, file.path);
        if (!twin) return fill(id, file);
        remove(id);
        show(twin.id);
    } catch (error) {
        if (!docOf(id)) return;
        // Back to where the person was.
        if (useNavigation.getState().tab === id) setTab(docOf(before ?? 0) ? before : null);
        remove(id);
        throw error;
    }
}

/** Asks first if there is something to save. */
export function close(id: number) {
    if (docOf(id)?.dirty) ask({ kind: 'unsaved', doc: id });
    else remove(id);
}

export function remove(id: number) {
    const doc = docOf(id);
    if (!doc) return;
    if (useNavigation.getState().tab === id) {
        const row = useEditor.getState().docs.filter(({ site }) => site === doc.site);
        const place = row.indexOf(doc);
        // The next one takes its place or, if it was the last, the one before.
        const near = row[place + 1] ?? row[place - 1];
        setTab(near?.id ?? null);
        if (near) void check(near.id);
    }
    drop(id);
}

// Those of a site that was removed.
useSites.subscribe(({ sites }, before) => {
    if (!sites || sites === before.sites) return;
    for (const { id, site } of useEditor.getState().docs) if (!sites.some((other) => other.id === site)) drop(id);
});

/** A file, or a folder with everything inside, has another name now. */
export function renamed(site: number, from: string, to: string) {
    for (const { id, path, ...doc } of useEditor.getState().docs) {
        if (doc.site === site && (path === from || path.startsWith(`${from}/`))) {
            update(id, { path: to + path.slice(from.length) });
        }
    }
}
