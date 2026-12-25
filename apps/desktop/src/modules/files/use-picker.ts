import { useRef } from 'react';
import type { Entry } from '@stowbay/api';
import { select, selectMany, useFiles } from './store';

/** After this many milliseconds, what is typed starts another name. */
const PAUSE = 800;

/** Selecting as in the file manager of the system: Shift takes a range, and Ctrl adds and removes. */
export function usePicker(rows: Entry[]) {
    const selected = useFiles((s) => s.selected);
    const currentName = useFiles((s) => s.current);
    /** Where the range that Shift makes longer starts. */
    const anchor = useRef<string | null>(null);
    const typed = useRef({ text: '', at: 0 });
    const current = rows.findIndex((entry) => entry.name === currentName);

    function pick(index: number, { shift = false, toggle = false } = {}) {
        const entry = rows[Math.max(0, Math.min(index, rows.length - 1))];
        if (!entry) return;
        const { name } = entry;
        if (shift) {
            const from = rows.findIndex((row) => row.name === (anchor.current ?? currentName));
            const to = rows.indexOf(entry);
            const range = from < 0 ? [entry] : rows.slice(Math.min(from, to), Math.max(from, to) + 1);
            const names = range.map((row) => row.name);
            return selectMany(names, name);
        }
        anchor.current = name;
        if (!toggle) return select(name);
        const next = new Set(selected);
        if (!next.delete(name)) next.add(name);
        selectMany(next, name);
    }

    /** Typing goes to the first name that starts like that. */
    function find(key: string) {
        const now = Date.now();
        const before = now - typed.current.at < PAUSE ? typed.current.text : '';
        typed.current = { text: before + key.toLowerCase(), at: now };
        const index = rows.findIndex((entry) => entry.name.toLowerCase().startsWith(typed.current.text));
        if (index >= 0) pick(index);
    }

    return { current, pick, find };
}
