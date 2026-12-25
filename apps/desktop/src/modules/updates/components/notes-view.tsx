import { useMemo } from 'react';
import thisNotes from '@releases/latest.md?raw';
import { Button } from '@stowbay/ui/button';
import { cn } from 'cn';
import { ArrowUpRight } from 'lucide-react';
import { formatDay } from '@/shared/format';
import { RELEASES } from '../lib/links';
import { parseNotes, type Highlight } from '../lib/notes';
import { useUpdates } from '../store';
import { Text } from './markdown';
import { Toc } from './toc';
import { UpdateButton } from './update-button';

// Outside the component: a function that does not change is only called when it appears, and not each time it is drawn.
const focus = (element: HTMLElement | null) => element?.focus({ preventScroll: true });

/** What is new in this version, or in the one that can be installed. */
export function NotesView() {
    const next = useUpdates((s) => (s.notes === 'next' ? s.next : null));
    const raw = next?.notes ?? thisNotes;
    const notes = useMemo(() => parseNotes(raw), [raw]);
    return (
        // With the focus inside, it is read with the arrows and the space bar as soon as it opens.
        <div
            ref={focus}
            tabIndex={-1}
            className="@container min-w-0 flex-1 overflow-y-auto outline-none motion-safe:scroll-smooth"
        >
            <div className="mx-auto flex max-w-4xl justify-center gap-10 px-6 pt-10 pb-16">
                <article className="max-w-2xl min-w-0 flex-1">
                    <p className="text-xs font-medium text-muted-foreground">
                        {[notes.version, notes.date && formatDay(notes.date)].filter(Boolean).join(' · ')}
                    </p>
                    <h1 className="mt-1.5 text-3xl font-bold tracking-tight text-balance">{notes.title}</h1>
                    {notes.description && (
                        <p className="mt-2 text-base text-pretty text-muted-foreground">{notes.description}</p>
                    )}
                    {next && <UpdateButton className="mt-5" />}
                    {notes.highlights.length > 0 && <Highlights highlights={notes.highlights} />}
                    <div className="mt-8">
                        <Text>{notes.body}</Text>
                    </div>
                    <footer className="mt-10 border-t pt-4">
                        <Button variant="ghost" size="sm" asChild className="-ml-2">
                            <a href={RELEASES}>
                                Versiones anteriores
                                <ArrowUpRight />
                            </a>
                        </Button>
                    </footer>
                </article>
                {notes.headings.length > 1 && (
                    // The space at the bottom is for the dot of the index: without it, it sticks out at the end.
                    <aside className="sticky top-10 hidden max-h-[calc(100cqh-5rem)] w-52 shrink-0 self-start overflow-y-auto pb-1 @3xl:block">
                        <Toc headings={notes.headings} />
                    </aside>
                )}
            </div>
        </div>
    );
}

const Highlights = ({ highlights }: { highlights: Highlight[] }) => (
    <ul
        className={cn(
            'mt-6 grid gap-2',
            // In pairs if they are even, so that four do not leave one alone.
            highlights.length % 2
                ? 'grid-cols-[repeat(auto-fit,minmax(min(100%,180px),1fr))]'
                : 'grid-cols-[repeat(auto-fit,minmax(min(100%,240px),1fr))]'
        )}
    >
        {highlights.map(({ title, text, to }) => {
            const Tag = to ? 'button' : 'div';
            return (
                <li key={title}>
                    <Tag
                        {...(to && { type: 'button', onClick: () => document.getElementById(to)?.scrollIntoView() })}
                        className="flex size-full flex-col gap-1 rounded-xl border p-3.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring/50 [button&]:hover:bg-muted"
                    >
                        <span className="font-medium">{title}</span>
                        <span className="text-xs text-muted-foreground">{text}</span>
                    </Tag>
                </li>
            );
        })}
    </ul>
);
