import { cn } from 'cn';
import { ChevronRight } from 'lucide-react';
import { nameOf } from '../format';
import { ancestors } from '../path';

/** The way to a folder or to a file. When it does not fit, the start is what gets hidden. */
export function Crumbs(props: {
    /** What `/` is called. */
    root: string;
    path: string;
    /** The path is of a file: there is nowhere to go at its end. */
    file?: boolean;
    onVisit: (folder: string) => void;
    className?: string;
}) {
    const { root, path, file, onVisit, className } = props;
    return (
        <nav aria-label="Ruta" className={cn('flex min-w-0 flex-1 justify-end overflow-hidden', className)}>
            <ol className="mr-auto flex shrink-0 items-center gap-1.5 text-muted-foreground">
                {ancestors(path).map((step, i) => {
                    const name = nameOf(step) || root;
                    const here = step === path;
                    return (
                        <li key={step} className="flex items-center gap-1.5">
                            {i > 0 && <ChevronRight className="size-[13px] shrink-0" />}
                            {here && file ? (
                                <span aria-current="page" className="max-w-60 truncate font-medium text-foreground">
                                    {name}
                                </span>
                            ) : (
                                <button
                                    type="button"
                                    aria-current={here ? 'page' : undefined}
                                    onClick={() => onVisit(step)}
                                    className={cn(
                                        'max-w-60 truncate rounded-sm outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50',
                                        here && 'font-medium text-foreground'
                                    )}
                                >
                                    {name}
                                </button>
                            )}
                        </li>
                    );
                })}
            </ol>
        </nav>
    );
}
