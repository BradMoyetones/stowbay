import { useState } from 'react';
import type { Site } from '@stowbay/api';
import { Button } from '@stowbay/ui/button';
import { Dialog, DialogContent } from '@stowbay/ui/dialog';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from '@stowbay/ui/dropdown-menu';
import { Check, ChevronDown, Pencil, Plus, Trash2 } from 'lucide-react';
import { connect, editSite, useSites } from '../store';
import { RemoveSite } from './remove-site';

const COLORS = ['#e8590c', '#2f7de1', '#2b8a3e', '#9c36b5', '#c2255c', '#0c8599', '#a16207'];

function Badge({ site }: { site: Site }) {
    return (
        <span
            aria-hidden
            className="grid size-5 shrink-0 place-items-center rounded-[5px] text-[11px] font-bold text-white uppercase"
            style={{ background: COLORS[(site.id! - 1) % COLORS.length] }}
        >
            {site.name[0]}
        </span>
    );
}

export function SiteSwitcher() {
    const sites = useSites((s) => s.sites);
    const site = useSites((s) => s.site);
    const [removing, setRemoving] = useState<Site | null>(null);
    if (!site) return null;

    return (
        <>
            <DropdownMenu>
                <DropdownMenuTrigger asChild>
                    <Button variant="outline" className="h-[30px] max-w-60 gap-2 pr-2.5 pl-1.5">
                        <Badge site={site} />
                        <span className="truncate">{site.name}</span>
                        <ChevronDown className="size-3.5 text-muted-foreground" />
                    </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent className="w-60">
                    {sites?.map((other) => (
                        <DropdownMenuItem key={other.id} onSelect={() => other.id !== site.id && connect(other)}>
                            <Badge site={other} />
                            <span className="flex-1 truncate">{other.name}</span>
                            {other.id === site.id && <Check />}
                        </DropdownMenuItem>
                    ))}
                    <DropdownMenuSeparator />
                    <DropdownMenuItem onSelect={() => editSite(null)}>
                        <Plus /> Añadir un sitio
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => editSite(site)}>
                        <Pencil /> Editar este sitio
                    </DropdownMenuItem>
                    <DropdownMenuItem variant="destructive" onSelect={() => setRemoving(site)}>
                        <Trash2 /> Quitar este sitio
                    </DropdownMenuItem>
                </DropdownMenuContent>
            </DropdownMenu>
            <Dialog open={!!removing} onOpenChange={(open) => !open && setRemoving(null)}>
                <DialogContent role="alertdialog" showCloseButton={false}>
                    {removing && <RemoveSite site={removing} close={() => setRemoving(null)} />}
                </DialogContent>
            </Dialog>
        </>
    );
}
