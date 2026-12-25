// The open files. Their text lives in CodeMirror; here is what surrounds it.
import { api, toApiError, type FileText, type Found, type OpenedFile, type Seen } from '@stowbay/api';
import { isolateHistory } from '@codemirror/commands';
import { Compartment, EditorState, Text, type TransactionSpec } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { toast } from 'sonner';
import { create } from 'zustand';
import { tell } from './files';
import { merge, steps } from './lib/changes';
import { comparison, EDITING, indentation } from './lib/code';
import { displayName } from './lib/format';
import { languageOf } from './lib/languages';
import { baseName, parent } from './lib/path';
import { loadFolder, useStore } from './store';

export interface Doc extends Omit<FileText, 'content'> {
    id: number;
    site: number;
    path: string;
    seen: Seen;
    /** What the server has, as far as is known. Null until it arrives. */
    base: Text | null;
    /** It is not what the server has. */
    dirty: boolean;
    saving: boolean;
    /** It was asked for again while it was being saved. */
    again: boolean;
    /** What could not be saved since then. Some of it may have arrived without the server saying so. */
    sent: Text[];
    /** When it was saved, in milliseconds. */
    saved: number | null;
    /** What someone else left on the server, while there are changes here. */
    theirs: { file: OpenedFile; text: Text } | 'missing' | null;
}

interface State {
    docs: Doc[];
    /** Goes up when the state of some file changes: its text, its cursor, its colours… */
    revision: number;
    /** What is going to be saved is on screen. */
    comparing: boolean;
}

export const useEditor = create<State>(() => ({ docs: [], revision: 0, comparing: false }));

const { getState: get, setState: set } = useEditor;

const NEW: Omit<Doc, 'id' | 'site' | 'path'> = {
    format: { encoding: 'utf8', line_break: 'lf' },
    mixed: false,
    seen: { hash: '', size: 0, modified: null, permissions: null },
    base: null,
    dirty: false,
    saving: false,
    again: false,
    sent: [],
    saved: null,
    theirs: null,
};

const language = new Compartment();
const states = new Map<number, EditorState>();
/** The editor on screen, and where the others were. */
let shown: { id: number; view: EditorView } | null = null;
const scrolls = new Map<number, ReturnType<EditorView['scrollSnapshot']>>();
let next = 1;

const docOf = (id: number) => get().docs.find((doc) => doc.id === id);
const update = (id: number, change: Partial<Doc>) =>
    set(({ docs }) => ({ docs: docs.map((doc) => (doc.id === id ? { ...doc, ...change } : doc)) }));
const toText = (content: string) => Text.of(content.split('\n'));

/** The text, the cursor and what can be undone. */
export const stateOf = (id: number) => states.get(id)!;

/** What is not in the server, in any site. */
export const unsaved = () => get().docs.filter((doc) => doc.dirty);

/** Puts a file on screen. Returns how to take it away. */
export function mount(id: number, parent: HTMLElement) {
    const view = new EditorView({ parent, state: stateOf(id), scrollTo: scrolls.get(id) });
    shown = { id, view };
    view.focus();
    return () => {
        scrolls.set(id, view.scrollSnapshot());
        shown = null;
        view.destroy();
    };
}

/** Changes a text, on screen or not. */
export function apply(id: number, change: TransactionSpec) {
    if (shown?.id === id) return shown.view.dispatch(change);
    const transaction = stateOf(id).update(change);
    follow(id, transaction.state, transaction.docChanged);
}

function follow(id: number, state: EditorState, changed: boolean) {
    states.set(id, state);
    const doc = docOf(id);
    if (!doc?.base) return;
    const dirty = changed ? !state.doc.eq(doc.base) : doc.dirty;
    if (dirty !== doc.dirty) update(id, { dirty });
    set(({ revision }) => ({ revision: revision + 1 }));
}

function start(id: number, { path, content, ...file }: OpenedFile) {
    const base = toText(content);
    const found = languageOf(baseName(path));
    states.set(
        id,
        EditorState.create({
            doc: base,
            extensions: [
                EDITING,
                comparison,
                indentation(base),
                language.of([]),
                EditorView.contentAttributes.of({ 'aria-label': displayName(baseName(path)) }),
                EditorView.updateListener.of((change) => {
                    if (change.transactions.length) follow(id, change.state, change.docChanged);
                }),
            ],
        })
    );
    update(id, { ...file, path, base });
    found
        ?.load()
        .then((support) => states.has(id) && apply(id, { effects: language.reconfigure(support) }))
        .catch(console.error);
}

/** Shows a file, that may be open already. */
export function show(id: number) {
    useStore.setState({ section: 'files', tab: id });
    void check(id);
}

/** Rejects with an `ApiError`. */
export async function openFile(path: string) {
    const site = useStore.getState().site!.id!;
    const find = (path: string, but?: number) =>
        get().docs.find((doc) => doc.site === site && doc.path === path && doc.id !== but);
    const known = find(path);
    if (known) return show(known.id);
    const before = useStore.getState().tab;
    const id = next++;
    set(({ docs }) => ({ docs: [...docs, { ...NEW, id, site, path }] }));
    show(id);
    try {
        const file = await api.editor.open(site, path);
        // It was closed before it arrived.
        if (!docOf(id)) return;
        if (!file) {
            void loadFolder(parent(path), true);
            throw { code: 'missing', detail: '' };
        }
        // A link to another one that is open.
        const twin = find(file.path, id);
        if (!twin) return start(id, file);
        remove(id);
        show(twin.id);
    } catch (error) {
        if (!docOf(id)) return;
        // Back to where the person was.
        if (useStore.getState().tab === id) useStore.setState({ tab: docOf(before ?? 0) ? before : null });
        remove(id);
        throw error;
    }
}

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
    const name = displayName(baseName(doc.path));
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
            const { site, folders } = useStore.getState();
            const folder = parent(doc.path);
            if (site?.id === doc.site && folders[folder]) void loadFolder(folder, true);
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
        else useStore.setState({ question: { kind: 'encoding', doc: id, character: error.detail } });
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
    const doc = get().docs.find((doc) => doc.site === site && doc.path === path);
    if (doc) void check(doc.id, true);
}

/** Something arrived at these folders. Only what is on screen: the others are looked at when they are shown. */
export function checkFolders(touched: [number, string][]) {
    const doc = docOf(useStore.getState().tab ?? 0);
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
            toast.info(`${displayName(baseName(doc.path))} cambió en el servidor`, {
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

/** Asks first if there is something to save. */
export function close(id: number) {
    if (docOf(id)?.dirty) useStore.setState({ question: { kind: 'unsaved', doc: id } });
    else remove(id);
}

export function remove(id: number) {
    const { docs } = get();
    const doc = docOf(id);
    if (!doc) return;
    const row = docs.filter(({ site }) => site === doc.site);
    const place = row.indexOf(doc);
    // The next one takes its place or, if it was the last, the one before.
    const near = row[place + 1] ?? row[place - 1];
    if (useStore.getState().tab === id) {
        useStore.setState({ tab: near?.id ?? null });
        if (near) void check(near.id);
    }
    set({ docs: docs.filter((other) => other !== doc) });
    states.delete(id);
    scrolls.delete(id);
}

/** The site was removed. */
export const removeAll = (site: number) => get().docs.forEach((doc) => doc.site === site && remove(doc.id));

/** A file, or a folder with everything inside, has another name now. */
export function renamed(site: number, from: string, to: string) {
    for (const { id, path, ...doc } of get().docs) {
        if (doc.site === site && (path === from || path.startsWith(`${from}/`))) {
            update(id, { path: to + path.slice(from.length) });
        }
    }
}
