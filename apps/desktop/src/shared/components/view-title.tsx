import type { ReactNode } from 'react';

/** The top of a view that is read, with its title in large. `children` are the buttons with what can be done. */
export const ViewTitle = ({ title, text, children }: { title: string; text: ReactNode; children?: ReactNode }) => (
    <header className="flex shrink-0 flex-wrap items-center gap-x-6 gap-y-3 border-b px-6 pt-5 pb-[18px]">
        <div className="flex min-w-64 flex-1 flex-col gap-1">
            <h1 className="text-[22px] leading-[1.2] font-semibold tracking-[-0.01em]">{title}</h1>
            <div className="text-[13.5px] text-muted-foreground">{text}</div>
        </div>
        {children && <div className="flex gap-2.5">{children}</div>}
    </header>
);
