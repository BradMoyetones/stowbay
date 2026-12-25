import { useEffect, useState } from 'react';
import type { ApiError } from '@stowbay/api';
import { count, displayName } from '@/shared/format';
import { explainAll } from '@/shared/problems';
import { readFailures } from '../actions';

/** What a transfer could not do, and why. */
export function Failures({ id, failed }: { id: number; failed: number }) {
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
                    <span className="text-muted-foreground">{explainAll(problem)}</span>
                </li>
            ))}
            {failures.length > 0 && more > 0 && <li>Y {count(more, 'más', 'más')}.</li>}
        </ul>
    );
}
