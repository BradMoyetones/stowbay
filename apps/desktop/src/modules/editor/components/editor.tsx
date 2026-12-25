import { useEffect } from 'react';
import { Button } from '@stowbay/ui/button';
import { Kbd } from '@stowbay/ui/kbd';
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from '@stowbay/ui/resizable';
import { GitCompare, LoaderCircle, Upload } from 'lucide-react';
import { visit } from '@/modules/files/store';
import { useSites } from '@/modules/sites/store';
import { Crumbs } from '@/shared/components/crumbs';
import { Notice } from '@/shared/components/notice';
import { ViewHeader } from '@/shared/components/view-header';
import { Working } from '@/shared/components/working';
import { nameOf } from '@/shared/format';
import { shortcutText, useShortcuts } from '@/shared/shortcuts';
import { remove } from '../open';
import { toggleComparing, useEditor, type Doc } from '../store';
import { check, save } from '../sync';
import { Code } from './code';
import { Comparison } from './comparison';
import { Conflict } from './conflict';
import { StatusBar } from './status-bar';

/** An open file. */
export function Editor({ doc }: { doc: Doc }) {
    const { id, path } = doc;
    const siteName = useSites((s) => s.site!.name);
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
            <ViewHeader className="pl-[18px]">
                <Crumbs root={siteName} path={path} file onVisit={visit} />
                <Button
                    variant="secondary"
                    aria-label="Comparar"
                    aria-pressed={comparing}
                    disabled={!doc.base}
                    className="@max-[520px]:size-8 @max-[520px]:px-0"
                    onClick={toggleComparing}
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
            </ViewHeader>
            {doc.theirs === 'missing' && (
                <Notice text="Este archivo ya no está en el servidor.">
                    <Button variant="ghost" size="sm" className="text-foreground" onClick={() => remove(id)}>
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
                <Working text={`Abriendo ${nameOf(path)}…`} />
            )}
            <StatusBar doc={doc} />
        </div>
    );
}
