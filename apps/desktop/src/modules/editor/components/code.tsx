import { useLayoutEffect, useRef } from 'react';
import type { Text } from '@codemirror/state';
import { compareWith } from '../lib/comparison';
import { apply, mount } from '../store';

/** The text of a file, to change it. `base` marks the lines that are different from those. */
export function Code({ id, base }: { id: number; base: Text | null }) {
    const host = useRef<HTMLDivElement>(null);
    // Before it is painted: the panel beside shows what this finds.
    useLayoutEffect(() => mount(id, host.current!), [id]);
    useLayoutEffect(() => apply(id, { effects: compareWith.of(base) }), [id, base]);
    return <div ref={host} className="h-full min-h-0 overflow-hidden select-text" />;
}
