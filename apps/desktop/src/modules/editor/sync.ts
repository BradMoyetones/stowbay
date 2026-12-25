// Keeping the open files and those of the server together: saving, and noticing what someone else did.
import { api, toApiError, type Found, type OpenedFile } from '@stowbay/api';
import { isolateHistory } from '@codemirror/commands';
import type { Text } from '@codemirror/state';
import { toast } from 'sonner';
import { reload } from '@/modules/files/store';
import { nameOf } from '@/shared/format';
import { useNavigation } from '@/shared/navigation';
import { tell } from '@/shared/notify';
import { parent } from '@/shared/path';
import { merge, steps } from './lib/changes';
import { apply, ask, docAt, docOf, stateOf, toText, update, type Doc } from './store';

/** Those that are being saved. */
const sending = new Map<number, Promise<boolean>>();

/** Saves a file. Returns whether the server has now everything that was written. `anyway`, even if it is not there any
 * more. */
export async function save(id: number, anyway = false): Promise<boolean> {
    const doc = docOf(id);
    if (!doc?.base) return false;
    const running = sending.get(id);
    if (running) {
        update(id, { again: true });
        return running;
    }
    if (!doc.dirty && !anyway) return true;
    const saving = send(doc, anyway);
    sending.set(id, saving);
    return saving;
}

async function send(doc: Doc, anyway: boolean): Promise<boolean> {
    const { id } = doc;
    const name = nameOf(doc.path);
    const text = stateOf(id).doc;
    update(id, { saving: true, again: false });
    try {
        const known = anyway ? undefined : doc.seen.hash;
        const found = await api.editor.save(doc.site, doc.path, text.toString(), doc.format, known);
        if (!docOf(id)) return false;
        if (found.state === 'same') {
            // Meanwhile the person may have gone on writing.
            const dirty = !stateOf(id).doc.eq(text);
            update(id, {
                base: text,
                seen: found.seen,
                mixed: false,
                dirty,
                sent: [],
                theirs: null,
                saved: Date.now(),
            });
            reload(doc.site, parent(doc.path));
        } else {
            meet(id, found);
            const { theirs, dirty } = docOf(id)!;
            if (theirs === 'missing') toast.error(`${name} no se guardó: ya no está en el servidor`);
            else if (theirs) toast.error(`${name} no se guardó: alguien lo cambió en el servidor`);
            // It had only changed to something that was sent before.
            else if (dirty) update(id, { again: true });
        }
    } catch (thrown) {
        if (!docOf(id)) return false;
        const error = toApiError(thrown);
        if (error.code !== 'noSuchCharacter') tell(`No se pudo guardar ${name}`, error);
        else ask({ kind: 'encoding', doc: id, character: error.detail });
        update(id, { again: false, sent: [...docOf(id)!.sent, text] });
    } finally {
        sending.delete(id);
        update(id, { saving: false });
    }
    const now = docOf(id);
    return now?.again ? save(id) : !!now && !now.dirty;
}

/** The encoding it had does not have everything that was written. */
export function saveAsUtf8(id: number) {
    const doc = docOf(id);
    if (doc) update(id, { format: { ...doc.format, encoding: 'utf8' } });
    return save(id);
}

/** Something was done to that file from somewhere else in the app. */
export function checkPath(site: number, path: string) {
    const doc = docAt(site, path);
    if (doc) void check(doc.id, true);
}

/** Something arrived at these folders. Only what is on screen: the others are looked at when they are shown. */
export function checkFolders(touched: [number, string][]) {
    const doc = docOf(useNavigation.getState().tab ?? 0);
    if (doc && touched.some(([site, folder]) => site === doc.site && folder === parent(doc.path))) {
        void check(doc.id, true);
    }
}

const checking = new Set<number>();

/** Someone else may have changed it since the last time. `expected`, if it was the person, from this app. */
export async function check(id: number, expected = false) {
    const doc = docOf(id);
    if (!doc?.base || doc.saving || checking.has(id)) return;
    checking.add(id);
    try {
        const { theirs } = doc;
        const known = theirs && theirs !== 'missing' ? theirs.file.seen : doc.seen;
        const found = await api.editor.check(doc.site, doc.path, known);
        const now = docOf(id);
        // Not if it was saved or renamed in the meantime.
        const still = now && !now.saving && now.path === doc.path && now.seen === doc.seen && now.theirs === theirs;
        if (still && meet(id, found) && !expected) {
            toast.info(`${nameOf(doc.path)} cambió en el servidor`, {
                description: 'Aquí ya está como quedó allí. Si quieres lo que tenías, puedes deshacer.',
            });
        }
    } catch (error) {
        // It was only a look: if something is wrong, saving will say it.
        console.warn(error);
    } finally {
        checking.delete(id);
    }
}

/** Compares what is on the server with what was known. Returns whether the text on screen is another one now. */
function meet(id: number, found: Found) {
    const { theirs, seen, dirty, sent } = docOf(id)!;
    const { doc } = stateOf(id);
    if (found.state === 'missing') update(id, { theirs: 'missing' });
    else if (found.state === 'same') {
        // If not, it is still what the other person left.
        if (!theirs || theirs === 'missing') update(id, { seen: found.seen, theirs: null });
    } else if (found.file.seen.hash === seen.hash) update(id, { seen: found.file.seen, theirs: null });
    else {
        const { file } = found;
        const text = toText(file.content);
        // It is ours: the line broke before the server said that it had arrived.
        if (sent.some((one) => one.eq(text))) settle(id, file, text, doc);
        // There is nothing of ours to lose.
        else if (!dirty || text.eq(doc)) settle(id, file, text, text);
        else update(id, { theirs: { file, text } });
    }
    return !stateOf(id).doc.eq(doc);
}

/** From now on the server has `base`, and what is written is `text`. */
function settle(id: number, { seen, format, mixed }: OpenedFile, base: Text, text: Text) {
    const { doc } = stateOf(id);
    update(id, { seen, format, mixed, base, sent: [], theirs: null, dirty: !doc.eq(base) });
    apply(id, { changes: steps(doc, text), annotations: isolateHistory.of('full') });
}

/** What to do with what someone else left on the server. */
export function resolve(id: number, how: 'mine' | 'theirs' | 'merge') {
    const doc = docOf(id);
    if (!doc?.base || !doc.theirs || doc.theirs === 'missing') return;
    const { file, text } = doc.theirs;
    const mine = stateOf(id).doc;
    const result = { mine, theirs: text, merge: merge(doc.base, mine, text) }[how];
    if (result) settle(id, file, text, result);
}
