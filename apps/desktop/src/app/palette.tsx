import { useMemo, useRef, useState, type ReactNode } from 'react';
import type { Entry } from '@stowbay/api';
import { Button } from '@stowbay/ui/button';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@stowbay/ui/command';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@stowbay/ui/dialog';
import { Kbd } from '@stowbay/ui/kbd';
import {
    Download,
    FilePlus,
    FolderPlus,
    FolderUp,
    LayoutGrid,
    List,
    Newspaper,
    Plus,
    RefreshCw,
    Search,
    Settings,
    Upload,
} from 'lucide-react';
import { useTheme } from 'next-themes';
import { pickAndUpload } from '@/modules/files/actions';
import { ask, refresh, setView, useFiles, visit } from '@/modules/files/store';
import { THEMES } from '@/modules/settings/themes';
import { SiteBadge } from '@/modules/sites/components/site-badge';
import { connect, editSite, useSites } from '@/modules/sites/store';
import { lookNow, openNotes } from '@/modules/updates/store';
import { FileIcon } from '@/shared/components/file-icon';
import { displayName } from '@/shared/format';
import { goTo, showTab } from '@/shared/navigation';
import { focusContent } from '@/shared/overlay';
import { join } from '@/shared/path';
import { search } from '@/shared/search';
import { shortcutText, useShortcuts, type ShortcutId } from '@/shared/shortcuts';
import { goToSection, SECTIONS, type Place } from './sidebar';

const TITLE = 'Buscar archivos o comandos';
/** Files that are shown. Whoever does not see theirs writes a bit more. */
const MOST = 50;

/** The files, the sites and what can be done, by their name. */
export function Palette() {
    const [open, setOpen] = useState(false);
    const chosen = useRef<() => void>(undefined);
    useShortcuts({ search: () => setOpen(true) });
    return (
        <>
            <Button
                variant="outline"
                aria-label={TITLE}
                className="ml-auto h-[30px] w-[270px] min-w-0 shrink justify-start gap-2 pr-2 pl-2.5 font-normal text-muted-foreground max-[1100px]:w-auto max-[1100px]:shrink-0 max-[1100px]:px-2"
                onClick={() => setOpen(true)}
            >
                <Search className="size-3.5" />
                <span className="flex-1 truncate text-left max-[1100px]:hidden">{TITLE}</span>
                <Kbd className="max-[1100px]:hidden">{shortcutText('search')}</Kbd>
            </Button>
            <Dialog open={open} onOpenChange={setOpen}>
                <DialogContent
                    showCloseButton={false}
                    className="mt-[12vh] gap-0 self-start overflow-hidden p-0 sm:max-w-xl"
                    // What was chosen goes after giving the focus back: it may take it somewhere else.
                    onCloseAutoFocus={() => {
                        focusContent();
                        chosen.current?.();
                        chosen.current = undefined;
                    }}
                >
                    <DialogTitle className="sr-only">{TITLE}</DialogTitle>
                    <DialogDescription className="sr-only">Escribe una parte del nombre.</DialogDescription>
                    <Results
                        choose={(run) => {
                            chosen.current = run;
                            setOpen(false);
                        }}
                    />
                </DialogContent>
            </Dialog>
        </>
    );
}

interface Item {
    /** One of each. */
    id: string;
    icon: ReactNode;
    name: string;
    /** Other words that it can be found by. */
    about?: string;
    detail?: string;
    shortcut?: ShortcutId;
    run: () => void;
}

function Results({ choose }: { choose: (run: () => void) => void }) {
    const [query, setQuery] = useState('');
    // As they were when it opened.
    const [files] = useState(seenFiles);
    const { theme, setTheme } = useTheme();
    const [groups] = useState(() => [...commands(), themes(theme, setTheme)]);
    const found = useMemo(
        () =>
            query.trim()
                ? search(files, query, (file) => file.folder)
                      .slice(0, MOST)
                      .map(toItem)
                : [],
        [files, query]
    );
    const all: [string, Item[]][] = [
        ['Archivos de las carpetas que ya abriste', found],
        ...groups.map(([title, items]): [string, Item[]] => [title, search(items, query, (item) => item.about ?? '')]),
    ];
    return (
        // What is found, and in what order, is decided here.
        <Command shouldFilter={false} vimBindings={false} label={TITLE}>
            <CommandInput placeholder={TITLE} value={query} onValueChange={setQuery} />
            <CommandList className="max-h-[min(26rem,60vh)]">
                <CommandEmpty>Nada se llama así. Los archivos se buscan en las carpetas que ya abriste.</CommandEmpty>
                {all.map(
                    ([title, items]) =>
                        items.length > 0 && (
                            <CommandGroup key={title} heading={title}>
                                {items.map((item) => (
                                    <CommandItem key={item.id} value={item.id} onSelect={() => choose(item.run)}>
                                        {item.icon}
                                        <span className="max-w-3/4 shrink-0 truncate">{displayName(item.name)}</span>
                                        <span className="min-w-0 flex-1 truncate text-right text-xs text-muted-foreground">
                                            {item.detail}
                                        </span>
                                        {item.shortcut && <Kbd>{shortcutText(item.shortcut)}</Kbd>}
                                    </CommandItem>
                                ))}
                            </CommandGroup>
                        )
                )}
            </CommandList>
        </Command>
    );
}

