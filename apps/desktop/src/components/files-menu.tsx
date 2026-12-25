import type { ReactNode } from 'react';
import {
    ContextMenu,
    ContextMenuContent,
    ContextMenuItem,
    ContextMenuSeparator,
    ContextMenuShortcut,
    ContextMenuTrigger,
} from '@stowbay/ui/context-menu';
import {
    Download,
    FilePlus,
    FolderOpen,
    FolderPlus,
    FolderUp,
    Pencil,
    RefreshCw,
    TextCursorInput,
    Trash2,
    Upload,
} from 'lucide-react';
import { askToTrash, canEdit, download, edit, pickAndUpload, selection } from '@/files';
import { join } from '@/lib/path';
import { shortcutText } from '@/shortcuts';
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
                <ContextMenuItem onSelect={() => ask({ kind: 'newFile' })}>
                    <FilePlus /> Nuevo archivo
                </ContextMenuItem>
                <ContextMenuSeparator />
                <ContextMenuItem onSelect={() => void refresh()}>
                    <RefreshCw /> Actualizar <ContextMenuShortcut>{shortcutText('refresh')}</ContextMenuShortcut>
                </ContextMenuItem>
            </>
        );
    }
    const alone = entries.length === 1;
    return (
        <>
            {alone && entry.folder && (
                <ContextMenuItem onSelect={() => visit(join(path, entry.name))}>
                    <FolderOpen /> Abrir <ContextMenuShortcut>{shortcutText('open')}</ContextMenuShortcut>
                </ContextMenuItem>
            )}
            {alone && canEdit(entry) && (
                <ContextMenuItem onSelect={() => void edit(entry)}>
                    <Pencil /> Editar <ContextMenuShortcut>{shortcutText('open')}</ContextMenuShortcut>
                </ContextMenuItem>
            )}
            <ContextMenuItem onSelect={() => void download(entries)}>
                <Download /> Bajar…
            </ContextMenuItem>
            {alone && (
                <ContextMenuItem onSelect={() => ask({ kind: 'rename', entry })}>
                    <TextCursorInput /> Cambiar nombre{' '}
                    <ContextMenuShortcut>{shortcutText('rename')}</ContextMenuShortcut>
                </ContextMenuItem>
            )}
            <ContextMenuSeparator />
            <ContextMenuItem variant="destructive" onSelect={() => askToTrash(entries)}>
                <Trash2 /> Mover a la papelera <ContextMenuShortcut>{shortcutText('trash')}</ContextMenuShortcut>
            </ContextMenuItem>
        </>
    );
}
