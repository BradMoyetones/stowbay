import { useState } from 'react';
import { Button } from '@stowbay/ui/button';
import { Dialog, DialogContent } from '@stowbay/ui/dialog';
import { GitCompare, History } from 'lucide-react';
import { formatMoment } from '@/shared/format';
import { useVersions } from '../versions';
import { aboutVersion, CompareVersions } from './compare-versions';

/** Those that are shown without opening the list. */
const SHOWN = 3;

/** What a file had before it was replaced: the last ones, and all of them to compare. */
export function Versions({ site, path, fresh }: { site: number; path: string; fresh: unknown }) {
    const versions = useVersions(site, path, fresh);
    const [open, setOpen] = useState<number | null>(null);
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
                    <span className="shrink-0 text-muted-foreground">{aboutVersion(version)}</span>
                </button>
            ))}
            <Button variant="secondary" className="mt-1.5" onClick={() => setOpen(versions[0].id)}>
                <GitCompare className="size-[15px]" /> Comparar versiones
            </Button>
            <Dialog open={open !== null} onOpenChange={(open) => !open && setOpen(null)}>
                <DialogContent className="h-[85vh] grid-rows-[auto_minmax(0,1fr)_auto] sm:max-w-5xl">
                    {open !== null && (
                        <CompareVersions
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
