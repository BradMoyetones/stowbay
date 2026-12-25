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
import { usePicker } from '../use-picker';
import { FileRow, FileTitles } from './file-row';
import { FilesMenu } from './files-menu';

const ROW = 36;

/** What there is in the open folder. */
export function FileList({ entries }: { entries: Entry[] }) {
    const path = useFiles((s) => s.path);
    const selected = useFiles((s) => s.selected);
    const dropping = useFiles((s) => s.dropping);
    const site = useSites((s) => s.site!.id!);
    const arriving = useArriving(site, path);
    const sort = useFiles((s) => s.sort);
    const rows = useMemo(() => sortEntries(entries, sort), [entries, sort]);
    const box = useRef<HTMLDivElement>(null);
    const virtual = useVirtualizer({
        count: rows.length,
        getScrollElement: () => box.current,
        estimateSize: () => ROW,
        overscan: 10,
    });

    const { current, pick, find } = usePicker(rows);

    const onClick = (event: MouseEvent, index: number) =>
        pick(index, { shift: event.shiftKey, toggle: event.ctrlKey || event.metaKey });
    const open = (entry: Entry) => (entry.folder ? visit(join(path, entry.name)) : edit(entry));

    useEffect(() => box.current?.focus(), [path]);
    useEffect(() => {
        if (current >= 0) virtual.scrollToIndex(current);
        else virtual.scrollToOffset(0);
    }, [path, current]);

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
                <FileTitles />
                <ListBody
                    ref={box}
                    id="files"
                    tabIndex={0}
                    aria-label="Usa las flechas para moverte y Entrar para abrir"
                    aria-activedescendant={current >= 0 ? `row-${current}` : undefined}
                    onKeyDown={onKeyDown}
                    onClick={(event) => event.target === event.currentTarget && select(null)}
                    onContextMenu={(event) => event.target === event.currentTarget && select(null)}
                >
                    <div className="relative" style={{ height: virtual.getTotalSize() }}>
                        {virtual.getVirtualItems().map(({ index, start }) => {
                            const entry = rows[index];
                            const folder = entry.folder ? join(path, entry.name) : undefined;
                            const active = selected.has(entry.name);
                            return (
                                <FileRow
                                    key={entry.name}
                                    entry={entry}
                                    progress={arriving[entry.name]}
                                    here={index === current}
                                    receiving={!!folder && dropping === folder}
                                    id={`row-${index}`}
                                    aria-rowindex={index + 2}
                                    aria-selected={active}
                                    data-folder={folder}
                                    style={{ top: start, height: ROW }}
                                    onClick={(event) => onClick(event, index)}
                                    onContextMenu={() => !active && pick(index)}
                                    onDoubleClick={() => void open(entry)}
                                />
                            );
                        })}
                    </div>
                </ListBody>
            </div>
        </FilesMenu>
    );
}
