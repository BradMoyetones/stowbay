// How a copy is told to the person. The paths are relative because the tests run it without Vite.
import type { BackupOverview, BackupProgress, RestorePreview, Run, Schedule } from '@stowbay/api';
import { count, formatHour, formatMoment, formatProgress, formatSize, formatTimeOfDay } from '../../shared/format.ts';
import { explain, explainAll } from '../../shared/problems.ts';

export const WEEKDAYS = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];

const files = (n: number) => count(n, 'archivo', 'archivos');
const either = (n: number, one: string, many: string) => (n === 1 ? one : many);

export function describeSchedule({ every, weekday, minute }: Schedule): string {
    if (every === 'never') return 'Solo cuando la pidas';
    return `Cada ${every === 'day' ? 'día' : WEEKDAYS[weekday - 1]}, ${formatHour(minute)}`;
}

export const changesOf = ({ added, changed, removed }: Run) => added + changed + removed;

/** What a copy found, in a few words. `first`, if there was none before. */
export function describeChanges(run: Run, first: boolean): string {
    // What it finds is counted when it ends.
    if (run.state === 'running') return first ? 'primera copia, en curso' : 'en curso';
    const changes = changesOf(run);
    const parts = [
        first && run.added === changes
            ? `primera copia, ${files(run.added)}`
            : changes
              ? count(changes, 'cambio', 'cambios')
              : 'sin cambios',
    ];
    if (run.state === 'incomplete') parts.push('incompleta');
    if (run.state === 'stopped') parts.push('se detuvo');
    return parts.join(', ');
}

/** What a copy that ended well did. */
export function describeRun({ checked, added, changed, removed }: Run): string {
    const looked = `Revisó ${files(checked)}`;
    const got = added + changed;
    if (!got) return `${looked} y ${removed ? 'no tuvo que bajar ninguno' : 'no había cambiado ninguno'}.`;
    if (got >= checked) return `${looked} y ${checked === 1 ? 'lo bajó' : 'los bajó todos'}.`;
    return `${looked} y bajó solo ${got === 1 ? 'el que cambió' : `los ${got.toLocaleString('es')} que cambiaron`}.`;
}

/** What is missing in a copy that did not end well. */
export function explainRun({ problem, missing, failed }: Run): string {
    if (problem?.code === 'noSpace') {
        // What it needs and what there is, if it was known before starting.
        const [needed, available] = problem.detail.split(' ').filter(Boolean).map(Number);
        const numbers = needed ? ` Hacen falta ${formatSize(needed)} y quedan ${formatSize(available)}.` : '';
        return explain(problem) + numbers;
    }
    if (problem) return explainAll(problem);
    if (missing) return `En el servidor ya no están ${files(missing)} que tu copia sí tiene.`;
    // Also folders.
    if (failed) return `${count(failed, 'elemento no se pudo', 'elementos no se pudieron')} copiar.`;
    return 'La próxima sigue donde iba.';
}

function describeProgress({ checked, files: total, files_done, bytes, bytes_done, problem }: BackupProgress): string {
    if (problem) return `${explain(problem)} Volvemos a intentarlo.`;
    if (total === null) return checked ? `Mirando qué cambió: ${files(checked)} hasta ahora.` : 'Mirando qué cambió.';
    const size = bytes ? `, ${formatProgress(bytes_done, bytes)}` : '';
    return `Bajando ${files_done.toLocaleString('es')} de ${files(total)}${size}.`;
}

/** From 0 to 100, or null if it is not known. */
export const percent = ({ files: total, files_done, bytes, bytes_done }: BackupProgress) =>
    total === null ? null : Math.min(100, (bytes ? bytes_done / bytes : total ? files_done / total : 1) * 100);

const when = (seconds: number) => {
    const text = formatTimeOfDay(seconds);
    return text.startsWith('el') ? text : `hoy ${text}`;
};

/** How the files of the person are, as a title and what there is to know. */
export function headline({ runs }: BackupOverview, progress?: BackupProgress): { title: string; text: string } {
    const [last] = runs;
    if (progress || last?.state === 'running') {
        const text = progress ? describeProgress(progress) : 'Mirando qué cambió.';
        return { title: runs.length > 1 ? 'Poniendo tu copia al día' : 'Haciendo tu primera copia', text };
    }
    if (!last) return { title: 'Todavía no hay copias', text: 'Haz la primera cuando quieras.' };
    if (last.state === 'done') {
        const text = `La última copia terminó ${when(last.finished!)}. ${describeRun(last)}`;
        return { title: 'Tus archivos están a salvo', text };
    }
    const good = runs.find((run) => run.state === 'done');
    const text = `${explainRun(last)} ${good ? `La última completa es la de ${formatMoment(good.started).toLowerCase()}.` : ''}`;
    return {
        title: last.state === 'stopped' ? 'La última copia se detuvo' : 'A la última copia le falta algo',
        text: text.trim(),
    };
}

/** What there is on the server is lost only if it is too big to keep it. */
function explainReplaced({ added, replaced, unkept }: RestorePreview): string {
    const [some, big] = [replaced, unkept].map((n) => n.toLocaleString('es'));
    const who = added
        ? either(replaced, 'Uno reemplaza', `${some} reemplazan`)
        : either(replaced, 'Reemplaza', 'Reemplazan');
    const what = `${who} lo que hay ahora en el servidor`;
    if (unkept === replaced) {
        return `${what}. Como ${either(unkept, 'pesa', 'pesan')} más de 5 MB, no se guarda ninguna versión.`;
    }
    const except = unkept ? `, salvo de ${either(unkept, 'uno que pesa', `${big} que pesan`)} más de 5 MB` : '';
    return `${what}, y de eso se guarda una versión en este equipo${except}.`;
}

/** What restoring would do on the server. */
export function explainPreview(preview: RestorePreview): string {
    const { added, replaced, same, others, lost, links, bytes } = preview;
    const sent = added + replaced;
    const parts = [
        sent && `Se ${either(sent, 'sube', 'suben')} ${files(sent)}, ${formatSize(bytes)}.`,
        replaced && explainReplaced(preview),
        same && `${files(same)} ya ${either(same, 'está igual', 'están iguales')}.`,
        others &&
            `${files(others)} que esta copia no tenía ${either(others, 'se queda como está', 'se quedan como están')}.`,
        lost &&
            `${files(lost)} no se ${either(lost, 'puede restaurar: en este equipo se borró o cambió', 'pueden restaurar: en este equipo se borraron o cambiaron')}.`,
        links && `${count(links, 'enlace no se puede', 'enlaces no se pueden')} volver a crear por FTP.`,
    ];
    return parts.filter(Boolean).join(' ');
}
