import { cn } from 'cn';
import { ArchiveRestore, ArrowUpDown, Files, Trash2, type LucideIcon } from 'lucide-react';
import { FolderTree } from '@/modules/files/components/folder-tree';
import { ConnectionCard } from '@/modules/sites/components/connection-card';
import { useSites } from '@/modules/sites/store';
import { isPending, useTransfers } from '@/modules/transfers/store';
import { goTo, showTab, useNavigation, type Section } from '@/shared/navigation';

const SECTIONS: Record<Section, { name: string; icon: LucideIcon }> = {
    files: { name: 'Archivos', icon: Files },
    transfers: { name: 'Transferencias', icon: ArrowUpDown },
    backups: { name: 'Copias de seguridad', icon: ArchiveRestore },
    trash: { name: 'Papelera', icon: Trash2 },
};

/** Going to the files when they are already on screen leaves the open file and shows the folder. */
const go = (section: Section) =>
    section === 'files' && useNavigation.getState().section === section ? showTab(null) : goTo(section);

export function Sidebar() {
    const section = useNavigation((s) => s.section);
    const pending = useTransfers((s) => s.transfers.filter(isPending).length);
    const site = useSites((s) => s.site);
    const connected = useSites((s) => s.status === 'connected');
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
                            onClick={() => go(id)}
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
                            {id === 'transfers' && pending > 0 && (
                                <span className="ml-auto rounded-full bg-secondary px-[7px] py-0.5 text-[11px] leading-[14px] font-semibold text-secondary-foreground tabular-nums">
                                    {pending}
                                </span>
                            )}
                        </button>
                    );
                })}
            </nav>
            {site && connected ? (
                <>
                    <h2 className="px-2.5 pt-[18px] pb-2 text-xs font-medium text-muted-foreground">Carpetas</h2>
                    <FolderTree key={site.id} />
                </>
            ) : (
                <div className="flex-1" />
            )}
            <ConnectionCard />
        </div>
    );
}
