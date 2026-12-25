import { Button } from '@stowbay/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@stowbay/ui/dropdown-menu';
import { cn } from 'cn';
import {
    ArrowLeft,
    ArrowRight,
    Files,
    Folder,
    FolderPlus,
    FolderUp,
    LayoutGrid,
    List,
    RefreshCw,
    Upload,
} from 'lucide-react';
import { useSites } from '@/modules/sites/store';
import { Crumbs } from '@/shared/components/crumbs';
import { IconButton } from '@/shared/components/icon-button';
import { ViewHeader } from '@/shared/components/view-header';
import { pickAndUpload } from '../actions';
import { ask, goBack, goForward, goUp, refresh, setView, useFiles, visit } from '../store';

const PRESSED = 'aria-pressed:bg-secondary aria-pressed:text-foreground';

/** Where the person is, and what can be done in the open folder. */
export function Toolbar({ loading }: { loading: boolean }) {
    const siteName = useSites((s) => s.site!.name);
    const path = useFiles((s) => s.path);
    const view = useFiles((s) => s.view);
    const canGoBack = useFiles((s) => s.back.length > 0);
    const canGoForward = useFiles((s) => s.forward.length > 0);
    return (
        <ViewHeader className="gap-1">
            <IconButton label="Atrás" disabled={!canGoBack} onClick={goBack}>
                <ArrowLeft />
            </IconButton>
            <IconButton label="Adelante" disabled={!canGoForward} onClick={goForward}>
                <ArrowRight />
            </IconButton>
            <IconButton label="Subir un nivel" disabled={path === '/'} onClick={goUp}>
                <FolderUp />
            </IconButton>
            <Crumbs root={siteName} path={path} onVisit={visit} className="ml-2.5" />
            <IconButton label="Actualizar" onClick={refresh}>
                <RefreshCw className={cn(loading && 'animate-spin')} />
            </IconButton>
            <IconButton
                label="Ver como lista"
                aria-pressed={view === 'list'}
                className={PRESSED}
                onClick={() => setView('list')}
            >
                <List />
            </IconButton>
            <IconButton
                label="Ver como cuadrícula"
                aria-pressed={view === 'grid'}
                className={PRESSED}
                onClick={() => setView('grid')}
            >
                <LayoutGrid />
            </IconButton>
            <Button
                variant="secondary"
                aria-label="Nueva carpeta"
                className="ml-1.5 @max-[620px]:size-8 @max-[620px]:px-0"
                onClick={() => ask({ kind: 'newFolder' })}
            >
                <FolderPlus /> <span className="@max-[620px]:hidden">Nueva carpeta</span>
            </Button>
            <DropdownMenu>
                <DropdownMenuTrigger asChild>
                    <Button className="ml-1">
                        <Upload /> Subir
                    </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-40">
                    <DropdownMenuItem onSelect={() => void pickAndUpload('files')}>
                        <Files /> Archivos…
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => void pickAndUpload('folder')}>
                        <Folder /> Una carpeta…
                    </DropdownMenuItem>
                </DropdownMenuContent>
            </DropdownMenu>
        </ViewHeader>
    );
}
