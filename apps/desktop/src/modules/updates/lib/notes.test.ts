import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { parseNotes, slug } from './notes.ts';

test('the header and the index of the notes', () => {
    const notes = parseNotes(`---
title: Stowbay 1.1
version: v1.1.0
date: "2027-01-02"
highlights:
  - title: Faster
    text: Twice as fast.
    to: speed
  - title: Without a text
  - nothing
---

## Speed

\`\`\`sh
## not a title
\`\`\`

### What **you** can \`do\`
`);
    assert.equal(notes.title, 'Stowbay 1.1');
    assert.equal(notes.date, '2027-01-02');
    assert.deepEqual(notes.highlights, [{ title: 'Faster', text: 'Twice as fast.', to: 'speed' }]);
    assert.deepEqual(notes.headings, [
        { id: 'speed', title: 'Speed', depth: 2 },
        { id: 'what-you-can-do', title: 'What you can do', depth: 3 },
    ]);
});

test('notes that are not as expected are still shown', () => {
    for (const raw of ['', 'Only text', '---\ntitle: [\n---\nBroken', '---\n- a list\n---\nText']) {
        assert.equal(parseNotes(raw).title, 'Novedades');
        assert.deepEqual(parseNotes(raw).highlights, []);
    }
    for (const date of ['2027-01-02', '"2027-13-40"', '"soon"']) {
        assert.equal(parseNotes(`---\ndate: ${date}\nhighlights: 3\n---\nText`).date, undefined);
    }
});

test('the notes of this version are ready to be read', () => {
    const file = (path: string) => readFileSync(`${import.meta.dirname}/../../../../${path}`, 'utf8');
    const { version } = JSON.parse(file('package.json'));
    const notes = parseNotes(file('releases/latest.md'));
    assert.ok(notes.description && notes.date);
    const ids = notes.headings.map(({ id }) => id);
    assert.equal(new Set(ids).size, ids.length, 'two titles are the same');
    for (const { title, to } of notes.highlights) assert.ok(!to || ids.includes(to), `${title} goes nowhere`);
    // Until the first one is published there is no version to match.
    if (version !== '0.0.0') {
        assert.equal(notes.version, `v${version}`);
        assert.equal(file(`releases/${version}.md`), file('releases/latest.md'));
    }
});

test('an anchor has no accents nor signs', () => {
    assert.equal(slug('¿Qué pasó con «esto»?'), 'que-paso-con-esto');
});
