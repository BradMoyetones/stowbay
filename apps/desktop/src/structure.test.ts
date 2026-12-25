// How the interface is organised: `app` puts together the `modules`, and all of them use what is in `shared`.
import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import { dirname, posix } from 'node:path';
import { test } from 'node:test';

const files = globSync('**/*.{ts,tsx}', { cwd: import.meta.dirname })
    .map((name) => name.replaceAll('\\', '/'))
    .filter((name) => !name.endsWith('.test.ts'));
const code = new Map(files.map((name) => [name, readFileSync(`${import.meta.dirname}/${name}`, 'utf8')]));

/** What each file needs to run: the types do not count. */
const needs = new Map(
    files.map((name) => {
        const found = code.get(name)!.matchAll(/^(?:import|export)\s(?!type\s)[^;]*?from '((?:@\/|\.)[^']+)'/gm);
        const paths = [...found].map(([, path]) =>
            path.startsWith('@/') ? path.slice(2) : posix.join(dirname(name), path)
        );
        return [
            name,
            paths.map((path) => files.find((file) => file.replace(/\.tsx?$/, '') === path.replace(/\.ts$/, ''))!),
        ];
    })
);

test('every import is found', () => {
    for (const [name, paths] of needs) assert.ok(!paths.includes(undefined!), name);
    assert.ok([...needs.values()].flat().length > 100);
});

test('no file needs itself through others', () => {
    const done = new Set<string>();
    const walk = (name: string, way: string[]) => {
        assert.ok(!way.includes(name), [...way, name].join(' → '));
        if (done.has(name)) return;
        for (const next of needs.get(name)!) walk(next, [...way, name]);
        done.add(name);
    };
    for (const name of files) walk(name, []);
});

test('what is shared knows nothing about the modules, nor they about the app', () => {
    for (const [name, paths] of needs) {
        const above = name.startsWith('shared/') ? /^(app|modules)\// : name.startsWith('modules/') ? /^app\// : /^$/;
        assert.deepEqual(
            paths.filter((path) => above.test(path)),
            [],
            name
        );
    }
});

test('the components only show: what they do is in their module', () => {
    for (const [name, text] of code) {
        if (!name.includes('/components/')) continue;
        assert.doesNotMatch(text, /\w\.setState\(/, name);
        assert.doesNotMatch(text, /import \{[^}]*\bapi\b[^}]*\} from '@stowbay\/api'/, name);
    }
});

test('only a module changes its own state', () => {
    for (const [name, text] of code) {
        const [, own] = name.match(/^modules\/(\w+)\//) ?? [];
        for (const [, store] of text.matchAll(/\buse(\w+)\.setState\(/g)) {
            const owner = store === 'Navigation' ? name.startsWith('shared/') : own === store.toLowerCase();
            assert.ok(owner, `${name} changes ${store}`);
        }
    }
});
