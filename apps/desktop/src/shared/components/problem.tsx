import type { ApiError } from '@stowbay/api';
import { TriangleAlert } from 'lucide-react';
import { explain } from '../problems';

/** What went wrong in our words, and under it what the server said in its own. */
export function Problem({ error }: { error: ApiError }) {
    return (
        <div role="alert" className="flex gap-3 rounded-xl bg-destructive/10 px-3.5 py-2.5">
            <TriangleAlert className="mt-0.5 size-4 shrink-0 text-destructive" />
            <div className="min-w-0">
                <p>{explain(error)}</p>
                <p className="text-muted-foreground wrap-anywhere select-text empty:hidden">{error.detail}</p>
            </div>
        </div>
    );
}
