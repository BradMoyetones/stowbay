import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import type { Entry } from '@stowbay/api';
import { useVirtualizer } from '@tanstack/react-virtual';
import { cn } from 'cn';
import { ArrowDown, ArrowUp, Link2 } from 'lucide-react';
import {
    displayName,
    formatDate,
    formatPermissions,
    formatSize,
    sortEntries,
    type Sort,
    type SortKey,
} from '@/lib/format';
import { join } from '@/lib/path';
import { useStore, visit } from '@/store';
import { FileIcon } from './file-icon';

const ROW = 36;
/** In a narrow list the name comes first: the details panel has the rest. */
const IF_FITS = { modified: '@max-[460px]:hidden', permissions: '@max-[550px]:hidden' };
const COLUMNS: { key: SortKey; title: string; className: string }[] = [
    { key: 'name', title: 'Nombre', className: 'flex-1' },
    { key: 'size', title: 'Tamaño', className: 'w-[90px] justify-end' },
    { key: 'modified', title: 'Modificado', className: cn('w-[140px] justify-end', IF_FITS.modified) },
    { key: 'permissions', title: 'Permisos', className: cn('w-[90px] justify-end', IF_FITS.permissions) },
];
/** The titles leave the same room as the rows for the scroll bar, so the columns line up with it or without it. */
const GUTTER = '-mr-2.5 overflow-x-hidden [scrollbar-gutter:stable]';
const CELL = 'shrink-0 text-right text-muted-foreground tabular-nums';

export function FileList({ entries }: { entries: Entry[] }) {
    const path = useStore((s) => s.path);
    const selected = useStore((s) => s.selected);
    const [sort, setSort] = useState<Sort>({ key: 'name', descending: false });
    const rows = useMemo(() => sortEntries(entries, sort), [entries, sort]);
    const box = useRef<HTMLDivElement>(null);
    const typed = useRef({ text: '', at: 0 });
    const virtual = useVirtualizer({
        count: rows.length,
        getScrollElement: () => box.current,
        estimateSize: () => ROW,
        overscan: 10,
    });

    const current = rows.findIndex((entry) => entry.name === selected);
    const select = (index: number) => {
        const entry = rows[Math.max(0, Math.min(index, rows.length - 1))];
        if (entry) useStore.setState({ selected: entry.name });
    };
    const open = (entry: Entry) => entry.folder && visit(join(path, entry.name));

    useEffect(() => box.current?.focus(), [path]);
    useEffect(() => {
        if (current >= 0) virtual.scrollToIndex(current);
        else virtual.scrollToOffset(0);
    }, [path, current]);

    /** Typing goes to the first name that starts like that. */
    function find(key: string) {
        const now = Date.now();
        typed.current = { text: (now - typed.current.at < 800 ? typed.current.text : '') + key.toLowerCase(), at: now };
        const index = rows.findIndex((entry) => entry.name.toLowerCase().startsWith(typed.current.text));
        if (index >= 0) select(index);
    }

    function onKeyDown(event: KeyboardEvent) {
        if (event.ctrlKey || event.altKey || event.metaKey) return;
        const page = Math.floor((box.current?.clientHeight ?? 0) / ROW) - 1;
        const moves: Record<string, () => unknown> = {
            ArrowDown: () => select(current + 1),
            ArrowUp: () => select(current - 1),
            PageDown: () => select(current + page),
            PageUp: () => select(current - page),
            Home: () => select(0),
            End: () => select(rows.length - 1),
            Enter: () => rows[current] && open(rows[current]),
        };
        if (moves[event.key]) moves[event.key]();
        else if (event.key.length === 1) find(event.key);
        else return;
        event.preventDefault();
    }

    return (
        <div
            className="@container flex h-full min-w-0 flex-col px-2.5"
            role="grid"
            aria-label="Archivos"
            aria-rowcount={rows.length + 1}
        >
            <div
                role="row"
                className={cn(
                    'flex h-9 shrink-0 items-center overflow-y-hidden px-3 text-[12.5px] font-medium text-muted-foreground',
                    GUTTER
                )}
            >
                {COLUMNS.map(({ key, title, className }) => {
                    const active = sort.key === key;
                    const Arrow = sort.descending ? ArrowDown : ArrowUp;
                    return (
                        <div
                            key={key}
                            role="columnheader"
                            aria-sort={active ? (sort.descending ? 'descending' : 'ascending') : undefined}
                            className={cn('flex shrink-0', className)}
                        >
                            <button
                                type="button"
                                className="flex items-center gap-1 rounded-sm outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50"
                                onClick={() => setSort({ key, descending: active && !sort.descending })}
                            >
                                {title}
                                {active && (key !== 'name' || sort.descending) && <Arrow className="size-3" />}
                            </button>
                        </div>
                    );
                })}
            </div>
            <div
                ref={box}
                tabIndex={0}
                aria-label="Usa las flechas para moverte y Entrar para abrir"
                aria-activedescendant={current >= 0 ? `row-${current}` : undefined}
                onKeyDown={onKeyDown}
                onClick={(event) => event.target === event.currentTarget && useStore.setState({ selected: null })}
                className={cn('min-h-0 flex-1 overflow-y-auto pb-2 outline-none', GUTTER)}
            >
                <div className="relative" style={{ height: virtual.getTotalSize() }}>
                    {virtual.getVirtualItems().map(({ index, start }) => {
                        const entry = rows[index];
                        const active = index === current;
                        return (
                            <div
                                key={entry.name}
                                id={`row-${index}`}
                                role="row"
                                aria-rowindex={index + 2}
                                aria-selected={active}
                                style={{ top: start, height: ROW }}
                                className={cn(
                                    'absolute inset-x-0 flex items-center rounded-lg px-3',
                                    active ? 'bg-accent' : 'hover:bg-muted'
                                )}
                                onClick={() => useStore.setState({ selected: entry.name })}
                                onDoubleClick={() => open(entry)}
                            >
                                <div role="gridcell" className="flex min-w-0 flex-1 items-center gap-2.5">
                                    <FileIcon entry={entry} />
                                    <span className={cn('truncate text-[13.5px]', active && 'font-medium')}>
                                        {displayName(entry.name)}
                                    </span>
                                    {entry.target !== null && (
                                        <span className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
                                            <Link2 className="size-[13px] shrink-0" />
                                            <span className="truncate">{displayName(entry.target)}</span>
                                        </span>
                                    )}
                                </div>
                                <div role="gridcell" className={cn(CELL, 'w-[90px]')}>
                                    {entry.kind === 'file' && formatSize(entry.size)}
                                </div>
                                <div role="gridcell" className={cn(CELL, 'w-[140px]', IF_FITS.modified)}>
                                    {formatDate(entry.modified)}
                                </div>
                                <div role="gridcell" className={cn(CELL, 'w-[90px]', IF_FITS.permissions)}>
                                    {entry.permissions !== null && formatPermissions(entry.permissions)}
                                </div>
                            </div>
                        );
                    })}
                </div>
            </div>
        </div>
    );
}
