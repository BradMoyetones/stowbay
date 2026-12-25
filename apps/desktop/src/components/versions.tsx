import { useEffect, useState } from 'react';
import { api, toApiError, type ApiError, type FileText, type Version } from '@stowbay/api';
import { Button } from '@stowbay/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@stowbay/ui/dialog';
import { cn } from 'cn';
import { GitCompare, History, LoaderCircle } from 'lucide-react';
import { toast } from 'sonner';
import { checkPath } from '@/editor';
import { tell } from '@/files';
import { count, displayName, formatMoment, formatSize } from '@/lib/format';
import { baseName, parent } from '@/lib/path';
import { explain } from '@/lib/problems';
import { loadFolder } from '@/store';
import { Diff } from './diff';
import { Working } from './working';

/** Those that are shown without opening the list. */
const SHOWN = 3;

const about = ({ lines, size }: Version) => (lines === null ? formatSize(size) : count(lines, 'línea', 'líneas'));

/** What a file had before it was replaced. It is read again when `fresh` changes. */
export function Versions({ site, path, fresh }: { site: number; path: string; fresh: unknown }) {
    const [versions, setVersions] = useState<Version[]>([]);
    const [open, setOpen] = useState<number | null>(null);
    useEffect(() => {
        let there = true;
        api.versions.list(site, path).then((found) => there && setVersions(found), console.error);
        return () => {
            there = false;
        };
    }, [site, path, fresh]);
    if (!versions.length) return null;
    return (
        <section className="flex shrink-0 flex-col gap-1 border-t pt-3.5">
            <h3 className="flex items-center gap-2 pb-1.5 font-medium">
                <History className="size-[15px] text-primary" strokeWidth={1.75} /> Versiones guardadas
            </h3>
            {versions.slice(0, SHOWN).map((version) => (
                <button
                    key={version.id}
                    type="button"
                    onClick={() => setOpen(version.id)}
                    className="-mx-2 flex h-8 items-center justify-between gap-3 rounded-lg px-2 outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/50"
                >
                    <span className="truncate">{formatMoment(version.kept)}</span>
                    <span className="shrink-0 text-muted-foreground">{about(version)}</span>
                </button>
            ))}
            <Button variant="secondary" className="mt-1.5" onClick={() => setOpen(versions[0].id)}>
                <GitCompare className="size-[15px]" /> Comparar versiones
            </Button>
            <Dialog open={open !== null} onOpenChange={(open) => !open && setOpen(null)}>
                <DialogContent className="h-[85vh] grid-rows-[auto_minmax(0,1fr)_auto] sm:max-w-5xl">
                    {open !== null && (
                        <Compare
                            {...{ site, path, versions }}
                            chosen={versions.find((version) => version.id === open) ?? versions[0]}
                            choose={setOpen}
                            close={() => setOpen(null)}
                        />
                    )}
                </DialogContent>
            </Dialog>
        </section>
    );
}

/** What something had, or why it is not known. */
interface Content {
    text: string;
    /** Its encoding and its line breaks. */
    format: string;
    problem?: ApiError;
}

const read = (file: Promise<FileText | null>): Promise<Content> =>
    file.then(
        (file) => ({
            text: file?.content ?? '',
            format: file ? `${file.format.encoding} ${file.format.line_break} ${file.mixed}` : 'missing',
        }),
        (thrown) => ({ text: '', format: '', problem: toApiError(thrown) })
    );

const isSame = (a: Content, b: Content) => !a.problem && !b.problem && a.text === b.text && a.format === b.format;

/** Why there is nothing to compare, if so. */
function reason(now: Content, then: Content) {
    const problem = then.problem ?? now.problem;
    if (problem?.code === 'notText' || problem?.code === 'tooBig') return 'No es un texto que se pueda comparar.';
    if (problem) return `${explain(problem)} ${problem.detail}`;
    if (isSame(now, then)) return 'Es igual que lo que hay ahora en el servidor.';
    if (now.text === then.text) return 'El texto es igual, pero no su codificación o sus saltos de línea.';
}

function Compare(props: {
    site: number;
    path: string;
    versions: Version[];
    chosen: Version;
    choose: (id: number) => void;
    close: () => void;
}) {
    const { site, path, versions, chosen, choose, close } = props;
    const [now, setNow] = useState<Content>();
    const [found, setFound] = useState<{ id: number; content: Content }>();
    const [restoring, setRestoring] = useState(false);
    const name = displayName(baseName(path));

    useEffect(() => {
        void read(api.editor.open(site, path)).then(setNow);
    }, [site, path]);
    useEffect(() => {
        let there = true;
        const { id } = chosen;
        void read(api.versions.read(id)).then((content) => there && setFound({ id, content }));
        return () => {
            there = false;
        };
    }, [chosen.id]);

    async function restore() {
        setRestoring(true);
        try {
            await api.versions.restore(site, path, chosen.id);
            toast.success(`${name} volvió a como estaba`, { description: formatMoment(chosen.kept) });
            void loadFolder(parent(path), true);
            checkPath(site, path);
            close();
        } catch (thrown) {
            tell(`No se pudo restaurar ${name}`, thrown);
            setRestoring(false);
        }
    }

    const then = found?.id === chosen.id ? found.content : undefined;
    const message = now && then && reason(now, then);

    return (
        <>
            <DialogHeader>
                <DialogTitle className="pr-8 leading-5 wrap-anywhere">Versiones de {name}</DialogTitle>
                <DialogDescription>
                    Cada una es lo que tenía hasta ese momento.
                    {now && then && !message && ' En verde lo que volvería al restaurarla, y en rojo lo que se iría.'}
                </DialogDescription>
            </DialogHeader>
            <div className="flex min-h-0 gap-4">
                <div
                    role="listbox"
                    aria-label="Versiones"
                    className="flex w-52 shrink-0 flex-col gap-0.5 overflow-y-auto"
                >
                    {versions.map((version) => (
                        <button
                            key={version.id}
                            type="button"
                            role="option"
                            aria-selected={version === chosen}
                            onClick={() => choose(version.id)}
                            className={cn(
                                'flex h-9 shrink-0 items-center justify-between gap-3 rounded-lg px-3 outline-none focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-inset',
                                version === chosen ? 'bg-accent font-medium' : 'hover:bg-muted'
                            )}
                        >
                            <span className="truncate">{formatMoment(version.kept)}</span>
                            <span className="shrink-0 font-normal text-muted-foreground">{about(version)}</span>
                        </button>
                    ))}
                </div>
                <div className="flex min-w-0 flex-1">
                    {!now || !then ? (
                        <Working text="Comparando…" />
                    ) : message ? (
                        <p className="grid flex-1 place-items-center rounded-xl border bg-background p-6 text-center text-muted-foreground">
                            {message}
                        </p>
                    ) : (
                        <Diff from={now.text} to={then.text} name={baseName(path)} />
                    )}
                </div>
            </div>
            <DialogFooter>
                <p className="mr-auto self-center text-muted-foreground">
                    Lo que hay ahora también quedará como versión.
                </p>
                <Button disabled={restoring || (now && then && isSame(now, then))} onClick={() => void restore()}>
                    {restoring && <LoaderCircle className="animate-spin" />}
                    Restaurar esta versión
                </Button>
            </DialogFooter>
        </>
    );
}
