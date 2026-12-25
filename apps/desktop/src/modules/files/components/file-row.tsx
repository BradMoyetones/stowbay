import type { ComponentProps } from 'react';
import type { Entry } from '@stowbay/api';
import { cn } from 'cn';
import { ArrowDown, ArrowUp, Link2 } from 'lucide-react';
import { FileIcon } from '@/shared/components/file-icon';
import { ListTitles } from '@/shared/components/list';
import { Progress } from '@/shared/components/progress';
import { displayName, formatDate, formatPermissions, formatSize } from '@/shared/format';
import type { SortKey } from '../sort';
import { sortBy, useFiles } from '../store';

const TITLES: Record<SortKey, string> = {
    name: 'Nombre',
    size: 'Tamaño',
    modified: 'Modificado',
    permissions: 'Permisos',
};
/** In a narrow list the name comes first: the details panel has the rest. */
const WIDTHS: Record<SortKey, string> = {
    name: 'min-w-0 flex-1',
    size: 'w-[90px]',
    modified: 'w-[140px] @max-[460px]:hidden',
    permissions: 'w-[90px] @max-[550px]:hidden',
};
const CELL = 'shrink-0 text-right text-muted-foreground tabular-nums';

/** The names of the columns, that also sort by them. */
export function FileTitles() {
    const sort = useFiles((s) => s.sort);
    const Arrow = sort.descending ? ArrowDown : ArrowUp;
    return (
        <ListTitles role="row">
            {(Object.keys(TITLES) as SortKey[]).map((key) => {
                const active = sort.key === key;
                return (
                    <div
                        key={key}
                        role="columnheader"
                        aria-sort={active ? (sort.descending ? 'descending' : 'ascending') : undefined}
                        className={cn('flex shrink-0', key !== 'name' && 'justify-end', WIDTHS[key])}
                    >
                        <button
                            type="button"
                            className="flex items-center gap-1 rounded-sm outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50"
                            onClick={() => sortBy(key)}
                        >
                            {TITLES[key]}
                            {active && (key !== 'name' || sort.descending) && <Arrow className="size-3" />}
                        </button>
                    </div>
                );
            })}
        </ListTitles>
    );
}

export interface FileProps extends ComponentProps<'div'> {
    entry: Entry;
    /** From 0 to 100, while it is being uploaded. */
    progress?: number;
    /** The keyboard is on it. */
    here: boolean;
    /** It is a folder that would receive what is being dragged. */
    receiving: boolean;
}

/** How it stands out, in the list and in the grid. */
export const look = ({ active, here, receiving }: { active?: boolean; here: boolean; receiving: boolean }) =>
    cn(
        active ? 'bg-accent' : 'hover:bg-muted',
        here && !active && 'ring-1 ring-ring/50 ring-inset',
        receiving && 'bg-accent ring-2 ring-primary ring-inset'
    );

/** A file or a folder. It only shows it: what is done with it comes from outside. */
export function FileRow({ entry, progress, here, receiving, ...props }: FileProps) {
    const active = !!props['aria-selected'];
    return (
        <div
            role="row"
            className={cn('absolute flex items-center rounded-lg px-3', look({ active, here, receiving }))}
            {...props}
        >
            <div role="gridcell" className={cn('flex items-center gap-2.5', WIDTHS.name)}>
                <FileIcon entry={entry} />
                <span className={cn('truncate text-[13.5px]', active && 'font-medium')}>{displayName(entry.name)}</span>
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
            <div role="gridcell" className={cn(CELL, WIDTHS.size)}>
                {entry.kind === 'file' && formatSize(entry.size)}
            </div>
            <div role="gridcell" className={cn(CELL, WIDTHS.modified)}>
                {progress === undefined ? formatDate(entry.modified) : 'subiendo'}
            </div>
            <div role="gridcell" className={cn(CELL, WIDTHS.permissions)}>
                {entry.permissions !== null && formatPermissions(entry.permissions)}
            </div>
        </div>
    );
}
