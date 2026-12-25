import assert from 'node:assert/strict';
import { test } from 'node:test';
import { search } from './search.ts';

const named = (...names: string[]) => names.map((name) => ({ name }));
const names = (items: { name: string }[]) => items.map((item) => item.name).join(' ');

test('the most alike go first, and the rest stay in order', () => {
    const files = named('wp-config.php', 'config', 'config.php', 'my config', 'readme');
    assert.equal(names(search(files, 'config')), 'config config.php wp-config.php my config');
    assert.equal(names(search(files, 'php conf')), 'wp-config.php config.php');
    assert.equal(names(search(files, 'nothing')), '');
});

test('neither accents nor capitals matter, on any side', () => {
    assert.equal(names(search(named('Imágenes'), 'IMAGENES')), 'Imágenes');
    assert.equal(names(search(named('imagenes'), ' Imágenes ')), 'imagenes');
});

test('it is also found by what is said about it', () => {
    const files = named('style.css', 'index.php');
    assert.equal(names(search(files, 'theme style', () => '/themes/mine')), 'style.css');
});

test('without anything typed, everything is there', () => {
    assert.equal(names(search(named('b', 'a'), ' ')), 'b a');
});
