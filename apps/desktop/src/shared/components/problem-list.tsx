import type { ApiError } from '@stowbay/api';
import { cn } from 'cn';
import { count, displayName } from '../format';
import { explainAll } from '../problems';

/** Files, each one with what happened to it. `total`, if there are more than the ones that are here. */
export function ProblemList(props: { problems: [path: string, ApiError][]; total?: number; className?: string }) {
    const { problems, total = 0, className } = props;
    const more = total - problems.length;
    return (
        <ul
            className={cn(
                'flex flex-col gap-1.5 overflow-y-auto rounded-xl bg-warning/10 px-3.5 py-2.5 select-text',
                className
            )}
        >
            {problems.map(([path, problem], i) => (
                <li key={i} className="wrap-anywhere">
                    <span className="font-medium">{displayName(path)}</span>{' '}
                    <span className="text-muted-foreground">{explainAll(problem)}</span>
                </li>
            ))}
            {problems.length > 0 && more > 0 && <li>Y {count(more, 'más', 'más')}.</li>}
        </ul>
    );
}
