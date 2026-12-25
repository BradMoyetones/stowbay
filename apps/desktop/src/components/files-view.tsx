import { useEffect } from 'react';
import { Button } from '@stowbay/ui/button';
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from '@stowbay/ui/empty';
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from '@stowbay/ui/resizable';
import { cn } from 'cn';
import {
    ArrowLeft,
    ArrowRight,
    ChevronRight,
    FolderUp,
    LoaderCircle,
    Plus,
    RefreshCw,
    TriangleAlert,
} from 'lucide-react';
import { displayName } from '@/lib/format';
import { ancestors, baseName } from '@/lib/path';
import { explain } from '@/lib/problems';
import { goBack, goForward, goUp, refresh, useStore, visit } from '@/store';
import { ConnectionProblem } from './connection-problem';
import { FileDetails } from './file-details';
import { FileList } from './file-list';

const RETRY = 10_000;

export function FilesView() {
    const sites = useStore((s) => s.sites);
    const site = useStore((s) => s.site);
    const status = useStore((s) => s.status);
    if (!sites) return null;
    if (!site) return <NoSites />;
    if (status === 'connecting') return <Working text={`Conectando con ${site.name}…`} />;
    if (status === 'failed') return <ConnectionProblem key={site.id} />;
    return <Browser />;
}

function NoSites() {
    return (
        <Empty>
            <EmptyHeader>
                <EmptyTitle>Todavía no hay ningún sitio</EmptyTitle>
                <EmptyDescription>Añade la cuenta FTP de tu hosting para ver sus archivos.</EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
                <Button onClick={() => useStore.setState({ form: { site: null } })}>
                    <Plus /> Añadir un sitio
                </Button>
            </EmptyContent>
        </Empty>
    );
}

function Working({ text }: { text: string }) {
    return (
        <div role="status" className="grid flex-1 place-items-center text-muted-foreground">
            <span className="flex items-center gap-2.5">
                <LoaderCircle className="size-4 animate-spin" />
                {text}
            </span>
        </div>
    );
}

function Browser() {
    const path = useStore((s) => s.path);
    const state = useStore((s) => s.folders[s.path]);
    const offline = useStore((s) => s.offline);
    useNavigationKeys();
    // It comes back by itself when the server or the network do.
    useEffect(() => {
        if (!offline) return;
        const timer = setInterval(refresh, RETRY);
        return () => clearInterval(timer);
    }, [offline]);
    const { folder, loading, error } = state ?? { loading: true };

    let content;
    if (folder?.entries.length) {
        content = (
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
    } else if (error) {
        content = (
            <Empty>
                <EmptyHeader>
                    <EmptyTitle>No se pudo abrir la carpeta</EmptyTitle>
                    <EmptyDescription className="wrap-anywhere select-text">
                        {explain(error)} {error.detail}
                    </EmptyDescription>
                </EmptyHeader>
                <EmptyContent>
                    <Button variant="secondary" onClick={refresh}>
                        <RefreshCw /> Reintentar
                    </Button>
                </EmptyContent>
            </Empty>
        );
    } else if (folder) {
        content = (
            <Empty>
                <EmptyHeader>
                    <EmptyTitle>Esta carpeta está vacía</EmptyTitle>
                </EmptyHeader>
            </Empty>
        );
    } else {
        content = <Working text="Abriendo la carpeta…" />;
    }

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
            <PasswordNotSaved />
            <div key={path} className="flex min-h-0 flex-1">
                {content}
            </div>
        </div>
    );
}

function PasswordNotSaved() {
    const lost = useStore((s) => s.passwordLost);
    if (!lost) return null;
    return <Notice text="Tu sistema no dejó guardar la contraseña. Te la pediremos cada vez que abras Stowbay." />;
}

function Notice({ text }: { text: string }) {
    return (
        <div
            role="status"
            className="mx-3.5 mt-3 flex shrink-0 items-center gap-3 rounded-xl bg-warning/10 px-3.5 py-2.5 text-[13.5px]"
        >
            <TriangleAlert className="size-[17px] shrink-0 text-warning" />
            {text}
        </div>
    );
}

function Toolbar({ loading }: { loading: boolean }) {
    const path = useStore((s) => s.path);
    const siteName = useStore((s) => s.site!.name);
    const canGoBack = useStore((s) => s.back.length > 0);
    const canGoForward = useStore((s) => s.forward.length > 0);
    const steps = ancestors(path);
    return (
        <div className="flex h-[53px] shrink-0 items-center gap-1 border-b px-3">
            <Button variant="ghost" size="icon" aria-label="Atrás" disabled={!canGoBack} onClick={goBack}>
                <ArrowLeft />
            </Button>
            <Button variant="ghost" size="icon" aria-label="Adelante" disabled={!canGoForward} onClick={goForward}>
                <ArrowRight />
            </Button>
            <Button variant="ghost" size="icon" aria-label="Subir un nivel" disabled={path === '/'} onClick={goUp}>
                <FolderUp />
            </Button>
            {/* When it does not fit, the start is what gets hidden. */}
            <nav aria-label="Ruta" className="ml-2.5 flex min-w-0 flex-1 justify-end overflow-hidden">
                <ol className="mr-auto flex shrink-0 items-center gap-1.5 text-muted-foreground">
                    {steps.map((step, i) => (
                        <li key={step} className="flex items-center gap-1.5">
                            {i > 0 && <ChevronRight className="size-[13px] shrink-0" />}
                            <button
                                type="button"
                                aria-current={step === path ? 'page' : undefined}
                                onClick={() => visit(step)}
                                className={cn(
                                    'max-w-60 truncate rounded-sm outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50',
                                    step === path && 'font-medium text-foreground'
                                )}
                            >
                                {displayName(baseName(step)) || siteName}
                            </button>
                        </li>
                    ))}
                </ol>
            </nav>
            <Button variant="ghost" size="icon" aria-label="Actualizar" onClick={refresh}>
                <RefreshCw className={cn(loading && 'animate-spin')} />
            </Button>
        </div>
    );
}

function useNavigationKeys() {
    useEffect(() => {
        const onKeyDown = (event: KeyboardEvent) => {
            if ((event.target as Element).closest('input, [role=dialog], [role=alertdialog]')) return;
            if (event.altKey && event.key === 'ArrowLeft') goBack();
            else if (event.altKey && event.key === 'ArrowRight') goForward();
            else if (event.key === 'Backspace') goUp();
            else return;
            event.preventDefault();
        };
        // The side buttons of the mouse.
        const onMouseUp = (event: MouseEvent) => {
            if (event.button === 3) goBack();
            else if (event.button === 4) goForward();
            else return;
            event.preventDefault();
        };
        window.addEventListener('keydown', onKeyDown);
        window.addEventListener('mouseup', onMouseUp);
        return () => {
            window.removeEventListener('keydown', onKeyDown);
            window.removeEventListener('mouseup', onMouseUp);
        };
    }, []);
}
