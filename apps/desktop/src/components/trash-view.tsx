import { useEffect, useRef, type ReactNode } from 'react';
import type { Trashed } from '@stowbay/api';
import { Button } from '@stowbay/ui/button';
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from '@stowbay/ui/empty';
import { useVirtualizer } from '@tanstack/react-virtual';
import { cn } from 'cn';
import { RefreshCw, RotateCcw, Trash2 } from 'lucide-react';
import { restore } from '@/files';
import { displayName, formatDate, formatSize } from '@/lib/format';
import { baseName, parent } from '@/lib/path';
import { explain } from '@/lib/problems';
import { loadTrash, useStore } from '@/store';
import { FileIcon } from './file-icon';
import { ROW_BUTTON } from './transfer-row';

const ROW = 36;
const PLACE = 'w-[35%] truncate @max-[560px]:hidden';
const DATE = 'w-[130px] text-right tabular-nums @max-[700px]:hidden';
const SIZE = 'w-[80px] text-right tabular-nums';
/** The titles leave the same room as the rows for the scroll bar. */
const GUTTER = '-mr-2.5 overflow-x-hidden [scrollbar-gutter:stable]';

/** What was deleted from the open site. */
export function TrashView() {
    const site = useStore((s) => s.site);
    const connected = useStore((s) => s.status === 'connected');
    const { content, loading, error } = useStore((s) => s.trash);
    useEffect(() => {
        if (connected) void loadTrash();
    }, [connected, site?.id]);

    if (!site || !connected) {
        return <Message title="No hay conexión con el sitio" text="La papelera está en el servidor." />;
    }
    if (error && !content?.entries.length) {
        return (
            <Message title="No se pudo abrir la papelera" text={`${explain(error)} ${error.detail}`}>
                <Button variant="secondary" onClick={loadTrash}>
                    <RefreshCw /> Reintentar
                </Button>
            </Message>
        );
    }
    if (!content) return null;
    if (!content.entries.length) {
        return <Message title="La papelera está vacía" text={`Aquí verás lo que borres de ${site.name}.`} />;
    }
    return <TrashList folder={content.folder} entries={content.entries} busy={loading} />;
}

function Message(props: { title: string; text: string; children?: ReactNode }) {
    return (
        <Empty>
            <EmptyHeader>
                <EmptyTitle>{props.title}</EmptyTitle>
                <EmptyDescription className="wrap-anywhere select-text">{props.text}</EmptyDescription>
            </EmptyHeader>
            {props.children && <EmptyContent>{props.children}</EmptyContent>}
        </Empty>
    );
}

const originalName = ({ path }: Trashed) => baseName(path);

function TrashList({ folder, entries, busy }: { folder: string; entries: Trashed[]; busy: boolean }) {
    const siteId = useStore((s) => s.site!.id!);
    const box = useRef<HTMLDivElement>(null);
    const virtual = useVirtualizer({
        count: entries.length,
        getScrollElement: () => box.current,
        estimateSize: () => ROW,
        overscan: 10,
    });
    const askToDelete = (chosen: Trashed[]) => {
        const names = chosen.map((entry) => entry.name);
        useStore.setState({ question: { kind: 'forever', folder, names, titles: chosen.map(originalName) } });
    };
    return (
        <div className="@container flex min-w-0 flex-1 flex-col">
            <div className="flex h-[53px] shrink-0 items-center gap-3 border-b pr-3 pl-[22px]">
                <h2 className="shrink-0 font-medium">Papelera</h2>
                <span className="min-w-0 flex-1 truncate text-muted-foreground">
                    Está en el servidor y ocupa espacio hasta que la vacíes.
                </span>
                <Button variant="secondary" disabled={busy} onClick={() => askToDelete(entries)}>
                    <Trash2 /> Vaciar
                </Button>
            </div>
            <div className="flex min-h-0 flex-1 flex-col px-2.5">
                <div
                    className={cn(
                        'flex h-9 shrink-0 items-center gap-2.5 overflow-y-hidden px-3 text-[12.5px] font-medium text-muted-foreground',
                        GUTTER
                    )}
                >
                    <span className="flex-1">Nombre</span>
                    <span className={PLACE}>Estaba en</span>
                    <span className={DATE}>Borrado</span>
                    <span className={SIZE}>Tamaño</span>
                    <span className="w-[58px] shrink-0" />
                </div>
                <div ref={box} className={cn('min-h-0 flex-1 overflow-y-auto pb-2', GUTTER)}>
                    <ul className="relative" style={{ height: virtual.getTotalSize() }}>
                        {virtual.getVirtualItems().map(({ index, start }) => {
                            const entry = entries[index];
                            const name = displayName(originalName(entry));
                            const place = displayName(parent(entry.path));
                            return (
                                <li
                                    key={entry.name}
                                    style={{ top: start, height: ROW }}
                                    className="absolute inset-x-0 flex items-center gap-2.5 rounded-lg px-3 text-muted-foreground hover:bg-muted"
                                >
                                    <div className="flex min-w-0 flex-1 items-center gap-2.5">
                                        <FileIcon entry={{ name: originalName(entry), folder: entry.folder }} />
                                        <span className="truncate text-[13.5px] text-foreground" title={name}>
                                            {name}
                                        </span>
                                    </div>
                                    <span className={PLACE} title={place}>
                                        {place}
                                    </span>
                                    <span className={DATE}>{formatDate(entry.deleted)}</span>
                                    <span className={SIZE}>{!entry.folder && formatSize(entry.size)}</span>
                                    <button
                                        type="button"
                                        aria-label={`Restaurar ${name}`}
                                        title="Restaurar"
                                        className={ROW_BUTTON}
                                        onClick={() => void restore(siteId, [entry.name])}
                                    >
                                        <RotateCcw />
                                    </button>
                                    <button
                                        type="button"
                                        aria-label={`Borrar ${name} para siempre`}
                                        title="Borrar para siempre"
                                        className={ROW_BUTTON}
                                        onClick={() => askToDelete([entry])}
                                    >
                                        <Trash2 />
                                    </button>
                                </li>
                            );
                        })}
                    </ul>
                </div>
            </div>
        </div>
    );
}
