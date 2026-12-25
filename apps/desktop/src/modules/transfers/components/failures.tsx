import { ProblemList } from '@/shared/components/problem-list';
import { useRead } from '@/shared/use-read';
import { readFailures } from '../actions';

/** What a transfer could not do, and why. */
export function Failures({ id, failed }: { id: number; failed: number }) {
    const { data: failures = [] } = useRead(() => readFailures(id), [id, failed]);
    return <ProblemList problems={failures} total={failed} className="mb-1.5 ml-[27px] max-h-60" />;
}
