// How a transfer is told to the person.
import type { Transfer } from '@stowbay/api';
import { count, displayName, formatProgress, formatSize, formatTime } from '@/shared/format';
import { explain } from '@/shared/problems';
import type { Speeds } from './speeds';

/** What was chosen: `foto.jpg y 3 más`. */
export const label = ({ name, roots }: Transfer) =>
    roots === 1 ? displayName(name) : `${displayName(name)} y ${(roots - 1).toLocaleString('es')} más`;

/** From 0 to 100, or null if it is not known. */
export const percent = ({ kind, bytes, bytes_done, files, files_done }: Transfer) => {
    if (kind === 'delete' || !files) return null;
    return Math.min(100, (bytes ? bytes_done / bytes : files_done / files) * 100);
};

/** How it is going, in a few words. */
export function describe(transfer: Transfer): string {
    const { state, kind, problem, files, files_done, files_skipped, failed, bytes, bytes_done } = transfer;
    if (state === 'queued' && problem) return `${explain(problem)} Volvemos a intentarlo.`;
    if (problem) return explain(problem);
    const parts = [];
    if (state === 'paused') parts.push('en pausa');
    if (kind === 'delete') parts.push(count(files_done, 'borrado', 'borrados'));
    else if (state === 'done') parts.push(count(files_done, 'archivo', 'archivos'), formatSize(bytes_done));
    else if (files === 1) parts.push(formatProgress(bytes_done, bytes));
    else if (files) parts.push(`${files_done.toLocaleString('es')} de ${count(files, 'archivo', 'archivos')}`);
    else parts.push('mirando qué hay');
    if (files_skipped) parts.push(count(files_skipped, 'omitido', 'omitidos'));
    if (failed) parts.push(count(failed, 'fallo', 'fallos'));
    const text = parts.join(', ');
    return text[0].toUpperCase() + text.slice(1);
}

/** What happened with some that are not on their way any more, as a title and a text. */
export function outcome(transfers: Transfer[]): [title: string, text: string] {
    const stopped = transfers.find((transfer) => transfer.state === 'paused');
    if (stopped) return ['Una transferencia se detuvo', `${label(stopped)}: ${explain(stopped.problem!)}`];
    const failed = transfers.reduce((sum, transfer) => sum + transfer.failed, 0);
    const others = transfers.length - 1;
    const text =
        label(transfers[0]) + (others ? `, y ${count(others, 'transferencia más', 'transferencias más')}` : '');
    if (failed) return [`${count(failed, 'archivo no se pudo', 'archivos no se pudieron')} transferir`, text];
    return [others ? 'Las transferencias terminaron' : 'La transferencia terminó', text];
}

/** `3 en curso, 2,4 MB/s, faltan 40 segundos` */
export function summary({ transfers, speeds }: { transfers: Transfer[]; speeds: Speeds }): string {
    const running = transfers.filter((transfer) => transfer.state === 'queued');
    const paused = transfers.filter((transfer) => transfer.state === 'paused').length;
    const parts = [];
    if (running.length) parts.push(`${running.length} en curso`);
    if (paused) parts.push(`${paused} en pausa`);
    const speed = running.reduce((sum, { id }) => sum + (speeds[id] ?? 0), 0);
    if (speed >= 1) {
        const left = running.reduce((sum, { bytes, bytes_done }) => sum + Math.max(0, bytes - bytes_done), 0);
        parts.push(`${formatSize(speed)}/s`);
        const time = formatTime(left / speed);
        if (left) parts.push(`${time.startsWith('1 ') ? 'falta' : 'faltan'} ${time}`);
    }
    return parts.join(', ');
}
