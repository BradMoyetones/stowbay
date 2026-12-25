import { useMemo, type ReactNode } from 'react';
import { ensureSyntaxTree, language, syntaxTree } from '@codemirror/language';
import { EditorState, type Text } from '@codemirror/state';
import { highlightTree } from '@lezer/highlight';
import { cn } from 'cn';
import { count } from '@/shared/format';
import type { Change } from '../lib/changes';
import { highlight } from '../lib/theme';

/** Reading more than this in a narrow panel helps nobody, and it would slow down the writing. */
const CARDS = 100;
const LINES = 60;

/** The lines of a change that became others, and those that are only on one side. */
interface Card {
    title: string;
    removed: [number, number];
    added: [number, number];
}

function toCards({ from, to, newFrom, newTo }: Change, shift: number): Card[] {
    const both = Math.min(to - from, newTo - newFrom);
    const lines = (start: number, end: number) =>
        end - start === 1 ? `Línea ${start + 1}` : `Líneas ${start + 1} a ${end}`;
    const suffix = (n: number, word: string) => `, ${word}${n === 1 ? '' : 's'}`;
    const cards: Card[] = [];
    const [middle, newMiddle] = [from + both, newFrom + both];
    if (both) {
        const title = lines(newFrom + shift, newMiddle + shift);
        cards.push({ title, removed: [from, middle], added: [newFrom, newMiddle] });
    }
    if (newTo > newMiddle) {
        const title = lines(newMiddle + shift, newTo + shift) + suffix(newTo - newMiddle, 'nueva');
        cards.push({ title, removed: [0, 0], added: [newMiddle, newTo] });
    }
    if (to > middle) {
        // Those numbers are gone: the ones it had.
        const title = lines(middle, to) + suffix(to - middle, 'borrada');
        cards.push({ title, removed: [middle, to], added: [0, 0] });
    }
    return cards;
}

/** The same text without an editor, to colour pieces of it as in `like`. */
export function useColours(text: Text | null, like: EditorState) {
    const lang = like.facet(language);
    return useMemo(
        () => text && EditorState.create({ doc: text, extensions: lang ? [lang.extension] : [] }),
        [text, lang]
    );
}

/** What is different between two texts, piece by piece. `shift` says how many lines further down it is on screen. */
export function Changes(props: {
    changes: readonly Change[];
    old: EditorState;
    now: EditorState;
    shift?: (change: Change) => number;
}) {
    const { changes, old, now, shift = () => 0 } = props;
    const cards = changes.slice(0, CARDS).flatMap((change) => toCards(change, shift(change)));
    return (
        <div data-language={now.facet(language)?.name} className="flex flex-col gap-3">
            {cards.map(({ title, removed, added }, i) => (
                <section key={i} aria-label={title} className="shrink-0 overflow-hidden rounded-[10px] border">
                    <h3 className="flex h-[34px] items-center bg-card px-3 text-[12.5px] font-medium text-muted-foreground">
                        {title}
                    </h3>
                    <div className="py-1.5">
                        <Lines state={old} range={removed} sign="−" />
                        <Lines state={now} range={added} sign="+" />
                    </div>
                </section>
            ))}
            {changes.length > CARDS && <p className="text-muted-foreground">Hay más cambios de los que se ven aquí.</p>}
        </div>
    );
}

function Lines({ state, range: [from, to], sign }: { state: EditorState; range: [number, number]; sign: '−' | '+' }) {
    const end = Math.min(to, from + LINES);
    return (
        <>
            {Array.from({ length: end - from }, (_, i) => (
                <div
                    key={i}
                    className={cn(
                        'flex min-h-[25px] items-center gap-2.5 px-3 font-mono text-[12.5px] whitespace-pre',
                        sign === '+' ? 'bg-success/13' : 'bg-destructive/13'
                    )}
                >
                    <span className={cn('w-2.5 shrink-0', sign === '+' ? 'text-success' : 'text-destructive')}>
                        {sign}
                    </span>
                    <span className="select-text">{paint(state, from + i + 1)}</span>
                </div>
            ))}
            {to > end && (
                <p className="px-3 pt-1.5 text-[12.5px] text-muted-foreground">
                    y {count(to - end, 'línea más', 'líneas más')}
                </p>
            )}
        </>
    );
}

/** A line with its colours. */
function paint(state: EditorState, number: number): ReactNode {
    const { from, to } = state.doc.line(number);
    const parts: ReactNode[] = [];
    let at = from;
    highlightTree(
        ensureSyntaxTree(state, to, 20) ?? syntaxTree(state),
        highlight,
        (start, end, className) => {
            parts.push(state.sliceDoc(at, start));
            parts.push(
                <span key={start} className={className}>
                    {state.sliceDoc(start, end)}
                </span>
            );
            at = end;
        },
        from,
        to
    );
    return [...parts, state.sliceDoc(at, to)];
}
