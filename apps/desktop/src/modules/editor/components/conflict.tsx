import { useMemo, useState } from 'react';
import { Button } from '@stowbay/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@stowbay/ui/dialog';
import { toast } from 'sonner';
import { Notice } from '@/shared/components/notice';
import { formatTimeOfDay, nameOf } from '@/shared/format';
import { baseName } from '@/shared/path';
import { merge } from '../lib/changes';
import { stateOf, useEditor, type Doc, type Theirs } from '../store';
import { resolve } from '../sync';
import { Diff } from './diff';

/** Whether both sides changed the same lines. */
export function useClash({ id, base, theirs }: Doc) {
    const other = theirs !== 'missing' ? theirs : null;
    const { doc: mine } = stateOf(id) ?? {};
    return useMemo(() => !!base && !!other && !!mine && !merge(base, mine, other.text), [base, other, mine]);
}

/** Someone else changed the file while there are changes here. */
export function Conflict({ doc, theirs }: { doc: Doc; theirs: Theirs }) {
    useEditor((s) => s.revision);
    const [reading, setReading] = useState(false);
    const clash = useClash(doc);
    const { modified } = theirs.file.seen;
    const when = modified === null ? '' : ` ${formatTimeOfDay(modified)}`;
    return (
        <Notice text={`Este archivo cambió en el servidor${when}, después de que lo abriste.`}>
            <Button
                variant="ghost"
                size="sm"
                className="text-foreground"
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
                        {nameOf(doc.path)} en el servidor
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
