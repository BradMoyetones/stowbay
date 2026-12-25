import type { Format } from '@stowbay/api';
import { formatPermissions, formatTimeOfDay } from '@/shared/format';
import { baseName } from '@/shared/path';
import { languageOf } from '../lib/languages';
import { stateOf, useEditor, type Doc } from '../store';

const ENCODINGS: Record<Format['encoding'], string> = {
    utf8: 'UTF-8',
    utf8Bom: 'UTF-8 con BOM',
    utf16Le: 'UTF-16 LE',
    utf16Be: 'UTF-16 BE',
    windows1252: 'Windows-1252',
};
const LINE_BREAKS: Record<Format['line_break'], string> = { lf: 'LF', crLf: 'CRLF', cr: 'CR' };

/** Where the cursor is and how the file is written. */
export function StatusBar({ doc }: { doc: Doc }) {
    useEditor((s) => s.revision);
    const state = doc.base && stateOf(doc.id);
    if (!state) return null;
    const { head } = state.selection.main;
    const line = state.doc.lineAt(head);
    const { encoding, line_break } = doc.format;
    const { permissions } = doc.seen;
    return (
        <footer className="flex h-[37px] shrink-0 items-center gap-5 overflow-hidden border-t px-[18px] text-[12.5px] whitespace-nowrap text-muted-foreground">
            <span className="tabular-nums">
                Línea {line.number}, columna {head - line.from + 1}
            </span>
            <span role="status" className="flex-1 truncate">
                {doc.saved !== null && !doc.dirty && `Guardado ${formatTimeOfDay(doc.saved / 1000)}`}
            </span>
            <span>{languageOf(baseName(doc.path))?.name ?? 'Texto'}</span>
            <span>{ENCODINGS[encoding]}</span>
            <span
                title={
                    doc.mixed ? `Tenía saltos de línea distintos: se guarda con ${LINE_BREAKS[line_break]}` : undefined
                }
            >
                {doc.mixed ? `Mezclados, se guarda con ${LINE_BREAKS[line_break]}` : LINE_BREAKS[line_break]}
            </span>
            {permissions !== null && <span>Permisos {formatPermissions(permissions)}</span>}
        </footer>
    );
}
