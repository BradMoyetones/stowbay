import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Format } from '@stowbay/api';
import { Button } from '@stowbay/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@stowbay/ui/dialog';
import { Kbd } from '@stowbay/ui/kbd';
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from '@stowbay/ui/resizable';
import type { Text } from '@codemirror/state';
import { GitCompare, LoaderCircle, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { apply, check, mount, remove, resolve, save, stateOf, useEditor, type Doc } from '@/editor';
import { compare, merge, type Change } from '@/lib/changes';
import { comparison, compareWith } from '@/lib/code';
import { displayName, formatPermissions, formatTimeOfDay } from '@/lib/format';
import { languageOf } from '@/lib/languages';
import { baseName } from '@/lib/path';
import { shortcutText, useShortcuts } from '@/shortcuts';
import { Changes, useColours } from './changes';
import { Crumbs } from './crumbs';
import { Diff } from './diff';
import { Notice } from './notice';
import { Versions } from './versions';
import { Working } from './working';

const ENCODINGS: Record<Format['encoding'], string> = {
    utf8: 'UTF-8',
    utf8Bom: 'UTF-8 con BOM',
    utf16Le: 'UTF-16 LE',
    utf16Be: 'UTF-16 BE',
    windows1252: 'Windows-1252',
};
const LINE_BREAKS: Record<Format['line_break'], string> = { lf: 'LF', crLf: 'CRLF', cr: 'CR' };

/** An open file. */
export function Editor({ doc }: { doc: Doc }) {
    const { id, path } = doc;
    const asked = useEditor((s) => s.comparing);
    // With something from someone else to decide, the changes are always in sight.
    const comparing = asked || (!!doc.theirs && doc.theirs !== 'missing');

    useEffect(() => {
        const look = () => void check(id);
        window.addEventListener('focus', look);
        return () => window.removeEventListener('focus', look);
    }, [id]);
    useShortcuts({ save: () => void save(id) });

    return (
        <div className="flex min-w-0 flex-1 flex-col">
            <div className="@container flex h-[53px] shrink-0 items-center gap-2 border-b pr-3 pl-[18px]">
                <Crumbs path={path} file />
                <Button
                    variant="secondary"
                    aria-label="Comparar"
                    aria-pressed={comparing}
                    disabled={!doc.base}
                    className="@max-[520px]:size-8 @max-[520px]:px-0"
                    onClick={() => useEditor.setState({ comparing: !asked })}
                >
                    <GitCompare /> <span className="@max-[520px]:hidden">Comparar</span>
                </Button>
                <Button disabled={!doc.dirty || doc.saving} onClick={() => void save(id)}>
                    {doc.saving ? <LoaderCircle className="animate-spin" /> : <Upload />}
                    {doc.saving ? 'Guardando…' : 'Guardar'}
                    {!doc.saving && (
                        <>
                            <span className="-ml-[3px] @max-[640px]:hidden">en el servidor</span>
                            <Kbd className="@max-[640px]:hidden">{shortcutText('save')}</Kbd>
                        </>
                    )}
                </Button>
            </div>
            {doc.theirs === 'missing' && (
                <Notice text="Este archivo ya no está en el servidor.">
                    <Button variant="ghost" className="px-2 text-foreground" onClick={() => remove(id)}>
                        Cerrar
                    </Button>
                    <Button variant="secondary" disabled={doc.saving} onClick={() => void save(id, true)}>
                        Guardarlo de nuevo
                    </Button>
                </Notice>
            )}
            {doc.base && doc.theirs && doc.theirs !== 'missing' && <Conflict key={id} doc={doc} theirs={doc.theirs} />}
            {doc.base ? (
                <ResizablePanelGroup className="min-h-0 flex-1">
                    <ResizablePanel minSize={280}>
                        <Code key={id} id={id} base={comparing ? doc.base : null} />
                    </ResizablePanel>
                    {comparing && (
                        <>
                            <ResizableHandle />
                            <ResizablePanel
                                defaultSize={410}
                                minSize={260}
                                maxSize={720}
                                groupResizeBehavior="preserve-pixel-size"
                            >
                                <Comparison doc={doc} base={doc.base} />
                            </ResizablePanel>
                        </>
                    )}
                </ResizablePanelGroup>
            ) : (
                <Working text={`Abriendo ${displayName(baseName(path))}…`} />
            )}
            <StatusBar doc={doc} />
        </div>
    );
}

/** `base` marks the lines that are different from those. */
function Code({ id, base }: { id: number; base: Text | null }) {
    const host = useRef<HTMLDivElement>(null);
    // Before it is painted: the panel beside shows what this finds.
    useLayoutEffect(() => mount(id, host.current!), [id]);
    useLayoutEffect(() => apply(id, { effects: compareWith.of(base) }), [id, base]);
    return <div ref={host} className="h-full min-h-0 overflow-hidden select-text" />;
}

/** What each side changed, and whether it can be put together. */
function useConflict(doc: Doc) {
    const theirs = doc.theirs !== 'missing' ? doc.theirs : null;
    const { doc: mine } = stateOf(doc.id) ?? {};
    return useMemo(
        () => (doc.base && theirs && mine ? !merge(doc.base, mine, theirs.text) : false),
        [doc.base, theirs, mine]
    );
}

type Theirs = Exclude<Doc['theirs'], 'missing' | null>;

function Conflict({ doc, theirs }: { doc: Doc; theirs: Theirs }) {
    useEditor((s) => s.revision);
    const [reading, setReading] = useState(false);
    const clash = useConflict(doc);
    const { modified } = theirs.file.seen;
    const when = modified === null ? '' : ` ${formatTimeOfDay(modified)}`;
    return (
        <Notice text={`Este archivo cambió en el servidor${when}, después de que lo abriste.`}>
            <Button
                variant="ghost"
                className="px-2 text-foreground"
                onClick={() => {
                    // It would cover the buttons.
                    toast.dismiss();
                    setReading(true);
                }}
            >
                Ver la otra versión
            </Button>
            {!clash && (
                <Button variant="secondary" onClick={() => resolve(doc.id, 'merge')}>
                    Unir los cambios
                </Button>
            )}
            <OtherVersion doc={doc} theirs={theirs} open={reading} close={() => setReading(false)} />
        </Notice>
    );
}

/** What is going to be saved and, if there is something, what changed on the server. */
function Comparison({ doc, base }: { doc: Doc; base: Text }) {
    useEditor((s) => s.revision);
    const state = stateOf(doc.id);
    const theirs = doc.theirs !== 'missing' ? doc.theirs : null;
    // The text they were found with: after saving, the base arrives a moment before the new changes.
    const { changes, old: against } = state.field(comparison) ?? { changes: [], old: base };
    const old = useColours(against, state)!;
    const other = useColours(theirs?.text ?? null, state);
    const others = useMemo(() => (theirs ? compare(against, theirs.text).changes : []), [against, theirs]);
    const clash = useConflict(doc);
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

/** The whole file as someone else left it, to choose one. */
function OtherVersion(props: { doc: Doc; theirs: Theirs; open: boolean; close: () => void }) {
    const { doc, theirs, open, close } = props;
    const answer = (how: 'mine' | 'theirs') => {
        resolve(doc.id, how);
        close();
    };
    return (
        <Dialog open={open} onOpenChange={(open) => !open && close()}>
            <DialogContent className="h-[85vh] grid-rows-[auto_minmax(0,1fr)_auto] sm:max-w-5xl">
                <DialogHeader>
                    <DialogTitle className="pr-8 leading-5 wrap-anywhere">
                        {displayName(baseName(doc.path))} en el servidor
                    </DialogTitle>
                    <DialogDescription>
                        En verde lo que solo está allí, y en rojo lo que solo está aquí.
                    </DialogDescription>
                </DialogHeader>
                <Diff from={stateOf(doc.id).doc.toString()} to={theirs.text.toString()} name={baseName(doc.path)} />
                <DialogFooter>
                    <Button variant="secondary" onClick={() => answer('theirs')}>
                        Usar la del servidor
                    </Button>
                    <Button onClick={() => answer('mine')}>Quedarme con la mía</Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}

function StatusBar({ doc }: { doc: Doc }) {
    useEditor((s) => s.revision);
    const state = doc.base && stateOf(doc.id);
    if (!state) return null;
    const { head } = state.selection.main;
    const line = state.doc.lineAt(head);
    const { encoding, line_break } = doc.format;
    const { permissions } = doc.seen;
    return (
        <footer className="flex h-[37px] shrink-0 items-center gap-5 overflow-hidden border-t px-[18px] text-[12.5px] whitespace-nowrap text-muted-foreground">
            <span className="tabular-nums">
                Línea {line.number}, columna {head - line.from + 1}
            </span>
            <span role="status" className="flex-1 truncate">
                {doc.saved !== null && !doc.dirty && `Guardado ${formatTimeOfDay(doc.saved / 1000)}`}
            </span>
            <span>{languageOf(baseName(doc.path))?.name ?? 'Texto'}</span>
            <span>{ENCODINGS[encoding]}</span>
            <span
                title={
                    doc.mixed ? `Tenía saltos de línea distintos: se guarda con ${LINE_BREAKS[line_break]}` : undefined
                }
            >
                {doc.mixed ? `Mezclados, se guarda con ${LINE_BREAKS[line_break]}` : LINE_BREAKS[line_break]}
            </span>
            {permissions !== null && <span>Permisos {formatPermissions(permissions)}</span>}
        </footer>
    );
}
