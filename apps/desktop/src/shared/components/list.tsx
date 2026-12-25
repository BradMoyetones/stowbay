import { useRef, type ComponentProps, type ReactNode } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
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

/** The body of a list that can have thousands of rows, all of the same height: only the ones on screen exist. */
export function VirtualList<Row>(props: {
    rows: Row[];
    height: number;
    rowKey: (row: Row) => string | number;
    children: (row: Row) => ReactNode;
}) {
    const { rows, height, rowKey, children } = props;
    const box = useRef<HTMLDivElement>(null);
    const virtual = useVirtualizer({
        count: rows.length,
        getScrollElement: () => box.current,
        estimateSize: () => height,
        overscan: 10,
    });
    return (
        <ListBody ref={box}>
            <ul className="relative" style={{ height: virtual.getTotalSize() }}>
                {virtual.getVirtualItems().map(({ index, start }) => (
                    <li key={rowKey(rows[index])} style={{ top: start, height }} className="absolute inset-x-0">
                        {children(rows[index])}
                    </li>
                ))}
            </ul>
        </ListBody>
    );
}
