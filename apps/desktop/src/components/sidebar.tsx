import { cn } from 'cn';
import { ArchiveRestore, ArrowUpDown, Files, type LucideIcon } from 'lucide-react';

import { useStore } from '@/store';
import { ConnectionCard } from './connection-card';
import { FolderTree } from './folder-tree';

export type Section = 'files' | 'transfers' | 'backups';

export const SECTIONS: Record<Section, { name: string; icon: LucideIcon; empty?: { title: string; text: string } }> = {
    files: {
        name: 'Archivos',
        icon: Files,
    },
    transfers: {
        name: 'Transferencias',
        icon: ArrowUpDown,
        empty: { title: 'No hay nada en camino', text: 'Aquí verás lo que subes y lo que bajas.' },
    },
    backups: {
        name: 'Copias de seguridad',
        icon: ArchiveRestore,
        empty: { title: 'Todavía no hay copias', text: 'Aquí verás las copias de tus sitios.' },
    },
};

export function Sidebar({ section, onSelect }: { section: Section; onSelect: (section: Section) => void }) {
    const site = useStore((s) => s.site);
    const connected = useStore((s) => s.status === 'connected');
    return (
        <div className="flex h-full flex-col gap-0.5 pt-2 pr-2.5 pb-3 pl-3">
            <nav aria-label="Secciones" className="flex flex-col gap-0.5">
                {(Object.keys(SECTIONS) as Section[]).map((id) => {
                    const { name, icon: Icon } = SECTIONS[id];
                    const active = id === section;
                    return (
                        <button
                            key={id}
                            type="button"
                            aria-current={active ? 'page' : undefined}
                            onClick={() => onSelect(id)}
                            className={cn(
                                'flex h-[34px] shrink-0 items-center gap-2.5 rounded-lg px-2.5 font-medium outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring/50',
                                active
                                    ? 'bg-sidebar-accent text-sidebar-accent-foreground'
                                    : 'text-sidebar-foreground hover:bg-muted'
                            )}
                        >
                            <Icon
                                className={cn('size-4 shrink-0', active && 'text-sidebar-primary')}
                                strokeWidth={1.75}
                            />
                            <span className="truncate">{name}</span>
                        </button>
                    );
                })}
            </nav>
            {site && connected ? (
                <>
                    <h2 className="px-2.5 pt-[18px] pb-2 text-xs font-medium text-muted-foreground">Carpetas</h2>
                    {/* Going to a folder from another section shows the files. */}
                    <div className="flex min-h-0 flex-1 flex-col" onClick={() => onSelect('files')}>
                        <FolderTree key={site.id} />
                    </div>
                </>
            ) : (
                <div className="flex-1" />
            )}
            <ConnectionCard />
        </div>
    );
}
