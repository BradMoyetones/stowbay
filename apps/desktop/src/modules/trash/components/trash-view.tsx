import { useEffect, useRef } from 'react';
import type { Trashed } from '@stowbay/api';
import { Button } from '@stowbay/ui/button';
import { useVirtualizer } from '@tanstack/react-virtual';
import { RefreshCw, RotateCcw, Trash2 } from 'lucide-react';
import { useSites } from '@/modules/sites/store';
import { FileIcon } from '@/shared/components/file-icon';
import { IconButton } from '@/shared/components/icon-button';
import { ListBody, ListTitles } from '@/shared/components/list';
import { Message } from '@/shared/components/message';
import { ViewHeader } from '@/shared/components/view-header';
import { displayName, formatDate, formatSize } from '@/shared/format';
import { baseName, parent } from '@/shared/path';
import { explainAll } from '@/shared/problems';
import { ask, loadTrash, restore, useTrash } from '../store';

/** What was deleted from the open site. */
export function TrashView() {
    const site = useSites((s) => s.site);
    const connected = useSites((s) => s.status === 'connected');
    const { content, loading, error } = useTrash();
    useEffect(() => {
        if (connected) void loadTrash();
    }, [connected, site?.id]);

    if (!site || !connected) {
        return <Message title="No hay conexión con el sitio" text="La papelera está en el servidor." />;
    }
    if (error && !content?.entries.length) {
        return (
            <Message title="No se pudo abrir la papelera" text={explainAll(error)}>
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

const ROW = 36;
const PLACE = 'w-[35%] truncate @max-[560px]:hidden';
const DATE = 'w-[130px] text-right tabular-nums @max-[700px]:hidden';
const SIZE = 'w-[80px] text-right tabular-nums';

const originalName = ({ path }: Trashed) => baseName(path);

function TrashList({ folder, entries, busy }: { folder: string; entries: Trashed[]; busy: boolean }) {
    const site = useSites((s) => s.site!.id!);
    const box = useRef<HTMLDivElement>(null);
    const virtual = useVirtualizer({
        count: entries.length,
        getScrollElement: () => box.current,
        estimateSize: () => ROW,
        overscan: 10,
    });
    const askToDelete = (chosen: Trashed[]) => {
        const names = chosen.map((entry) => entry.name);
        ask({ kind: 'forever', folder, names, titles: chosen.map(originalName) });
    };
    return (
        <div className="@container flex min-w-0 flex-1 flex-col">
            <ViewHeader className="gap-3 pl-[22px]">
                <h2 className="shrink-0 font-medium">Papelera</h2>
                <span className="min-w-0 flex-1 truncate text-muted-foreground">
                    Está en el servidor y ocupa espacio hasta que la vacíes.
                </span>
                <Button variant="secondary" disabled={busy} onClick={() => askToDelete(entries)}>
                    <Trash2 /> Vaciar
                </Button>
            </ViewHeader>
            <div className="flex min-h-0 flex-1 flex-col px-2.5">
                <ListTitles className="gap-2.5">
                    <span className="flex-1">Nombre</span>
                    <span className={PLACE}>Estaba en</span>
                    <span className={DATE}>Borrado</span>
                    <span className={SIZE}>Tamaño</span>
                    <span className="w-[58px] shrink-0" />
                </ListTitles>
                <ListBody ref={box}>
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
                                    <IconButton
                                        size="icon-xs"
                                        label={`Restaurar ${name}`}
                                        onClick={() => void restore(site, [entry.name])}
                                    >
                                        <RotateCcw />
                                    </IconButton>
                                    <IconButton
                                        size="icon-xs"
                                        label={`Borrar ${name} para siempre`}
                                        onClick={() => askToDelete([entry])}
                                    >
                                        <Trash2 />
                                    </IconButton>
                                </li>
                            );
                        })}
                    </ul>
                </ListBody>
            </div>
        </div>
    );
}
