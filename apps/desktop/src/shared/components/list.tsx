import type { ComponentProps } from 'react';
import { cn } from 'cn';

/** The titles leave the same room as the rows for the scroll bar, so the columns line up with it or without it. */
const GUTTER = '-mr-2.5 overflow-x-hidden [scrollbar-gutter:stable]';

/** The titles of the columns of a list. */
export const ListTitles = ({ className, ...props }: ComponentProps<'div'>) => (
    <div
        className={cn(
            'flex h-9 shrink-0 items-center overflow-y-hidden px-3 text-[12.5px] font-medium text-muted-foreground',
            GUTTER,
            className
        )}
        {...props}
    />
);

/** Its rows, that are the ones that scroll. */
export const ListBody = ({ className, ...props }: ComponentProps<'div'>) => (
    <div className={cn('min-h-0 flex-1 overflow-y-auto pb-2 outline-none', GUTTER, className)} {...props} />
);
