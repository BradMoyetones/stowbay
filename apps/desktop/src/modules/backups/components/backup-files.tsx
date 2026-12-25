import { useState } from 'react';
import type { BackupFile, Plan, Run } from '@stowbay/api';
import { Button } from '@stowbay/ui/button';
import { ArchiveRestore, ArrowLeft, RotateCcw } from 'lucide-react';
import { useSites } from '@/modules/sites/store';
import { Crumbs } from '@/shared/components/crumbs';
import { FileIcon } from '@/shared/components/file-icon';
import { IconButton } from '@/shared/components/icon-button';
import { ListTitles, VirtualList } from '@/shared/components/list';
import { Message } from '@/shared/components/message';
import { ViewHeader } from '@/shared/components/view-header';
import { formatDate, formatMoment, formatSize, nameOf } from '@/shared/format';
import { inside, join } from '@/shared/path';
import { explainAll } from '@/shared/problems';
import { useRead } from '@/shared/use-read';
import { askToRestore, readFolder } from '../actions';

const DATE = 'w-[130px] shrink-0 text-right tabular-nums @max-[560px]:hidden';
const SIZE = 'w-[80px] shrink-0 text-right tabular-nums';

/** All that there was on the server when a copy was made. */
export function BackupFiles({ run, plan, close }: { run: Run; plan: Plan; close: () => void }) {
    const site = useSites((s) => s.site!.name);
    const [path, visit] = useState(plan.remote);
    const { data: files, error } = useRead(() => readFolder(run.id, path), [run.id, path]);
    const name = nameOf(path) || site;
    return (
        <div className="@container flex min-w-0 flex-1 flex-col">
            <ViewHeader className="gap-3">
                <IconButton label="Volver a las copias" onClick={close}>
                    <ArrowLeft />
                </IconButton>
                <span className="shrink-0 font-medium">{formatMoment(run.started)}</span>
                {/* As if the folder that is copied were the whole server: there is nothing above it. */}
                <Crumbs
                    root={nameOf(plan.remote) || site}
                    path={`/${inside(plan.remote, path)}`}
                    onVisit={(folder) => visit(folder === '/' ? plan.remote : join(plan.remote, folder.slice(1)))}
                />
                <Button
                    variant="secondary"
                    disabled={!files?.length}
                    onClick={() => void askToRestore(name, { kind: 'folder', run: run.id, path })}
                >
                    <ArchiveRestore /> Restaurar esta carpeta
                </Button>
            </ViewHeader>
            {error && <Message title="No se pudo abrir la carpeta" text={explainAll(error)} />}
            {files?.length === 0 && <Message title="Esta carpeta estaba vacía" text="La copia la guardó así." />}
            {!!files?.length && (
                <div className="flex min-h-0 flex-1 flex-col px-2.5">
                    <ListTitles className="gap-2.5">
                        <span className="flex-1">Nombre</span>
                        <span className={DATE}>Modificado</span>
                        <span className={SIZE}>Tamaño</span>
                        <span className="w-6 shrink-0" />
                    </ListTitles>
                    <VirtualList rows={files} height={36} rowKey={(file) => file.id}>
                        {(file) => <Row file={file} run={run} visit={visit} />}
                    </VirtualList>
                </div>
            )}
        </div>
    );
}

function Row({ file, run, visit }: { file: BackupFile; run: Run; visit: (path: string) => void }) {
    const { id, path, kind, size, modified } = file;
    const name = nameOf(path);
    const folder = kind === 'folder';
    const label = <span className="truncate text-[13.5px] text-foreground">{name}</span>;
    return (
        <div className="flex h-full items-center gap-2.5 rounded-lg px-3 text-muted-foreground hover:bg-muted">
            <FileIcon entry={{ name, folder }} />
            {folder ? (
                <button
                    type="button"
                    title={name}
                    onClick={() => visit(path)}
                    className="flex h-full min-w-0 flex-1 items-center rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
                >
                    {label}
                </button>
            ) : (
                <span className="flex min-w-0 flex-1" title={name}>
                    {label}
                </span>
            )}
            <span className={DATE}>{kind === 'file' && formatDate(modified)}</span>
            <span className={SIZE}>{kind === 'file' && formatSize(size)}</span>
            {kind === 'link' ? (
                <span className="w-6 shrink-0" />
            ) : (
                <IconButton
                    size="icon-xs"
                    label={`Restaurar ${name}`}
                    onClick={() =>
                        void askToRestore(
                            name,
                            folder ? { kind: 'folder', run: run.id, path } : { kind: 'file', version: id }
                        )
                    }
                >
                    <RotateCcw />
                </IconButton>
            )}
        </div>
    );
}
