import type { Change, Run } from '@stowbay/api';
import { Button } from '@stowbay/ui/button';
import { cn } from 'cn';
import { FileIcon } from '@/shared/components/file-icon';
import { VirtualList } from '@/shared/components/list';
import { Working } from '@/shared/components/working';
import { count, displayName, formatSize, nameOf } from '@/shared/format';
import { inside, parent } from '@/shared/path';
import { explainAll } from '@/shared/problems';
import { useRead } from '@/shared/use-read';
import { askToRestore, readChanges } from '../actions';
import { changesOf } from '../texts';

const KINDS: Record<Change['what'], { name: string; colours: string }> = {
    added: { name: 'Nuevo', colours: 'bg-success/10 text-success' },
    changed: { name: 'Cambió', colours: 'bg-warning/10 text-warning' },
    removed: { name: 'Borrado', colours: 'bg-destructive/10 text-destructive' },
};

/** The files that are different from the copy before. `remote` is the folder that is copied. */
export function Changes({ run, remote }: { run: Run; remote: string }) {
    const { data: changes, error } = useRead(() => readChanges(run.id), [run.id, run.state]);
    if (error) return <p className="flex-1 text-muted-foreground">{explainAll(error)}</p>;
    if (!changes) return <div className="flex-1" />;
    if (run.state === 'running' && !changes.length) return <Working text="Todavía está copiando" />;
    const more = changesOf(run) - changes.length;
    return (
        <>
            <VirtualList rows={changes} height={44} rowKey={({ what, version }) => `${what}${version}`}>
                {(change) => <Row change={change} remote={remote} />}
            </VirtualList>
            {changes.length > 0 && more > 0 && (
                <p className="shrink-0 border-t py-3 text-muted-foreground">
                    y {count(more, 'cambio más', 'cambios más')}
                </p>
            )}
        </>
    );
}

function Row({ change: { what, version, path, size }, remote }: { change: Change; remote: string }) {
    const { name, colours } = KINDS[what];
    const file = nameOf(path);
    const folder = displayName(inside(remote, parent(path)));
    return (
        <div className="flex h-full items-center gap-3 border-t">
            <span
                className={cn(
                    'w-16 shrink-0 rounded-md py-[3px] text-center text-xs leading-[18px] font-medium',
                    colours
                )}
            >
                {name}
            </span>
            <FileIcon entry={{ name: file, folder: false }} className="size-[18px]" />
            {/* What does not fit is the end of the folder: the name is always there. */}
            <span className="flex min-w-0 flex-1 text-[13.5px]" title={displayName(path)}>
                <span className="truncate text-muted-foreground @max-[420px]:hidden">{folder && `${folder}/`}</span>
                <span className="max-w-full shrink-0 truncate font-medium">{file}</span>
            </span>
            <span className="shrink-0 text-muted-foreground tabular-nums">{formatSize(size)}</span>
            <Button
                variant="link"
                size="sm"
                aria-label={`Restaurar ${file}`}
                onClick={() => void askToRestore(file, { kind: 'file', version })}
            >
                Restaurar
            </Button>
        </div>
    );
}
