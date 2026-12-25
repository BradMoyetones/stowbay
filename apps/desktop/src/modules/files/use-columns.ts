import { useLayoutEffect, useState, type RefObject } from 'react';

/** How many things of this width fit in a box, that can change its size. */
export function useColumns(box: RefObject<HTMLElement | null>, width: number) {
    const [columns, setColumns] = useState(1);
    // Before it is painted: otherwise, one column would be seen first.
    useLayoutEffect(() => {
        const measure = () => setColumns(Math.max(1, Math.floor(box.current!.clientWidth / width)));
        measure();
        const observer = new ResizeObserver(measure);
        observer.observe(box.current!);
        return () => observer.disconnect();
    }, [box, width]);
    return columns;
}
