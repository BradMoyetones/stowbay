import { useState } from 'react';
import { toApiError, type ApiError, type Site } from '@stowbay/api';
import { Button } from '@stowbay/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@stowbay/ui/dialog';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from '@stowbay/ui/dropdown-menu';
import { Check, ChevronDown, Pencil, Plus, Trash2 } from 'lucide-react';
import { removeAll, unsaved } from '@/editor';
import { count } from '@/lib/format';
import { connect, removeSite, useStore } from '@/store';
import { Problem } from './problem';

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
    const sites = useStore((s) => s.sites);
    const site = useStore((s) => s.site);
    const [removing, setRemoving] = useState<Site | null>(null);
    if (!site) return null;
    const edit = (site: Site | null) => useStore.setState({ form: { site } });

    return (
        <>
            <DropdownMenu>
                <DropdownMenuTrigger className="inline-flex h-[30px] max-w-60 shrink-0 items-center gap-2 rounded-lg border bg-background pr-2.5 pl-1.5 font-medium outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/50">
                    <Badge site={site} />
                    <span className="truncate">{site.name}</span>
                    <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" />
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
                    <DropdownMenuItem onSelect={() => edit(null)}>
                        <Plus /> Añadir un sitio
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => edit(site)}>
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

function RemoveSite({ site, close }: { site: Site; close: () => void }) {
    const [problem, setProblem] = useState<ApiError | null>(null);
    const lost = unsaved().filter((doc) => doc.site === site.id).length;
    const remove = () =>
        removeSite(site).then(
            () => {
                removeAll(site.id!);
                close();
            },
            (error) => setProblem(toApiError(error))
        );
    return (
        <>
            <DialogHeader>
                <DialogTitle>¿Quitar {site.name} de Stowbay?</DialogTitle>
                <DialogDescription>
                    Se borran de este equipo sus datos, su contraseña y las versiones guardadas de sus archivos. En el
                    servidor no se toca nada.
                    {lost > 0 && ` Vas a perder lo que no has guardado en ${count(lost, 'archivo', 'archivos')}.`}
                </DialogDescription>
            </DialogHeader>
            {problem && <Problem error={problem} />}
            <DialogFooter>
                <Button variant="ghost" onClick={close}>
                    Cancelar
                </Button>
                <Button variant="destructive" onClick={remove}>
                    Quitar el sitio
                </Button>
            </DialogFooter>
        </>
    );
}
