import { useEffect, useMemo, useRef, type KeyboardEvent, type MouseEvent } from 'react';
import type { Entry } from '@stowbay/api';
import { useVirtualizer } from '@tanstack/react-virtual';
import { cn } from 'cn';
import { ArrowDown, ArrowUp, Link2 } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { askToTrash, edit, selection } from '@/files';
import { displayName, formatDate, formatPermissions, formatSize, sortEntries, type SortKey } from '@/lib/format';
import { join } from '@/lib/path';
import { onShortcuts } from '@/shortcuts';
import { select, useStore, visit } from '@/store';
import { useTransfers } from '@/transfers';
import { FileIcon } from './file-icon';
import { FilesMenu } from './files-menu';
import { Progress } from './transfer-row';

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

/** How much has arrived of what is being uploaded to a folder, from 0 to 100. By name. */
function useArriving(folder: string): Record<string, number> {
    const site = useStore((s) => s.site?.id);
    return useTransfers(
        useShallow(({ transfers }) => {
            const arriving: Record<string, number> = {};
            for (const transfer of transfers) {
                if (transfer.kind !== 'upload' || transfer.site !== site) continue;
                for (const { target, size, done } of transfer.active) {
                    const name = target.slice(target.lastIndexOf('/') + 1);
                    if (target === join(folder, name)) arriving[name] = size ? Math.floor((done / size) * 100) : 0;
                }
            }
            return arriving;
        })
    );
}

export function FileList({ entries }: { entries: Entry[] }) {
    const path = useStore((s) => s.path);
    const selected = useStore((s) => s.selected);
    const currentName = useStore((s) => s.current);
    const dropping = useStore((s) => s.dropping);
    const arriving = useArriving(path);
    /** Where the range that Shift makes longer starts. */
    const anchor = useRef<string | null>(null);
    const sort = useStore((s) => s.sort);
    const rows = useMemo(() => sortEntries(entries, sort), [entries, sort]);
    const box = useRef<HTMLDivElement>(null);
    const typed = useRef({ text: '', at: 0 });
    const virtual = useVirtualizer({
        count: rows.length,
        getScrollElement: () => box.current,
        estimateSize: () => ROW,
        overscan: 10,
    });

    const current = rows.findIndex((entry) => entry.name === currentName);

    /** As in the file manager of the system: Shift takes a range, and Ctrl adds and removes. */
    function pick(index: number, { shift = false, toggle = false } = {}) {
        const entry = rows[Math.max(0, Math.min(index, rows.length - 1))];
        if (!entry) return;
        const { name } = entry;
        if (shift) {
            const from = rows.findIndex((row) => row.name === (anchor.current ?? currentName));
            const to = rows.indexOf(entry);
            const range = from < 0 ? [entry] : rows.slice(Math.min(from, to), Math.max(from, to) + 1);
            useStore.setState({ selected: new Set(range.map((row) => row.name)), current: name });
            return;
        }
        anchor.current = name;
        if (!toggle) return select(name);
        const next = new Set(selected);
        if (!next.delete(name)) next.add(name);
        useStore.setState({ selected: next, current: name });
    }

    const onClick = (event: MouseEvent, index: number) =>
        pick(index, { shift: event.shiftKey, toggle: event.ctrlKey || event.metaKey });
    const open = (entry: Entry) => (entry.folder ? visit(join(path, entry.name)) : edit(entry));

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
        if (index >= 0) pick(index);
    }

    const shortcuts = onShortcuts({
        open: () => rows[current] && open(rows[current]),
        trash: () => askToTrash(selection()),
        rename: () => {
            const [entry, other] = selection();
            if (entry && !other) useStore.setState({ question: { kind: 'rename', entry } });
        },
        selectAll: () => useStore.setState({ selected: new Set(rows.map((entry) => entry.name)) }),
    });
    function onKeyDown(event: KeyboardEvent<HTMLElement>) {
        shortcuts(event);
        if (event.nativeEvent.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
        const page = Math.floor((box.current?.clientHeight ?? 0) / ROW) - 1;
        const shift = event.shiftKey;
        const moves: Record<string, () => unknown> = {
            ArrowDown: () => pick(current + 1, { shift }),
            ArrowUp: () => pick(current - 1, { shift }),
            PageDown: () => pick(current + page, { shift }),
            PageUp: () => pick(current - page, { shift }),
            Home: () => pick(0, { shift }),
            End: () => pick(rows.length - 1, { shift }),
        };
        if (moves[event.key]) moves[event.key]();
        else if (event.key.length === 1) find(event.key);
        else return;
        event.preventDefault();
    }

    return (
        <FilesMenu>
            <div
                className="@container flex h-full min-w-0 flex-col px-2.5"
                role="grid"
                aria-multiselectable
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
                                    onClick={() =>
                                        useStore.setState({ sort: { key, descending: active && !sort.descending } })
                                    }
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
                    id="files"
                    tabIndex={0}
                    aria-label="Usa las flechas para moverte y Entrar para abrir"
                    aria-activedescendant={current >= 0 ? `row-${current}` : undefined}
                    onKeyDown={onKeyDown}
                    onClick={(event) => event.target === event.currentTarget && select(null)}
                    onContextMenu={(event) => event.target === event.currentTarget && select(null)}
                    className={cn('min-h-0 flex-1 overflow-y-auto pb-2 outline-none', GUTTER)}
                >
                    <div className="relative" style={{ height: virtual.getTotalSize() }}>
                        {virtual.getVirtualItems().map(({ index, start }) => {
                            const entry = rows[index];
                            const active = selected.has(entry.name);
                            const progress = arriving[entry.name];
                            return (
                                <div
                                    key={entry.name}
                                    id={`row-${index}`}
                                    role="row"
                                    aria-rowindex={index + 2}
                                    aria-selected={active}
                                    data-folder={entry.folder ? join(path, entry.name) : undefined}
                                    style={{ top: start, height: ROW }}
                                    className={cn(
                                        'absolute inset-x-0 flex items-center rounded-lg px-3',
                                        active ? 'bg-accent' : 'hover:bg-muted',
                                        index === current && !active && 'ring-1 ring-ring/50 ring-inset',
                                        entry.folder &&
                                            dropping === join(path, entry.name) &&
                                            'bg-accent ring-2 ring-primary ring-inset'
                                    )}
                                    onClick={(event) => onClick(event, index)}
                                    onContextMenu={() => !active && pick(index)}
                                    onDoubleClick={() => void open(entry)}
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
                                        {progress !== undefined && (
                                            <span className="ml-2 flex max-w-[200px] min-w-20 flex-1 items-center gap-2.5 text-xs font-medium text-primary tabular-nums">
                                                <Progress value={progress} className="flex-1" />
                                                {progress} %
                                            </span>
                                        )}
                                    </div>
                                    <div role="gridcell" className={cn(CELL, 'w-[90px]')}>
                                        {entry.kind === 'file' && formatSize(entry.size)}
                                    </div>
                                    <div role="gridcell" className={cn(CELL, 'w-[140px]', IF_FITS.modified)}>
                                        {progress === undefined ? formatDate(entry.modified) : 'subiendo'}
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
        </FilesMenu>
    );
}
