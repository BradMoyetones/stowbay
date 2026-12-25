import { useMemo } from 'react';
import type { Text } from '@codemirror/state';
import { compare, type Change } from '../lib/changes';
import { comparison } from '../lib/comparison';
import { stateOf, useEditor, type Doc } from '../store';
import { Changes, useColours } from './changes';
import { useClash } from './conflict';
import { Versions } from './versions';

/** What is going to be saved and, if there is something, what changed on the server. */
export function Comparison({ doc, base }: { doc: Doc; base: Text }) {
    useEditor((s) => s.revision);
    const state = stateOf(doc.id);
    const theirs = doc.theirs !== 'missing' ? doc.theirs : null;
    // The text they were found with: after saving, the base arrives a moment before the new changes.
    const { changes, old: against } = state.field(comparison) ?? { changes: [], old: base };
    const old = useColours(against, state)!;
    const other = useColours(theirs?.text ?? null, state);
    const others = useMemo(() => (theirs ? compare(against, theirs.text).changes : []), [against, theirs]);
    const clash = useClash(doc);
    // In the numbers of the text on screen.
    const shift = (change: Change) =>
        changes
            .filter((mine) => mine.to <= change.from)
            .reduce((sum, mine) => sum + (mine.newTo - mine.newFrom) - (mine.to - mine.from), 0) +
        change.from -
        change.newFrom;
    return (
        <aside aria-label="Cambios" className="flex h-full flex-col gap-3 overflow-y-auto p-4">
            <h2 className="text-sm leading-4.5 font-semibold">Lo que vas a guardar</h2>
            {changes.length ? (
                <Changes changes={changes} old={old} now={state} />
            ) : (
                <p className="text-muted-foreground">Nada: es igual que lo que hay en el servidor.</p>
            )}
            {other && (
                <>
                    <h2 className="pt-2 text-sm leading-4.5 font-semibold">Lo que cambió en el servidor</h2>
                    <Changes changes={others} old={old} now={other} shift={shift} />
                    <p className="text-muted-foreground">
                        {clash
                            ? 'Los dos cambiaron las mismas líneas. Mira la otra versión y elige con cuál te quedas.'
                            : 'Los cambios no se pisan entre sí: se pueden unir sin perder nada.'}
                    </p>
                </>
            )}
            <Versions key={doc.id} site={doc.site} path={doc.path} fresh={doc.seen} />
        </aside>
    );
}
