import type { ReactNode } from 'react';
import type { Transfer } from '@stowbay/api';
import { cn } from 'cn';
import { Download, Trash2, Upload, X } from 'lucide-react';
import { FileIcon } from '@/shared/components/file-icon';
import { IconButton } from '@/shared/components/icon-button';
import { Progress } from '@/shared/components/progress';
import { remove } from '../actions';
import { describe, label, percent } from '../texts';

const ICONS = { upload: Upload, download: Download, delete: Trash2 };

/** One transfer in one line. `children` are more buttons. */
export function TransferRow(props: { transfer: Transfer; detail?: string; className?: string; children?: ReactNode }) {
    const { transfer, detail, className, children } = props;
    const Icon = ICONS[transfer.kind];
    const stopped = transfer.state === 'paused';
    const failed = !!transfer.problem || transfer.failed > 0;
    const text = describe(transfer);
    // Without an extension it was a folder, or a file whose icon would be the same as any.
    const folder = transfer.files !== 1 && !transfer.name.slice(1).includes('.');
    return (
        <div className={cn('flex h-8 items-center gap-3', className)}>
            <Icon aria-hidden className="size-[15px] shrink-0 text-primary" strokeWidth={1.75} />
            <FileIcon entry={{ name: transfer.name, folder }} className="size-[17px]" />
            <span className="flex w-[230px] shrink-0 gap-2 @max-[720px]:w-[150px]">
                <span className="truncate" title={label(transfer)}>
                    {label(transfer)}
                </span>
                {detail && (
                    <span className="min-w-0 flex-1 truncate text-muted-foreground" title={detail}>
                        {detail}
                    </span>
                )}
            </span>
            {transfer.state === 'done' ? (
                <span className="flex-1" />
            ) : (
                <Progress value={percent(transfer)} className={cn('min-w-10 flex-1', stopped && 'opacity-50')} />
            )}
            <span
                title={text}
                className={cn(
                    'max-w-1/2 min-w-[160px] shrink-0 truncate text-right tabular-nums @max-[720px]:min-w-0',
                    failed ? 'text-warning' : 'text-muted-foreground'
                )}
            >
                {text}
            </span>
            {children}
            <IconButton size="icon-xs" label={`Quitar ${label(transfer)}`} onClick={() => remove([transfer.id])}>
                <X />
            </IconButton>
        </div>
    );
}
