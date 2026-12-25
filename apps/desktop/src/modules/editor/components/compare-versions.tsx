import { useEffect, useState } from 'react';
import type { Version } from '@stowbay/api';
import { Button } from '@stowbay/ui/button';
import { DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@stowbay/ui/dialog';
import { cn } from 'cn';
import { LoaderCircle } from 'lucide-react';
import { Working } from '@/shared/components/working';
import { count, formatMoment, formatSize, nameOf } from '@/shared/format';
import { baseName } from '@/shared/path';
import { isSame, readNow, readVersion, reason, restoreVersion, type Content } from '../versions';
import { Diff } from './diff';

export const aboutVersion = ({ lines, size }: Version) =>
    lines === null ? formatSize(size) : count(lines, 'línea', 'líneas');

/** Each version next to what the server has now, to choose one. */
export function CompareVersions(props: {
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
    const name = nameOf(path);

    useEffect(() => {
        void readNow(site, path).then(setNow);
    }, [site, path]);
    useEffect(() => {
        let there = true;
        const { id } = chosen;
        void readVersion(id).then((content) => there && setFound({ id, content }));
        return () => {
            there = false;
        };
    }, [chosen.id]);

    async function restore() {
        setRestoring(true);
        if (await restoreVersion(site, path, chosen)) close();
        else setRestoring(false);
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
                            <span className="shrink-0 font-normal text-muted-foreground">{aboutVersion(version)}</span>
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
