import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EditorState, Text } from '@codemirror/state';
import { compare, compareAgain, merge, steps, type Comparison } from './changes.ts';

const text = (lines: string) => Text.of(lines.split(' '));
const merged = (base: string, mine: string, theirs: string) =>
    merge(text(base), text(mine), text(theirs))?.toJSON().join(' ') ?? null;

test('says which lines changed', () => {
    const changes = (old: string, now: string) =>
        compare(text(old), text(now)).changes.map(({ from, to, newFrom, newTo }) => [from, to, newFrom, newTo]);
    assert.deepEqual(changes('a b c', 'a b c'), []);
    assert.deepEqual(changes('a b c', 'a x y c'), [[1, 2, 1, 3]]);
    assert.deepEqual(changes('a b c', 'a c'), [[1, 2, 1, 1]]);
    assert.deepEqual(changes('a b c', 'a b new c'), [[2, 2, 2, 3]]);
    // At the end, where there is no line break to hold on to.
    assert.deepEqual(changes('a b c', 'a b c d'), [[3, 3, 3, 4]]);
    assert.deepEqual(changes('a b c', 'a b'), [[2, 3, 2, 2]]);
    assert.deepEqual(changes('a b c', 'a b x'), [[2, 3, 2, 3]]);
});

test('blank lines and small texts are not mixed up either', () => {
    let seed = 5;
    const random = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    const some = ['', '', 'a', 'b', 'ab', '}', '  }', 'ñ'];
    const lines = (n: number) => Array.from({ length: n }, () => some[random(some.length)]);
    /** What comes out of doing the changes to the old text. */
    const redo = ({ old, changes }: Comparison, now: Text) => {
        const made = old.toJSON();
        for (const { from, to, newFrom, newTo } of [...changes].reverse())
            made.splice(from, to - from, ...now.toJSON().slice(newFrom, newTo));
        return made;
    };
    for (let i = 0; i < 20_000; i++) {
        const old = Text.of(lines(1 + random(8)));
        let state = EditorState.create({ doc: old });
        let found = compare(old, state.doc);
        for (let step = 0; step < 3; step++) {
            const from = random(state.doc.length + 1);
            const to = Math.min(state.doc.length, from + random(5));
            const { state: next, changes } = state.update({
                changes: { from, to, insert: lines(random(3)).join('\n') },
            });
            found = compareAgain(found, next.doc, changes);
            assert.deepEqual(redo(found, next.doc), next.doc.toJSON());
            assert.deepEqual(redo(compare(old, next.doc), next.doc), next.doc.toJSON());
            state = next;
        }
        // With what someone else did not touch, it is the same as only doing ours.
        assert.deepEqual(merge(old, state.doc, old)?.toJSON(), state.doc.toJSON());
    }
});

test('puts together changes to different lines', () => {
    assert.equal(merged('a b c d e', 'A b c d e', 'a b c d E'), 'A b c d E');
    // One right after the other, as in the mock-up.
    assert.equal(merged('a b c d', 'a B new c d', 'a b C d'), 'a B new C d');
    assert.equal(merged('a b c d', 'a b C d', 'a B new c d'), 'a B new C d');
    assert.equal(merged('a b c', 'first a b c', 'a b c last'), 'first a b c last');
    assert.equal(merged('a b c d e', 'a c d e', 'a b c d'), 'a c d');
    assert.equal(merged('a b c', 'a b c', 'a x c'), 'a x c');
    // Both did the same, and one of them something else.
    assert.equal(merged('a b c d', 'a x c d', 'a x c D'), 'a x c D');
    // Between the two, nothing is left.
    assert.equal(merged('a b', 'b', 'a'), '');
    // One left a blank line, and the other took it away.
    assert.equal(merged('a b c', 'a  c', 'a c'), null);
});

test('does not choose when both changed the same', () => {
    assert.equal(merged('a b c', 'a x c', 'a y c'), null);
    assert.equal(merged('a b c', 'a c', 'a y c'), null);
    assert.equal(merged('a b c', 'a b x c', 'a b y c'), null);
    assert.equal(merged('a b c d', 'a x y d', 'a b z d'), null);
});

test('the result does not depend on who is asked, and nothing is lost', () => {
    let seed = 7;
    const random = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    const lines = Array.from({ length: 30 }, (_, i) => `l${i}`);
    const edit = (who: string) => {
        const now = [...lines];
        for (let i = 0; i < 3; i++)
            now.splice(
                random(now.length),
                random(3),
                ...Array(random(3))
                    .fill(0)
                    .map((_, j) => `${who}${i}${j}`)
            );
        return Text.of(now);
    };
    let joined = 0;
    for (let i = 0; i < 500; i++) {
        const [base, mine, theirs] = [Text.of(lines), edit('m'), edit('t')];
        const result = merge(base, mine, theirs);
        assert.deepEqual(merge(base, theirs, mine)?.toJSON(), result?.toJSON());
        if (!result) continue;
        joined++;
        const found = new Set(result.toJSON());
        for (const line of [...mine.toJSON(), ...theirs.toJSON()])
            if (!line.startsWith('l')) assert.ok(found.has(line));
        for (const line of lines) {
            const kept = mine.toJSON().includes(line) && theirs.toJSON().includes(line);
            assert.equal(found.has(line), kept, line);
        }
        const state = EditorState.create({ doc: mine });
        assert.ok(state.update({ changes: steps(mine, result) }).state.doc.eq(result));
    }
    assert.ok(joined > 100, `only ${joined} could be put together`);
});
