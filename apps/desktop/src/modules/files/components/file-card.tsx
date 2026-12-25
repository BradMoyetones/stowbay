import { cn } from 'cn';
import { Link2 } from 'lucide-react';
import { FileIcon } from '@/shared/components/file-icon';
import { Progress } from '@/shared/components/progress';
import { displayName } from '@/shared/format';
import { look, type FileProps } from './file-row';

/** A file or a folder in the grid. The details panel has the rest. */
export function FileCard({ entry, progress, here, receiving, ...props }: FileProps) {
    const name = displayName(entry.name);
    return (
        <div role="row" title={name} className="absolute p-0.5" {...props}>
            <div
                role="gridcell"
                className={cn(
                    'flex h-full flex-col items-center gap-2 rounded-lg px-2 pt-3',
                    look({ active: !!props['aria-selected'], here, receiving })
                )}
            >
                <span className="relative">
                    <FileIcon entry={entry} className="size-11" />
                    {entry.target !== null && (
                        <Link2 className="absolute -right-1.5 -bottom-0.5 size-4 rounded-full bg-background p-0.5 text-muted-foreground" />
                    )}
                </span>
                {progress === undefined ? (
                    <span className="line-clamp-2 w-full text-center text-[12.5px] leading-4 wrap-anywhere">
                        {name}
                    </span>
                ) : (
                    <>
                        <span className="w-full truncate text-center text-[12.5px] leading-4">{name}</span>
                        <Progress value={progress} className="w-full" />
                    </>
                )}
            </div>
        </div>
    );
}
