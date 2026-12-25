import { api } from '@stowbay/api';
import { Button } from '@stowbay/ui/button';
import { Pause, Play } from 'lucide-react';
import { act, isPending, summary, useTransfers } from '@/transfers';
import { TransferRow } from './transfer-row';

/** For the rest there is the section. */
export const PANEL_ROWS = 5;

/** What is on its way, under the files. */
export function TransfersPanel() {
    const transfers = useTransfers((s) => s.transfers).filter(isPending);
    const text = useTransfers(summary);
    if (!transfers.length) return null;
    return (
        <section aria-label="Transferencias" className="@container shrink-0 border-t px-[22px] pt-2 pb-3">
            <div className="flex h-[34px] items-center gap-2.5">
                <h2 className="font-medium">Transferencias</h2>
                <span className="min-w-0 flex-1 truncate text-muted-foreground tabular-nums">{text}</span>
                <PauseButton />
            </div>
            <div className="-mr-2 overflow-y-auto pr-2" style={{ maxHeight: PANEL_ROWS * 32 }}>
                {transfers.map((transfer) => (
                    <TransferRow key={transfer.id} transfer={transfer} />
                ))}
            </div>
        </section>
    );
}

export function PauseButton() {
    const running = useTransfers((s) => s.transfers.some((transfer) => transfer.state === 'queued'));
    return running ? (
        <Button variant="ghost" className="px-2" onClick={() => act(api.transfers.pause())}>
            <Pause className="size-[15px]" /> Pausar todo
        </Button>
    ) : (
        <Button variant="ghost" className="px-2" onClick={() => act(api.transfers.resume())}>
            <Play className="size-[15px]" /> Continuar
        </Button>
    );
}
