import type { BackupOverview, Run } from '@stowbay/api';
import { Button } from '@stowbay/ui/button';
import { ArchiveRestore, FolderOpen } from 'lucide-react';
import { count, formatMoment } from '@/shared/format';
import { askToRestore } from '../actions';
import { ask, useBackups } from '../store';
import { changesOf, describeChanges } from '../texts';
import { DatabaseCard, FolderCard } from './cards';
import { Changes } from './changes';

/** What each button does is still in its title. */
const WIDE = '@max-[520px]:sr-only';

/** What a copy brought, and what can be brought back from it. */
export function RunDetails(props: { overview: BackupOverview; run: Run; isFirst: boolean; browse: () => void }) {
    const { overview, run, isFirst, browse } = props;
    const plan = overview.plan!;
    const running = useBackups((s) => s.progress[plan.site]?.run === run.id);
    const title = formatMoment(run.started);
    const changes = changesOf(run);
    const text = describeChanges(run, isFirst);
    return (
        <div className="@container flex h-full flex-col px-5 pt-4 pb-4">
            <div className="flex shrink-0 items-center gap-2.5 pb-3">
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <h2 className="truncate text-base leading-5 font-semibold">{title}</h2>
                    <p className="truncate text-muted-foreground">
                        {isFirst || !changes
                            ? text[0].toUpperCase() + text.slice(1)
                            : `${count(changes, 'cambio', 'cambios')} frente a la copia anterior`}
                    </p>
                </div>
                <Button variant="secondary" disabled={running} title="Ver todos los archivos" onClick={browse}>
                    <FolderOpen /> <span className={WIDE}>Ver todos los archivos</span>
                </Button>
                <Button
                    variant="secondary"
                    disabled={running}
                    title="Restaurar todo"
                    onClick={() =>
                        void askToRestore(`todo como en la copia de ${title.toLowerCase()}`, {
                            kind: 'folder',
                            run: run.id,
                            path: plan.remote,
                        })
                    }
                >
                    <ArchiveRestore /> <span className={WIDE}>Restaurar todo</span>
                </Button>
            </div>
            <Changes run={run} remote={plan.remote} />
            {run.failed + run.skipped > 0 && (
                <Button
                    variant="link"
                    size="sm"
                    className="mb-2 self-start px-0"
                    onClick={() => ask({ kind: 'leftOut', run })}
                >
                    {run.failed
                        ? `${count(run.failed, 'archivo no se pudo', 'archivos no se pudieron')} copiar`
                        : 'Lo que no se copia a propósito'}
                </Button>
            )}
            <DatabaseCard dump={overview.dump} />
            <FolderCard overview={overview} />
        </div>
    );
}
