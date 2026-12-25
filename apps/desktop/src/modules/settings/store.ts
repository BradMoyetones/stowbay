// What the person chose for the whole app.
import { api, type Place, type Settings } from '@stowbay/api';
import { create } from 'zustand';
import { tell } from '@/shared/notify';

/** Until they are read, nothing is announced and closing the window closes the app. */
export const useSettings = create<Settings>(() => ({
    background: false,
    autostart: false,
    notify_backups: false,
    notify_problems: false,
    notify_transfers: false,
}));

const { getState: get, setState: set } = useSettings;

export const loadSettings = () =>
    api.settings.get().then(set, (error) => tell('No se pudieron leer los ajustes', error));

export async function change(chosen: Partial<Settings>) {
    const before = get();
    set(chosen);
    try {
        await api.settings.save({ ...before, ...chosen });
    } catch (error) {
        set(before);
        tell('No se pudo guardar el ajuste', error);
    }
}

type Kind = 'notify_backups' | 'notify_problems' | 'notify_transfers';

/** A notice of the system, if the person wants it and is not looking at the app. A click on it goes to `place`. */
export async function notify(kind: Kind, title: string, text: string, place: Place) {
    if (get()[kind] && !(await api.system.isInFront())) await api.system.notify(title, text, place);
}

/** To see how they look, and whether the system lets them through. */
export const tryNotice = () =>
    api.system
        .notify('Así te avisa Stowbay', 'Al hacer clic en un aviso se abre lo que pasó.')
        .catch((error) => tell('No se pudo enviar el aviso', error));
