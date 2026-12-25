import { ArchiveRestore, ArrowUpDown, Files, LoaderCircle, Trash2, type LucideIcon } from 'lucide-react';
import { useBackups } from '@/modules/backups/store';
import { FolderTree } from '@/modules/files/components/folder-tree';
import { ConnectionCard } from '@/modules/sites/components/connection-card';
import { useSites } from '@/modules/sites/store';
import { isPending, useTransfers } from '@/modules/transfers/store';
import { NavItem } from '@/shared/components/nav-item';
import { goTo, showTab, useNavigation, type Section } from '@/shared/navigation';

export type Place = Exclude<Section, 'settings' | 'notes'>;

export const SECTIONS: Record<Place, { name: string; icon: LucideIcon }> = {
    files: { name: 'Archivos', icon: Files },
    transfers: { name: 'Transferencias', icon: ArrowUpDown },
    backups: { name: 'Copias de seguridad', icon: ArchiveRestore },
    trash: { name: 'Papelera', icon: Trash2 },
};

/** Going to the files when they are already on screen leaves the open file and shows the folder. */
export const goToSection = (section: Place) =>
    section === 'files' && useNavigation.getState().section === section ? showTab(null) : goTo(section);

export function Sidebar() {
    const section = useNavigation((s) => s.section);
    const pending = useTransfers((s) => s.transfers.filter(isPending).length);
    const site = useSites((s) => s.site);
    const connected = useSites((s) => s.status === 'connected');
    const copying = useBackups((s) => !!site && !!s.progress[site.id!]);
    return (
        <div className="flex h-full flex-col gap-0.5 pt-2 pr-2.5 pb-3 pl-3">
            <nav aria-label="Secciones" className="flex flex-col gap-0.5">
                {(Object.keys(SECTIONS) as Place[]).map((id) => {
                    const { name, icon } = SECTIONS[id];
                    return (
                        <NavItem
                            key={id}
                            name={name}
                            icon={icon}
                            active={id === section}
                            onClick={() => goToSection(id)}
                        >
                            {id === 'transfers' && pending > 0 && (
                                <span className="ml-auto rounded-full bg-secondary px-[7px] py-0.5 text-[11px] leading-[14px] font-semibold text-secondary-foreground tabular-nums">
                                    {pending}
                                </span>
                            )}
                            {id === 'backups' && copying && (
                                <LoaderCircle
                                    aria-label="Copiando"
                                    className="ml-auto size-3.5 shrink-0 animate-spin"
                                />
                            )}
                        </NavItem>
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
