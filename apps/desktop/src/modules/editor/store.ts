// The open files. Their text lives in CodeMirror; here is what surrounds it.
import type { FileText, OpenedFile, Seen } from '@stowbay/api';
import { Compartment, EditorState, Text, type TransactionSpec } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { create } from 'zustand';
import { nameOf } from '@/shared/format';
import { baseName } from '@/shared/path';
import { comparison } from './lib/comparison';
import { languageOf } from './lib/languages';
import { EDITING, indentation } from './lib/setup';

/** What someone else left on the server, while there are changes here. */
export interface Theirs {
    file: OpenedFile;
    text: Text;
}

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
    theirs: Theirs | 'missing' | null;
}

export type EditorQuestion =
    /** Closing a file with changes, by its id. */
    | { kind: 'unsaved'; doc: number }
    /** A character that the encoding of the file does not have. */
    | { kind: 'encoding'; doc: number; character: string };

interface State {
    docs: Doc[];
    /** Goes up when the state of some file changes: its text, its cursor, its colours… */
    revision: number;
    /** What is going to be saved is on screen. */
    comparing: boolean;
    question: EditorQuestion | null;
}

export const useEditor = create<State>(() => ({ docs: [], revision: 0, comparing: false, question: null }));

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

export const docOf = (id: number) => get().docs.find((doc) => doc.id === id);
export const docAt = (site: number, path: string) => get().docs.find((doc) => doc.site === site && doc.path === path);

/** The text, the cursor and what can be undone. */
export const stateOf = (id: number) => states.get(id)!;

/** What is not in the server, in any site. */
export const unsaved = () => get().docs.filter((doc) => doc.dirty);

export const update = (id: number, change: Partial<Doc>) =>
    set(({ docs }) => ({ docs: docs.map((doc) => (doc.id === id ? { ...doc, ...change } : doc)) }));

export const toggleComparing = () => set(({ comparing }) => ({ comparing: !comparing }));

export const ask = (question: EditorQuestion | null) => set({ question });

/** A file whose text has not arrived yet. Returns its id. */
export function add(site: number, path: string) {
    const id = next++;
    set(({ docs }) => ({ docs: [...docs, { ...NEW, id, site, path }] }));
    return id;
}

export function drop(id: number) {
    set(({ docs }) => ({ docs: docs.filter((doc) => doc.id !== id) }));
    states.delete(id);
    scrolls.delete(id);
}

export const toText = (content: string) => Text.of(content.split('\n'));

/** Its text arrived. */
export function fill(id: number, { path, content, ...file }: OpenedFile) {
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
                EditorView.contentAttributes.of({ 'aria-label': nameOf(path) }),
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
