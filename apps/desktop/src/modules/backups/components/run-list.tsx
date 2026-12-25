import type { Run } from '@stowbay/api';
import { cn } from 'cn';
import { formatMoment, formatSize } from '@/shared/format';
import { describeChanges } from '../texts';

/** So that the smallest one can be seen next to the first, that brought everything. */
const LEAST = 1.2;

/** Every copy that is kept, the last one first. */
export function RunList(props: { runs: Run[]; chosen: number; choose: (run: number) => void }) {
    const { runs, chosen, choose } = props;
    const biggest = Math.max(...runs.map((run) => run.bytes));
    return (
        <div className="flex h-full flex-col">
            <div className="flex shrink-0 justify-between gap-3 px-6 pt-4 pb-2">
                <h2 className="font-medium">Copias</h2>
                <span className="truncate text-muted-foreground">lo que bajó cada una</span>
            </div>
            <ul className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto px-3.5 pb-4">
                {runs.map((run, i) => (
                    <li key={run.id}>
                        <button
                            type="button"
                            aria-current={run.id === chosen}
                            onClick={() => choose(run.id)}
                            className={cn(
                                'flex w-full flex-col gap-[7px] rounded-[10px] px-2.5 pt-2.5 pb-3 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring/50',
                                run.id === chosen ? 'bg-accent' : 'hover:bg-muted'
                            )}
                        >
                            <span className="flex w-full justify-between gap-3 font-medium">
                                <span className="truncate text-[13.5px]">{formatMoment(run.started)}</span>
                                <span className="shrink-0 tabular-nums">
                                    {run.state !== 'running' && formatSize(run.bytes)}
                                </span>
                            </span>
                            <span aria-hidden className="h-[5px] w-full overflow-hidden rounded-full bg-border">
                                <span
                                    className="block h-full rounded-full bg-primary"
                                    style={{ width: `${run.bytes && Math.max(LEAST, (run.bytes / biggest) * 100)}%` }}
                                />
                            </span>
                            <span className="text-[12.5px] text-muted-foreground">
                                {describeChanges(run, i === runs.length - 1)}
                            </span>
                        </button>
                    </li>
                ))}
            </ul>
        </div>
    );
}
