import { useEffect, useMemo, useRef, type KeyboardEvent, type MouseEvent } from 'react';
import type { Entry } from '@stowbay/api';
import { useVirtualizer } from '@tanstack/react-virtual';
import { useSites } from '@/modules/sites/store';
import { useArriving } from '@/modules/transfers/use-arriving';
import { askToTrash } from '@/modules/trash/store';
import { ListBody } from '@/shared/components/list';
import { join } from '@/shared/path';
import { onShortcuts } from '@/shared/shortcuts';
import { edit } from '../actions';
import { sortEntries } from '../sort';
import { ask, select, selection, selectMany, useFiles, visit } from '../store';
import { useColumns } from '../use-columns';
import { usePicker } from '../use-picker';
import { FileCard } from './file-card';
import { FileRow, FileTitles } from './file-row';
import { FilesMenu } from './files-menu';

const ROW = 36;
/** At least this wide: they share what is left. */
const CARD = { width: 124, height: 112 };

/** What there is in the open folder, as a list or as a grid. A list is a grid of one column. */
export function FileList({ entries }: { entries: Entry[] }) {
    const path = useFiles((s) => s.path);
    const selected = useFiles((s) => s.selected);
    const dropping = useFiles((s) => s.dropping);
    const site = useSites((s) => s.site!.id!);
    const arriving = useArriving(site, path);
    const sort = useFiles((s) => s.sort);
    const rows = useMemo(() => sortEntries(entries, sort), [entries, sort]);
    const box = useRef<HTMLDivElement>(null);
    const grid = useFiles((s) => s.view === 'grid');
    const columns = useColumns(box, grid ? CARD.width : Infinity);
    const height = grid ? CARD.height : ROW;
    const Item = grid ? FileCard : FileRow;
    const virtual = useVirtualizer({
        count: Math.ceil(rows.length / columns),
        getScrollElement: () => box.current,
        estimateSize: () => height,
        overscan: grid ? 3 : 10,
        paddingStart: grid ? 8 : 0,
    });

    const { current, pick, find } = usePicker(rows);

    const onClick = (event: MouseEvent, index: number) =>
        pick(index, { shift: event.shiftKey, toggle: event.ctrlKey || event.metaKey });
    /** Between the files, or after the last one. */
    const onNothing = (event: MouseEvent) => !(event.target as Element).closest('[role=row]') && select(null);
    const open = (entry: Entry) => (entry.folder ? visit(join(path, entry.name)) : edit(entry));

    useEffect(() => box.current?.focus(), [path]);
    useEffect(() => {
        virtual.measure();
    }, [height]);
    useEffect(() => {
        if (current >= 0) virtual.scrollToIndex(Math.floor(current / columns));
        else virtual.scrollToOffset(0);
    }, [path, current, columns, height]);

    const shortcuts = onShortcuts({
        open: () => rows[current] && open(rows[current]),
        trash: () => askToTrash(selection()),
        rename: () => {
            const [entry, other] = selection();
            if (entry && !other) ask({ kind: 'rename', entry });
        },
        selectAll: () => selectMany(rows.map((entry) => entry.name)),
    });
    function onKeyDown(event: KeyboardEvent<HTMLElement>) {
        shortcuts(event);
        if (event.nativeEvent.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
        const page = columns * Math.max(1, Math.floor((box.current?.clientHeight ?? 0) / height) - 1);
        const moves: Record<string, number> = {
            ArrowDown: columns,
            ArrowUp: -columns,
            ...(grid && { ArrowRight: 1, ArrowLeft: -1 }),
            PageDown: page,
            PageUp: -page,
            Home: -rows.length,
            End: rows.length,
        };
        const by = moves[event.key];
        // With nothing selected yet, any of them goes to the first one.
        if (by) pick(current < 0 && event.key !== 'End' ? 0 : current + by, { shift: event.shiftKey });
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
                aria-rowcount={rows.length + (grid ? 0 : 1)}
            >
                {!grid && <FileTitles />}
                <ListBody
                    ref={box}
                    id="files"
                    tabIndex={0}
                    aria-label="Usa las flechas para moverte y Entrar para abrir"
                    aria-activedescendant={current >= 0 ? `row-${current}` : undefined}
                    onKeyDown={onKeyDown}
                    onClick={onNothing}
                    onContextMenu={onNothing}
                >
                    <div className="relative" style={{ height: virtual.getTotalSize() }}>
                        {virtual.getVirtualItems().map(({ index: line, start }) =>
                            rows.slice(line * columns, (line + 1) * columns).map((entry, column) => {
                                const index = line * columns + column;
                                const folder = entry.folder ? join(path, entry.name) : undefined;
                                const active = selected.has(entry.name);
                                return (
                                    <Item
                                        key={entry.name}
                                        entry={entry}
                                        progress={arriving[entry.name]}
                                        here={index === current}
                                        receiving={!!folder && dropping === folder}
                                        id={`row-${index}`}
                                        aria-rowindex={index + (grid ? 1 : 2)}
                                        aria-selected={active}
                                        data-folder={folder}
                                        style={{
                                            top: start,
                                            height,
                                            left: `${(column / columns) * 100}%`,
                                            width: `${100 / columns}%`,
                                        }}
                                        onClick={(event) => onClick(event, index)}
                                        onContextMenu={() => !active && pick(index)}
                                        onDoubleClick={() => void open(entry)}
                                    />
                                );
                            })
                        )}
                    </div>
                </ListBody>
            </div>
        </FilesMenu>
    );
}
