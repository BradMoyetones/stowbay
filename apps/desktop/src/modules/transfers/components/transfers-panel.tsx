import { isPending, useTransfers } from '../store';
import { summary } from '../texts';
import { GroupHeader } from './group-header';
import { PauseButton } from './pause-button';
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
            <GroupHeader title="Transferencias" text={text}>
                <PauseButton />
            </GroupHeader>
            <div className="-mr-2 overflow-y-auto pr-2" style={{ maxHeight: PANEL_ROWS * 32 }}>
                {transfers.map((transfer) => (
                    <TransferRow key={transfer.id} transfer={transfer} />
                ))}
            </div>
        </section>
    );
}
