import { useState } from 'react';
import type { BackupOverview, Run } from '@stowbay/api';
import { Button } from '@stowbay/ui/button';
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from '@stowbay/ui/resizable';
import { ArchiveRestore, RefreshCw } from 'lucide-react';
import { useSites } from '@/modules/sites/store';
import { Message } from '@/shared/components/message';
import { explainAll } from '@/shared/problems';
import { ask, loadBackups, useBackups } from '../store';
import { BackupFiles } from './backup-files';
import { Header } from './header';
import { RunDetails } from './run-details';
import { RunList } from './run-list';

/** The backups of the open site: what each one brought, and how to get it back. */
export function BackupsView() {
    const site = useSites((s) => s.site);
    const connected = useSites((s) => s.status === 'connected');
    const overview = useBackups((s) => s.overview);
    const problem = useBackups((s) => s.problem);

    if (!site) return <Message title="Todavía no hay copias" text="Aquí verás las copias de tus sitios." />;
    if (problem) {
        return (
            <Message title="No se pudieron abrir las copias" text={explainAll(problem)}>
                <Button variant="secondary" onClick={() => void loadBackups()}>
                    <RefreshCw /> Reintentar
                </Button>
            </Message>
        );
    }
    if (!overview) return null;
    if (!overview.plan) {
        return (
            <Message
                title={`${site.name} no tiene copias de seguridad`}
                text="Stowbay puede bajar sus archivos a este equipo cada día. Después de la primera vez solo trae lo que cambió, y puedes volver a cualquier día de los últimos 30."
            >
                <Button disabled={!connected} onClick={() => ask({ kind: 'plan' })}>
                    <ArchiveRestore /> Preparar las copias
                </Button>
            </Message>
        );
    }
    return <Backups key={site.id} overview={overview} />;
}

function Backups({ overview }: { overview: BackupOverview }) {
    const { runs } = overview;
    const [chosen, choose] = useState<number | null>(null);
    const [browsing, browse] = useState<Run | null>(null);
    // A copy that is too old goes away.
    const run = runs.find(({ id }) => id === chosen) ?? runs[0];
    if (browsing) return <BackupFiles run={browsing} plan={overview.plan!} close={() => browse(null)} />;
    return (
        <div className="flex min-w-0 flex-1 flex-col">
            <Header overview={overview} />
            {run && (
                <ResizablePanelGroup className="min-h-0 flex-1">
                    <ResizablePanel
                        defaultSize={400}
                        minSize={220}
                        maxSize={480}
                        groupResizeBehavior="preserve-pixel-size"
                    >
                        <RunList runs={runs} chosen={run.id} choose={choose} />
                    </ResizablePanel>
                    <ResizableHandle />
                    <ResizablePanel minSize={360}>
                        <RunDetails
                            overview={overview}
                            run={run}
                            isFirst={run === runs.at(-1)}
                            browse={() => browse(run)}
                        />
                    </ResizablePanel>
                </ResizablePanelGroup>
            )}
        </div>
    );
}
