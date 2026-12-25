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
import { SiteBadge } from './site-badge';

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
                        <SiteBadge site={site} />
                        <span className="truncate">{site.name}</span>
                        <ChevronDown className="size-3.5 text-muted-foreground" />
                    </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent className="w-60">
                    {sites?.map((other) => (
                        <DropdownMenuItem key={other.id} onSelect={() => other.id !== site.id && connect(other)}>
                            <SiteBadge site={other} />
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
