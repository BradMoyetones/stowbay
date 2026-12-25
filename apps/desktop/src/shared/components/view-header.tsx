import type { ComponentProps } from 'react';
import { cn } from 'cn';

/** The bar at the top of what is on screen. */
export const ViewHeader = ({ className, ...props }: ComponentProps<'div'>) => (
    <div className={cn('@container flex h-[53px] shrink-0 items-center gap-2 border-b px-3', className)} {...props} />
);
