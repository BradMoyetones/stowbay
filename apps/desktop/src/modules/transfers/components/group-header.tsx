import type { ReactNode } from 'react';

/** What some transfers have in common. `children` are the buttons with what can be done with all of them. */
export const GroupHeader = (props: { title: string; text?: string; children: ReactNode }) => (
    <div className="flex h-[34px] items-center gap-2.5">
        <h2 className="font-medium">{props.title}</h2>
        <span className="min-w-0 flex-1 truncate text-muted-foreground tabular-nums">{props.text}</span>
        {props.children}
    </div>
);
