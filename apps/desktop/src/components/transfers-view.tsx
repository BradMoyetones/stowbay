import { useEffect, useState, type ReactNode } from 'react';
import { api, type ApiError, type Transfer } from '@stowbay/api';
import { Button } from '@stowbay/ui/button';
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from '@stowbay/ui/empty';
import { FolderOpen, Pause, Play, RotateCcw } from 'lucide-react';
import { count, displayName } from '@/lib/format';
import { explain } from '@/lib/problems';
import { useStore } from '@/store';
import { act, isPending, readFailures, summary, useTransfers } from '@/transfers';
import { ROW_BUTTON, TransferRow } from './transfer-row';
import { PauseButton } from './transfers-panel';

/** The folder of the trash, that has another name for the person. */
const TRASH = /\/\.stowbay-trash$/;

export function TransfersView() {
    const transfers = useTransfers((s) => s.transfers);
    const text = useTransfers(summary);
    const pending = transfers.filter(isPending);
    const done = transfers.filter((transfer) => !isPending(transfer)).reverse();
    if (!transfers.length) {
        return (
            <Empty>
                <EmptyHeader>
                    <EmptyTitle>No hay nada en camino</EmptyTitle>
                    <EmptyDescription>Aquí verás lo que subes, lo que bajas y lo que borras.</EmptyDescription>
                </EmptyHeader>
            </Empty>
        );
    }
    return (
        <div className="@container flex-1 overflow-y-auto px-[22px] py-3">
            {pending.length > 0 && (
                <Group title="En curso" text={text} button={<PauseButton />}>
                    {pending.map((transfer) => (
                        <Row key={transfer.id} transfer={transfer} />
                    ))}
                </Group>
            )}
            {done.length > 0 && (
                <Group
                    title="Terminadas"
                    button={
                        <Button
                            variant="ghost"
                            className="px-2"
                            onClick={() => act(api.transfers.remove(done.map(({ id }) => id)))}
                        >
                            Limpiar la lista
                        </Button>
                    }
                >
                    {done.map((transfer) => (
                        <Row key={transfer.id} transfer={transfer} />
                    ))}
                </Group>
            )}
        </div>
    );
}

function Group(props: { title: string; text?: string; button: ReactNode; children: ReactNode }) {
    return (
        <section aria-label={props.title} className="pb-4">
            <div className="flex h-[34px] items-center gap-2.5">
                <h2 className="font-medium">{props.title}</h2>
                <span className="min-w-0 flex-1 truncate text-muted-foreground tabular-nums">{props.text}</span>
                {props.button}
            </div>
            {props.children}
        </section>
    );
}

function Row({ transfer }: { transfer: Transfer }) {
    const { id, kind, state, folder, failed } = transfer;
    const site = useStore((s) => s.sites?.find((site) => site.id === transfer.site)?.name ?? '');
    const place = kind === 'download' ? folder : `${site}${folder.replace(TRASH, '/Papelera')}`;
    return (
        <div className="border-t py-1.5">
            <TransferRow
                transfer={transfer}
                detail={displayName(place)}
                className="[&>span:nth-of-type(1)]:w-[45%] [&>span:nth-of-type(1)]:min-w-0 [&>span:nth-of-type(1)]:shrink"
            >
                {state === 'queued' && (
                    <button
                        type="button"
                        aria-label="Pausar"
                        className={ROW_BUTTON}
                        onClick={() => act(api.transfers.pause(id))}
                    >
                        <Pause />
                    </button>
                )}
                {state === 'paused' && (
                    <button
                        type="button"
                        aria-label="Continuar"
                        className={ROW_BUTTON}
                        onClick={() => act(api.transfers.resume(id))}
                    >
                        <Play />
                    </button>
                )}
                {state === 'done' && kind === 'download' && (
                    <button
                        type="button"
                        aria-label="Mostrar en la carpeta"
                        title="Mostrar en la carpeta"
                        className={ROW_BUTTON}
                        onClick={() => act(api.transfers.reveal(id))}
                    >
                        <FolderOpen />
                    </button>
                )}
                {state === 'done' && failed > 0 && (
                    <button
                        type="button"
                        aria-label="Reintentar lo que falló"
                        title="Reintentar lo que falló"
                        className={ROW_BUTTON}
                        onClick={() => act(api.transfers.retry(id))}
                    >
                        <RotateCcw />
                    </button>
                )}
            </TransferRow>
            {failed > 0 && <Failures id={id} failed={failed} />}
        </div>
    );
}

function Failures({ id, failed }: { id: number; failed: number }) {
    const [failures, setFailures] = useState<[string, ApiError][]>([]);
    useEffect(() => {
        let current = true;
        void readFailures(id).then((failures) => current && setFailures(failures));
        return () => void (current = false);
    }, [id, failed]);
    const more = failed - failures.length;
    return (
        <ul className="mb-1.5 ml-[27px] flex max-h-60 flex-col gap-1.5 overflow-y-auto rounded-xl bg-warning/10 px-3.5 py-2.5 select-text">
            {failures.map(([path, problem], i) => (
                <li key={i} className="wrap-anywhere">
                    <span className="font-medium">{displayName(path)}</span>{' '}
                    <span className="text-muted-foreground">
                        {explain(problem)} {problem.detail}
                    </span>
                </li>
            ))}
            {failures.length > 0 && more > 0 && <li>Y {count(more, 'más', 'más')}.</li>}
        </ul>
    );
}
