import type { ReactNode } from 'react';
import type { Transfer } from '@stowbay/api';
import { Button } from '@stowbay/ui/button';
import { FolderOpen, Pause, Play, RotateCcw } from 'lucide-react';
import { useSites } from '@/modules/sites/store';
import { IconButton } from '@/shared/components/icon-button';
import { Message } from '@/shared/components/message';
import { displayName } from '@/shared/format';
import { pause, remove, resume, retry, reveal } from '../actions';
import { isPending, useTransfers } from '../store';
import { summary } from '../texts';
import { Failures } from './failures';
import { GroupHeader } from './group-header';
import { PauseButton } from './pause-button';
import { TransferRow } from './transfer-row';

/** The folder of the trash, that has another name for the person. */
const TRASH = /\/\.stowbay-trash$/;

export function TransfersView() {
    const transfers = useTransfers((s) => s.transfers);
    const text = useTransfers(summary);
    const pending = transfers.filter(isPending);
    const done = transfers.filter((transfer) => !isPending(transfer)).reverse();
    if (!transfers.length) {
        return <Message title="No hay nada en camino" text="Aquí verás lo que subes, lo que bajas y lo que borras." />;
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
                        <Button variant="ghost" size="sm" onClick={() => remove(done.map(({ id }) => id))}>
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
            <GroupHeader title={props.title} text={props.text}>
                {props.button}
            </GroupHeader>
            {props.children}
        </section>
    );
}

function Row({ transfer }: { transfer: Transfer }) {
    const { id, kind, state, folder, failed } = transfer;
    const site = useSites((s) => s.sites?.find((site) => site.id === transfer.site)?.name ?? '');
    const place = kind === 'download' ? folder : `${site}${folder.replace(TRASH, '/Papelera')}`;
    return (
        <div className="border-t py-1.5">
            <TransferRow
                transfer={transfer}
                detail={displayName(place)}
                className="[&>span:nth-of-type(1)]:w-[45%] [&>span:nth-of-type(1)]:min-w-0 [&>span:nth-of-type(1)]:shrink"
            >
                {state === 'queued' && (
                    <IconButton size="icon-xs" label="Pausar" onClick={() => pause(id)}>
                        <Pause />
                    </IconButton>
                )}
                {state === 'paused' && (
                    <IconButton size="icon-xs" label="Continuar" onClick={() => resume(id)}>
                        <Play />
                    </IconButton>
                )}
                {state === 'done' && kind === 'download' && (
                    <IconButton size="icon-xs" label="Mostrar en la carpeta" onClick={() => reveal(id)}>
                        <FolderOpen />
                    </IconButton>
                )}
                {state === 'done' && failed > 0 && (
                    <IconButton size="icon-xs" label="Reintentar lo que falló" onClick={() => retry(id)}>
                        <RotateCcw />
                    </IconButton>
                )}
            </TransferRow>
            {failed > 0 && <Failures id={id} failed={failed} />}
        </div>
    );
}
