// What is different between two versions of a text, by lines.
import { Chunk, diff } from '@codemirror/merge';
import { ChangeDesc, Text, type ChangeSet, type ChangeSpec } from '@codemirror/state';

/** Lines of a text that became others. They are counted from 0, and the end is not included. */
export interface Change {
    from: number;
    to: number;
    newFrom: number;
    newTo: number;
}

/** What a text has different from `old`. */
export interface Comparison {
    old: Text;
    chunks: readonly Chunk[];
    changes: Change[];
}

/** Both texts are compared with this first line. Without it, blank lines at the beginning are not told apart. */
const FIRST = Text.of(['\u0000', '']);

/** The lines that a position of a chunk covers. At the end of the text it can be one further. */
const lineAt = (text: Text, at: number) => (at > text.length ? text.lines : text.lineAt(at).number - 1);

function toChange(old: Text, now: Text, { fromA, toA, endA, fromB, toB, endB }: Chunk): Change {
    let [from, newFrom] = [lineAt(old, fromA), lineAt(now, fromB)];
    let to = fromA === toA ? from : lineAt(old, endA) + 1;
    let newTo = fromB === toB ? newFrom : lineAt(now, endB) + 1;
    // Adding lines at the end also counts the last one, that only got a line break.
    const same = (line: number, newLine: number) => old.line(line + 1).text === now.line(newLine + 1).text;
    for (; from < to && newFrom < newTo && same(from, newFrom); from++) newFrom++;
    for (; from < to && newFrom < newTo && same(to - 1, newTo - 1); to--) newTo--;
    // Without counting the first one.
    return { from: from - 1, to: to - 1, newFrom: newFrom - 1, newTo: newTo - 1 };
}

function lookWith(find: (a: Text, b: Text) => readonly Chunk[], old: Text, now: Text): Comparison {
    const [a, b] = [FIRST.append(old), FIRST.append(now)];
    const chunks = find(a, b);
    return { old, chunks, changes: chunks.map((chunk) => toChange(a, b, chunk)) };
}

export const compare = (old: Text, now: Text) => lookWith((a, b) => Chunk.build(a, b), old, now);

/** The same after `edit`, looking only at what it touched. */
export function compareAgain({ old, chunks }: Comparison, now: Text, edit: ChangeSet) {
    const moved = ChangeDesc.fromJSON([FIRST.length, -1, ...edit.desc.toJSON()]);
    return lookWith((a, b) => Chunk.updateB(chunks, a, b, moved), old, now);
}

/** Two changes to the same lines, or two additions in the same place: nobody knows which one goes first. */
const clash = (a: Change, b: Change) =>
    (a.from < b.to && b.from < a.to) || (a.from === a.to && b.from === b.to && a.from === b.from);

/** Puts together what two people changed since `base`. Null if they changed the same lines. */
export function merge(base: Text, mine: Text, theirs: Text): Text | null {
    const read = (now: Text) => {
        const lines = now.toJSON();
        return compare(base, now).changes.map((change) => ({
            ...change,
            lines: lines.slice(change.newFrom, change.newTo),
        }));
    };
    const ours = read(mine);
    const same = (a: (typeof ours)[0], b: (typeof ours)[0]) =>
        a.from === b.from &&
        a.to === b.to &&
        a.lines.length === b.lines.length &&
        a.lines.every((line, i) => line === b.lines[i]);
    const others = read(theirs).filter((other) => !ours.some((our) => same(our, other)));
    if (ours.some((our) => others.some((other) => clash(our, other)))) return null;

    const lines = base.toJSON();
    const pieces: string[][] = [];
    let at = 0;
    for (const change of [...ours, ...others].sort((a, b) => a.from - b.from || a.to - b.to)) {
        pieces.push(lines.slice(at, change.from), change.lines);
        at = change.to;
    }
    const all = [...pieces, lines.slice(at)].flat();
    return Text.of(all.length ? all : ['']);
}

/** The least that has to be touched to go from one text to the other, so that the cursor stays where it was. */
export function steps(from: Text, to: Text): ChangeSpec[] {
    const text = to.toString();
    return diff(from.toString(), text, { scanLimit: 500 }).map((change) => ({
        from: change.fromA,
        to: change.toA,
        insert: text.slice(change.fromB, change.toB),
    }));
}
