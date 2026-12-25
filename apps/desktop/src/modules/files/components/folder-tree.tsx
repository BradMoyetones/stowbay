import { useEffect, useRef, useState } from 'react';
import { hotkeysCoreFeature, syncDataLoaderFeature, type ItemInstance } from '@headless-tree/core';
import { useTree } from '@headless-tree/react';
import type { Entry } from '@stowbay/api';
import { useVirtualizer } from '@tanstack/react-virtual';
import { cn } from 'cn';
import { ChevronRight, Link2 } from 'lucide-react';
import { useSites } from '@/modules/sites/store';
import { FileIcon } from '@/shared/components/file-icon';
import { displayName } from '@/shared/format';
import { ancestors, baseName, join, parent } from '@/shared/path';
import { sortEntries } from '../sort';
import { loadFolder, useFiles, visit, type FolderState } from '../store';

const ROW = 29;
/** With the 2 px between rows of the design. */
const STEP = 31;

interface Node {
    name: string;
    /** Where it leads, if it is a link. Links do not open here: a link to a folder above would never end. */
    target: string | null;
}

const isFolder = (entry: Entry) => entry.folder;
const findEntry = (folders: Record<string, FolderState>, path: string) =>
    folders[parent(path)]?.folder?.entries.find((entry) => entry.name === baseName(path));

export function FolderTree() {
    const folders = useFiles((s) => s.folders);
    const path = useFiles((s) => s.path);
    const siteName = useSites((s) => s.site!.name);
    const [expandedItems, setExpandedItems] = useState<string[]>(['/']);
    const box = useRef<HTMLDivElement>(null);

    const tree = useTree<Node>({
        rootItemId: 'root',
        state: { expandedItems },
        setExpandedItems,
        getItemName: (item) => item.getItemData().name,
        isItemFolder: (item) => item.getItemData().target === null,
        dataLoader: {
            getItem: (id) => ({
                name: id === '/' ? siteName : baseName(id),
                target: findEntry(folders, id)?.target ?? null,
            }),
            getChildren: (id) => {
                if (id === 'root') return ['/'];
                const entries = folders[id]?.folder?.entries.filter(isFolder) ?? [];
                return sortEntries(entries, { key: 'name', descending: false }).map((entry) => join(id, entry.name));
            },
        },
        scrollToItem: (item) => virtual.scrollToIndex(item.getItemMeta().index),
        features: [syncDataLoaderFeature, hotkeysCoreFeature],
    });

    // The open folder is always in sight.
    useEffect(() => {
        setExpandedItems((open) => [...new Set([...open, ...ancestors(path)])]);
    }, [path]);
    useEffect(() => {
        for (const id of expandedItems) if (!useFiles.getState().folders[id]) void loadFolder(id);
    }, [expandedItems]);
    useEffect(() => tree.rebuildTree(), [folders, expandedItems, siteName]);

    const items = tree.getItems();
    const virtual = useVirtualizer({
        count: items.length,
        getScrollElement: () => box.current,
        estimateSize: () => STEP,
        overscan: 10,
    });
    const here = items.findIndex((item) => item.getId() === path);
    useEffect(() => {
        if (here >= 0) virtual.scrollToIndex(here);
    }, [here]);

    return (
        <div ref={box} className="min-h-0 flex-1 overflow-y-auto">
            <div
                {...tree.getContainerProps('Carpetas')}
                className="relative"
                style={{ height: virtual.getTotalSize() }}
            >
                {virtual.getVirtualItems().map(({ index, start }) => {
                    const item = items[index];
                    return <Row key={item.getId()} item={item} top={start} here={index === here} />;
                })}
            </div>
        </div>
    );
}

function Row({ item, top, here }: { item: ItemInstance<Node>; top: number; here: boolean }) {
    const { name, target } = item.getItemData();
    const path = item.getId();
    const known = useFiles((s) => s.folders[path]);
    const empty = known?.folder && !known.folder.entries.some(isFolder);
    return (
        <div
            {...item.getProps()}
            onClick={() => {
                item.setFocused();
                item.expand();
                visit(path);
            }}
            onKeyDown={(event) => event.key === 'Enter' && visit(path)}
            aria-current={here || undefined}
            style={{ top, height: ROW, paddingLeft: 8 + item.getItemMeta().level * 15 }}
            className={cn(
                'absolute inset-x-0 flex cursor-pointer items-center gap-1.5 rounded-md pr-2 outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring/50 focus-visible:ring-inset',
                here ? 'bg-secondary font-medium text-foreground' : 'text-sidebar-foreground hover:bg-muted'
            )}
        >
            {target === null && !empty ? (
                <ChevronRight
                    className={cn('size-3.5 shrink-0', item.isExpanded() && 'rotate-90')}
                    onClick={(event) => {
                        event.stopPropagation();
                        if (item.isExpanded()) item.collapse();
                        else item.expand();
                    }}
                />
            ) : (
                <span className="w-3.5 shrink-0" />
            )}
            <FileIcon entry={{ name: path === '/' ? 'base' : name, folder: true }} className="size-[17px]" />
            <span className={cn('truncate', known?.error && 'text-destructive')}>{displayName(name)}</span>
            {target !== null && (
                <span className="ml-auto flex min-w-0 items-center gap-1 pl-2 text-[11.5px]">
                    <Link2 className="size-[13px] shrink-0" />
                    <span className="truncate">{displayName(target)}</span>
                </span>
            )}
        </div>
    );
}
