import { Button } from '@stowbay/ui/button';
import { Plus } from 'lucide-react';
import { ConnectionProblem } from '@/modules/sites/components/connection-problem';
import { editSite, useSites } from '@/modules/sites/store';
import { Message } from '@/shared/components/message';
import { Working } from '@/shared/components/working';
import { Browser } from './browser';

/** The files of the open site or, if there is none, what is missing for it. */
export function FilesView() {
    const sites = useSites((s) => s.sites);
    const site = useSites((s) => s.site);
    const status = useSites((s) => s.status);
    if (!sites) return null;
    if (!site) {
        return (
            <Message
                title="Todavía no hay ningún sitio"
                text="Añade la cuenta FTP de tu hosting para ver sus archivos."
            >
                <Button onClick={() => editSite(null)}>
                    <Plus /> Añadir un sitio
                </Button>
            </Message>
        );
    }
    if (status === 'connecting') return <Working text={`Conectando con ${site.name}…`} />;
    if (status === 'failed') return <ConnectionProblem key={site.id} />;
    return <Browser />;
}
