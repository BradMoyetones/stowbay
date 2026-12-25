// The next version of Stowbay, and what is new in each one.
import { api, type NewVersion } from '@stowbay/api';
import { toast } from 'sonner';
import { create } from 'zustand';
import { isBusy, leave } from '@/modules/leaving/store';
import { goTo, useNavigation } from '@/shared/navigation';
import { tell } from '@/shared/notify';
import { isCovered } from '@/shared/overlay';

interface State {
    /** The one that is running. */
    version: string;
    /** One that can be installed. */
    next: NewVersion | null;
    /** `ready`: it has already arrived, and restarting installs it. */
    step: 'idle' | 'looking' | 'downloading' | 'ready';
    /** Whose notes are open in their tab. Null without that tab. */
    notes: 'this' | 'next' | null;
}

export const useUpdates = create<State>(() => ({ version: '', next: null, step: 'idle', notes: null }));

const { getState: get, setState: set } = useUpdates;

/** Stowbay can stay open for days next to the clock. */
const EVERY = 6 * 60 * 60 * 1000;
/** There is only one notice about this: each step takes the place of the one before. */
const NOTICE = { id: 'update', description: undefined, action: undefined, cancel: undefined, closeButton: false };

export async function watchUpdates() {
    set({ version: await api.updates.version() });
    if (await api.updates.justUpdated()) openNotes('this');
    // In development there is nothing to update.
    if (import.meta.env.DEV) return;
    const lookQuietly = () => void look().then((isNew) => isNew && offer(), console.error);
    lookQuietly();
    setInterval(lookQuietly, EVERY);
}

export function openNotes(notes: State['notes']) {
    set({ notes });
    goTo('notes');
}

export function closeNotes() {
    set({ notes: null });
    if (useNavigation.getState().section === 'notes') goTo('files');
}

/** Whether it found one that was not known. */
async function look() {
    const { step, next: known } = get();
    if (step !== 'idle') return false;
    set({ step: 'looking' });
    try {
        const next = await api.updates.look();
        set({ next });
        return !!next && next.version !== known?.version;
    } finally {
        set({ step: 'idle' });
    }
}

/** Because the person asked for it: it always answers. */
export async function lookNow() {
    try {
        await look();
        if (get().next) offer();
        else toast.success('Ya tienes la última versión');
    } catch (error) {
        tell('No se pudo buscar una versión nueva', error);
    }
}

function offer() {
    toast.info(`Stowbay ${get().next!.version} está disponible`, {
        ...NOTICE,
        description: 'Se descarga y se instala sola.',
        duration: Infinity,
        closeButton: true,
        action: button('Actualizar', () => void update()),
        cancel: { label: 'Novedades', onClick: () => openNotes('next') },
    });
}

/** Without taking the notice away: the next step uses it. */
const button = (label: string, onClick: () => void) => ({
    label,
    onClick: (event: { preventDefault: () => void }) => {
        event.preventDefault();
        onClick();
    },
});

/** Brings the next version and restarts with it. If that would step on something, it waits for the person. */
export async function update() {
    const { step, next } = get();
    if (step === 'ready') return leave({ how: 'restart', go: () => void install() });
    if (step !== 'idle' || !next) return;
    set({ step: 'downloading' });
    const say = (percent: number) =>
        toast.loading(`Descargando Stowbay ${next.version}…`, { ...NOTICE, description: `${percent} %` });
    say(0);
    try {
        await api.updates.download(say);
    } catch (error) {
        set({ step: 'idle' });
        toast.dismiss(NOTICE.id);
        return tell('No se pudo descargar la versión nueva', error);
    }
    set({ step: 'ready' });
    if (!isBusy() && !isCovered()) return install();
    toast.success(`Stowbay ${next.version} está lista`, {
        ...NOTICE,
        description: 'Se instala al reiniciar.',
        duration: Infinity,
        closeButton: true,
        action: button('Reiniciar', () => void update()),
    });
}

async function install() {
    toast.loading('Reiniciando Stowbay…', NOTICE);
    try {
        await api.updates.install();
    } catch (error) {
        toast.dismiss(NOTICE.id);
        tell('No se pudo instalar la versión nueva', error);
    }
}