interface Found {
    name: string;
    folder: string;
    entry: Entry;
}

/** The files of the folders that were opened, first those of the one on screen. FTP cannot search in the others. */
function seenFiles(): Found[] {
    const { path, folders } = useFiles.getState();
    return [...new Set([path, ...Object.keys(folders)])].flatMap((folder) =>
        (folders[folder]?.folder?.entries ?? []).map((entry) => ({ name: entry.name, folder, entry }))
    );
}

/** A folder is opened, and a file is shown selected in its own. */
const toItem = ({ name, folder, entry }: Found): Item => ({
    id: join(folder, name),
    icon: <FileIcon entry={entry} />,
    name,
    detail: displayName(folder),
    run: () => (entry.folder ? visit(join(folder, name)) : visit(folder, name)),
});

const themes = (now: string | undefined, change: (theme: string) => void): [title: string, items: Item[]] => [
    'Tema',
    THEMES.map(({ value, name, icon: Icon }) => ({
        id: `theme:${value}`,
        icon: <Icon />,
        name,
        about: 'cambiar tema modo colores apariencia',
        detail: value === now ? 'El de ahora' : undefined,
        run: () => change(value),
    })),
];

/** What can be done now, by groups. */
function commands(): [title: string, items: Item[]][] {
    const { site, sites, status } = useSites.getState();
    const grid = useFiles.getState().view === 'grid';
    // With the folder on screen, to see what happens.
    const here = (run: () => void) => () => {
        showTab(null);
        run();
    };
    const inFolder: Item[] = [
        {
            id: 'uploadFiles',
            icon: <Upload />,
            name: 'Subir archivos…',
            run: here(() => void pickAndUpload('files')),
        },
        {
            id: 'uploadFolder',
            icon: <FolderUp />,
            name: 'Subir una carpeta…',
            run: here(() => void pickAndUpload('folder')),
        },
        {
            id: 'newFolder',
            icon: <FolderPlus />,
            name: 'Nueva carpeta',
            about: 'crear',
            run: here(() => ask({ kind: 'newFolder' })),
        },
        {
            id: 'newFile',
            icon: <FilePlus />,
            name: 'Nuevo archivo',
            about: 'crear',
            run: here(() => ask({ kind: 'newFile' })),
        },
        { id: 'refresh', icon: <RefreshCw />, name: 'Actualizar la carpeta', shortcut: 'refresh', run: here(refresh) },
        {
            id: 'view',
            icon: grid ? <List /> : <LayoutGrid />,
            name: grid ? 'Ver como lista' : 'Ver como cuadrícula',
            run: here(() => setView(grid ? 'list' : 'grid')),
        },
    ];
    const places = (Object.keys(SECTIONS) as Place[]).map((id): Item => {
        const { name, icon: Icon } = SECTIONS[id];
        return { id: `section:${id}`, icon: <Icon />, name, about: 'ir a', run: () => goToSection(id) };
    });
    const others = (sites ?? []).filter((other) => other.id !== site?.id);
    return [
        [
            'Acciones',
            [
                ...(status === 'connected' ? inFolder : []),
                {
                    id: 'addSite',
                    icon: <Plus />,
                    name: 'Añadir un sitio',
                    about: 'crear nuevo',
                    run: () => editSite(null),
                },
                {
                    id: 'look',
                    icon: <Download />,
                    name: 'Buscar actualizaciones',
                    about: 'versión nueva',
                    run: () => void lookNow(),
                },
            ],
        ],
        [
            'Ir a',
            [
                ...places,
                {
                    id: 'section:settings',
                    icon: <Settings />,
                    name: 'Ajustes',
                    about: 'ir a apariencia tema avisos atajos segundo plano acerca de',
                    shortcut: 'settings',
                    run: () => goTo('settings'),
                },
                {
                    id: 'section:notes',
                    icon: <Newspaper />,
                    name: 'Novedades',
                    about: 'ir a versión',
                    run: () => openNotes('this'),
                },
            ],
        ],
        [
            'Cambiar de sitio',
            others.map((other) => ({
                id: `site:${other.id}`,
                icon: <SiteBadge site={other} />,
                name: other.name,
                about: `abrir sitio ${other.host}`,
                run: () => void connect(other),
            })),
        ],
    ];
}
