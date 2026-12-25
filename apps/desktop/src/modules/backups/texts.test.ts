import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { BackupOverview, RestorePreview, Run } from '@stowbay/api';
import { describeChanges, describeRun, describeSchedule, explainPreview, explainRun, headline } from './texts.ts';

const run = (values: Partial<Run>): Run => ({
    id: 1,
    state: 'done',
    started: 1_700_000_000,
    finished: 1_700_000_300,
    checked: 12_431,
    bytes: 0,
    added: 0,
    changed: 0,
    removed: 0,
    missing: 0,
    failed: 0,
    skipped: 0,
    problem: null,
    ...values,
});

test('says what a copy did', () => {
    assert.equal(
        describeRun(run({ added: 2, changed: 14 })),
        'Revisó 12.431 archivos y bajó solo los 16 que cambiaron.'
    );
    assert.equal(describeRun(run({ changed: 1 })), 'Revisó 12.431 archivos y bajó solo el que cambió.');
    assert.equal(describeRun(run({ added: 12_431 })), 'Revisó 12.431 archivos y los bajó todos.');
    assert.equal(describeRun(run({})), 'Revisó 12.431 archivos y no había cambiado ninguno.');
    assert.equal(describeRun(run({ removed: 3 })), 'Revisó 12.431 archivos y no tuvo que bajar ninguno.');
    assert.equal(describeRun(run({ checked: 1, added: 1 })), 'Revisó 1 archivo y lo bajó.');
    assert.equal(describeChanges(run({ added: 12_408 }), true), 'primera copia, 12.408 archivos');
    assert.equal(describeChanges(run({ added: 1, state: 'incomplete' }), false), '1 cambio, incompleta');
    assert.equal(describeChanges(run({}), false), 'sin cambios');
    assert.equal(describeChanges(run({ state: 'running' }), true), 'primera copia, en curso');
});

test('says why a copy did not end well', () => {
    const noSpace = { code: 'noSpace' as const, detail: `${3 * 1024 ** 3} ${1024 ** 3}` };
    assert.match(explainRun(run({ problem: noSpace })), /Hacen falta 3 GB y quedan 1 GB\.$/);
    assert.doesNotMatch(explainRun(run({ problem: { ...noSpace, detail: '' } })), /Hacen falta/);
    assert.match(explainRun(run({ missing: 900 })), /900 archivos que tu copia sí tiene/);
    assert.equal(explainRun(run({ failed: 1 })), '1 elemento no se pudo copiar.');
});

test('the last good copy is mentioned only if the last one was not', () => {
    const overview = (runs: Run[]) => ({ runs }) as BackupOverview;
    const bad = run({ id: 2, state: 'stopped', problem: { code: 'login', detail: '' } });
    assert.equal(headline(overview([run({})])).title, 'Tus archivos están a salvo');
    assert.match(headline(overview([bad, run({})])).text, /La última completa es la de/);
    assert.doesNotMatch(headline(overview([bad])).text, /completa/);
    assert.equal(headline(overview([])).title, 'Todavía no hay copias');
});

test('says what restoring would do', () => {
    const nothing: RestorePreview = {
        id: 1,
        added: 0,
        replaced: 0,
        same: 0,
        others: 0,
        unkept: 0,
        lost: 0,
        links: 0,
        bytes: 0,
        paths: [],
    };
    assert.equal(explainPreview({ ...nothing, same: 4 }), '4 archivos ya están iguales.');
    assert.match(
        explainPreview({ ...nothing, replaced: 1 }),
        /\. Reemplaza lo que hay ahora en el servidor, y de eso se guarda/
    );
    assert.match(
        explainPreview({ ...nothing, replaced: 1, unkept: 1 }),
        /servidor\. Como pesa más de 5 MB, no se guarda ninguna versión\.$/
    );
    const text = explainPreview({ ...nothing, added: 1, replaced: 2, unkept: 1, others: 1, lost: 1, bytes: 2048 });
    assert.equal(
        text,
        'Se suben 3 archivos, 2 KB. 2 reemplazan lo que hay ahora en el servidor, y de eso se guarda una versión en este equipo, salvo de uno que pesa más de 5 MB. 1 archivo que esta copia no tenía se queda como está. 1 archivo no se puede restaurar: en este equipo se borró o cambió.'
    );
});

test('says when they are made', () => {
    assert.match(describeSchedule({ every: 'day', weekday: 1, minute: 180 }), /^Cada día, 3:00/);
    assert.match(describeSchedule({ every: 'week', weekday: 7, minute: 0 }), /^Cada domingo, /);
    assert.equal(describeSchedule({ every: 'never', weekday: 1, minute: 0 }), 'Solo cuando la pidas');
});
