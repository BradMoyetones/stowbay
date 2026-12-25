import type { ReactNode } from 'react';
import { TriangleAlert } from 'lucide-react';

/** Something to know about what is on screen. `children` are the buttons with what can be done. */
export function Notice({ text, children }: { text: string; children?: ReactNode }) {
    return (
        <div
            role="status"
            className="mx-3.5 mt-3 flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 rounded-xl bg-warning/10 px-3.5 py-2.5 text-[13.5px]"
        >
            <TriangleAlert className="size-[17px] shrink-0 text-warning" />
            <span className="min-w-60 flex-1">{text}</span>
            {children && <span className="ml-auto flex gap-3">{children}</span>}
        </div>
    );
}
