import { useEffect } from 'react';
import type { ApiError, Folder } from '@stowbay/api';
import { Button } from '@stowbay/ui/button';
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from '@stowbay/ui/resizable';
import { cn } from 'cn';
import { RefreshCw } from 'lucide-react';
import { useSites } from '@/modules/sites/store';
import { TransfersPanel } from '@/modules/transfers/components/transfers-panel';
import { Message } from '@/shared/components/message';
import { Notice } from '@/shared/components/notice';
import { Working } from '@/shared/components/working';
import { nameOf } from '@/shared/format';
import { explain, explainAll } from '@/shared/problems';
import { useShortcuts } from '@/shared/shortcuts';
import { goBack, goForward, goUp, refresh, useFiles } from '../store';
import { useFileDrop } from '../use-file-drop';
import { FileDetails } from './file-details';
import { FileList } from './file-list';
import { FilesMenu } from './files-menu';
import { Toolbar } from './toolbar';

const RETRY = 10_000;

/** The open folder. */
export function Browser() {
    const path = useFiles((s) => s.path);
    const state = useFiles((s) => s.folders[s.path]);
    const offline = useSites((s) => s.offline);
    const passwordLost = useSites((s) => s.passwordLost);
    const dropping = useFiles((s) => s.dropping);
    useShortcuts({ back: goBack, forward: goForward, up: goUp });
    useMouseButtons();
    useFileDrop();
    // It comes back by itself when the server or the network do.
    useEffect(() => {
        if (!offline) return;
        const timer = setInterval(refresh, RETRY);
        return () => clearInterval(timer);
    }, [offline]);
    const { folder, loading, error } = state ?? { loading: true };

    return (
        <div className="flex min-w-0 flex-1 flex-col">
            <Toolbar loading={loading} />
            {folder && error && (
                <Notice text={`No se pudo actualizar: esto es lo último que se vio. ${explain(error)}`} />
            )}
            {folder?.truncated && (
                <Notice text="Faltan archivos: el servidor solo enseña los primeros 10.000 de cada carpeta." />
            )}
            {!!folder?.unreadable && (
                <Notice
                    text={
                        folder.unreadable === 1
                            ? 'Hay 1 elemento que no se pudo leer y no está en la lista.'
                            : `Hay ${folder.unreadable} elementos que no se pudieron leer y no están en la lista.`
                    }
                />
            )}
            {passwordLost && (
                <Notice text="Tu sistema no dejó guardar la contraseña. Te la pediremos cada vez que abras Stowbay." />
            )}
            <div
                key={path}
                data-folder={path}
                className={cn(
                    'relative flex min-h-0 flex-1',
                    dropping === path &&
                        'after:pointer-events-none after:absolute after:inset-1.5 after:rounded-xl after:bg-primary/5 after:ring-2 after:ring-primary'
                )}
            >
                <Content folder={folder} error={error} />
                {dropping !== null && (
                    <p
                        role="status"
                        className="pointer-events-none absolute inset-x-0 bottom-6 z-10 mx-auto w-fit max-w-4/5 truncate rounded-xl bg-primary px-3.5 py-2 font-medium text-primary-foreground"
                    >
                        Suelta para subir a {nameOf(dropping) || 'la carpeta principal'}
                    </p>
                )}
            </div>
            <TransfersPanel />
        </div>
    );
}

function Content({ folder, error }: { folder?: Folder; error?: ApiError }) {
    if (folder?.entries.length) {
        return (
            <ResizablePanelGroup>
                <ResizablePanel minSize={380}>
                    <FileList entries={folder.entries} />
                </ResizablePanel>
                <ResizableHandle />
                <ResizablePanel defaultSize={292} minSize={220} maxSize={480} groupResizeBehavior="preserve-pixel-size">
                    <FileDetails entries={folder.entries} />
                </ResizablePanel>
            </ResizablePanelGroup>
        );
    }
    if (error) {
        return (
            <Message title="No se pudo abrir la carpeta" text={explainAll(error)}>
                <Button variant="secondary" onClick={refresh}>
                    <RefreshCw /> Reintentar
                </Button>
            </Message>
        );
    }
    if (!folder) return <Working text="Abriendo la carpeta…" />;
    return (
        <FilesMenu>
            <div className="flex flex-1">
                <Message title="Esta carpeta está vacía" text="Arrastra aquí los archivos que quieras subir." />
            </div>
        </FilesMenu>
    );
}

/** Those at its side go back and forward. */
function useMouseButtons() {
    useEffect(() => {
        const onMouseUp = (event: MouseEvent) => {
            if (event.button === 3) goBack();
            else if (event.button === 4) goForward();
            else return;
            event.preventDefault();
        };
        window.addEventListener('mouseup', onMouseUp);
        return () => window.removeEventListener('mouseup', onMouseUp);
    }, []);
}
