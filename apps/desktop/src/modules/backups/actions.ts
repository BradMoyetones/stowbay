// What the person does with the backups of the open site. If it does not work, it says so.
import { api, toApiError, type Chosen, type Schedule } from '@stowbay/api';
import { toast } from 'sonner';
import { siteId } from '@/modules/sites/store';
import { goTo } from '@/shared/navigation';
import { tell } from '@/shared/notify';
import { ask, loadBackups, useBackups } from './store';

async function act(action: Promise<unknown>) {
    try {
        await action;
        await loadBackups();
    } catch (error) {
        tell('No se pudo hacer', error);
    }
}

export const start = (accept = false) => act(api.backups.start(siteId(), accept));
export const stop = () => act(api.backups.stop(siteId()));
export const forget = () => act(api.backups.forget(siteId()));
export const reveal = () => act(api.backups.reveal(siteId()));

/** The site has another address, but it is the same server. */
export const follow = () => {
    const site = siteId();
    return act(api.backups.follow(site).then(() => api.backups.start(site)));
};

/** Rejects with an `ApiError` if they cannot be prepared like that. */
export async function create(remote: string, parent: string, schedule: Schedule) {
    await api.backups.create(siteId(), remote, parent, schedule);
    await loadBackups();
}

export async function reschedule(schedule: Schedule) {
    await api.backups.reschedule(siteId(), schedule);
    await loadBackups();
}

/** Null if the person changes their mind. */
export const pickFolder = () => api.system.pickFolder('Elige dónde guardar las copias');

/** The person says where the folder of the copies is now. */
export async function relocate() {
    const site = siteId();
    const folder = await api.system.pickFolder('Elige la carpeta donde están las copias');
    if (folder) await act(api.backups.relocate(site, folder));
}

export const readChanges = (run: number) => api.backups.changes(run);
export const readLeftOut = (run: number) => api.backups.leftOut(run);
export const readFolder = (run: number, path: string) => api.backups.folder(run, path);

/** Looks at what would change on the server, and asks. */
export async function askToRestore(title: string, chosen: Chosen) {
    const question = { kind: 'restore' as const, title, chosen };
    ask(question);
    const answer = await api.backups.prepare(siteId(), chosen).then(
        (preview) => ({ preview }),
        (error) => ({ problem: toApiError(error) })
    );
    // Meanwhile the person may have changed their mind.
    if (useBackups.getState().question === question) ask({ ...question, ...answer });
}

export async function restore(preview: number) {
    const id = toast.loading('Preparando lo que elegiste…');
    try {
        await api.backups.accept(siteId(), preview);
        toast.success('Subiendo lo que elegiste', {
            id,
            action: { label: 'Ver', onClick: () => goTo('transfers') },
        });
    } catch (error) {
        toast.dismiss(id);
        tell('No se pudo restaurar', error);
    }
}
