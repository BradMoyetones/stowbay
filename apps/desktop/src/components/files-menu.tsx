import type { ReactNode } from 'react';
import {
    ContextMenu,
    ContextMenuContent,
    ContextMenuItem,
    ContextMenuSeparator,
    ContextMenuShortcut,
    ContextMenuTrigger,
} from '@stowbay/ui/context-menu';
import { Download, FolderOpen, FolderPlus, FolderUp, Pencil, RefreshCw, Trash2, Upload } from 'lucide-react';
import { askToTrash, download, pickAndUpload, selection } from '@/files';
import { join } from '@/lib/path';
import { refresh, useStore, visit, type Question } from '@/store';

const ask = (question: Question) => useStore.setState({ question });

/** The menu of the right button: of what is selected or, without anything, of the open folder. */
export function FilesMenu({ children }: { children: ReactNode }) {
    return (
        <ContextMenu>
            <ContextMenuTrigger asChild>{children}</ContextMenuTrigger>
            <ContextMenuContent>
                <Items />
            </ContextMenuContent>
        </ContextMenu>
    );
}

function Items() {
    const path = useStore((s) => s.path);
    // It does not change while the menu is open.
    const entries = selection();
    const [entry] = entries;
    if (!entry) {
        return (
            <>
                <ContextMenuItem onSelect={() => void pickAndUpload('files')}>
                    <Upload /> Subir archivos…
                </ContextMenuItem>
                <ContextMenuItem onSelect={() => void pickAndUpload('folder')}>
                    <FolderUp /> Subir una carpeta…
                </ContextMenuItem>
                <ContextMenuItem onSelect={() => ask({ kind: 'newFolder' })}>
                    <FolderPlus /> Nueva carpeta
                </ContextMenuItem>
                <ContextMenuSeparator />
                <ContextMenuItem onSelect={() => void refresh()}>
                    <RefreshCw /> Actualizar <ContextMenuShortcut>F5</ContextMenuShortcut>
                </ContextMenuItem>
            </>
        );
    }
    const alone = entries.length === 1;
    return (
        <>
            {alone && entry.folder && (
                <ContextMenuItem onSelect={() => visit(join(path, entry.name))}>
                    <FolderOpen /> Abrir <ContextMenuShortcut>Entrar</ContextMenuShortcut>
                </ContextMenuItem>
            )}
            <ContextMenuItem onSelect={() => void download(entries)}>
                <Download /> Bajar…
            </ContextMenuItem>
            {alone && (
                <ContextMenuItem onSelect={() => ask({ kind: 'rename', entry })}>
                    <Pencil /> Cambiar nombre <ContextMenuShortcut>F2</ContextMenuShortcut>
                </ContextMenuItem>
            )}
            <ContextMenuSeparator />
            <ContextMenuItem variant="destructive" onSelect={() => askToTrash(entries)}>
                <Trash2 /> Mover a la papelera <ContextMenuShortcut>Supr</ContextMenuShortcut>
            </ContextMenuItem>
        </>
    );
}
