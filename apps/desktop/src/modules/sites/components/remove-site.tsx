import { useState } from 'react';
import { toApiError, type ApiError, type Site } from '@stowbay/api';
import { Button } from '@stowbay/ui/button';
import { DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@stowbay/ui/dialog';
import { unsaved } from '@/modules/editor/store';
import { Problem } from '@/shared/components/problem';
import { count } from '@/shared/format';
import { removeSite } from '../store';

/** Asks before forgetting a site. */
export function RemoveSite({ site, close }: { site: Site; close: () => void }) {
    const [problem, setProblem] = useState<ApiError | null>(null);
    const lost = unsaved().filter((doc) => doc.site === site.id).length;
    const remove = () => removeSite(site).then(close, (error) => setProblem(toApiError(error)));
    return (
        <>
            <DialogHeader>
                <DialogTitle>¿Quitar {site.name} de Stowbay?</DialogTitle>
                <DialogDescription>
                    Se borran de este equipo sus datos, su contraseña y las versiones guardadas de sus archivos. Sus
                    copias de seguridad se quedan en su carpeta, y en el servidor no se toca nada.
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
