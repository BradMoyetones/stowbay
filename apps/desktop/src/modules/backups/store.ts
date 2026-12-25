// The backups of the open site. The work is in Rust: here it is only followed.
import {
    api,
    toApiError,
    type ApiError,
    type BackupOverview,
    type BackupProgress,
    type BackupReport,
    type Chosen,
    type RestorePreview,
    type Run,
} from '@stowbay/api';
import { toast } from 'sonner';
import { create } from 'zustand';
import { notify } from '@/modules/settings/store';
import { isOpen, useSites } from '@/modules/sites/store';
import { goTo, useNavigation } from '@/shared/navigation';
import { tell } from '@/shared/notify';
import { describeRun, explainRun } from './texts';

export type BackupsQuestion =
    /** To prepare them or, if they already are, to change them. */
    | { kind: 'plan' }
    | { kind: 'forget' }
    | { kind: 'database' }
    | { kind: 'leftOut'; run: Run }
    /** First what would change on the server is looked at, or why it cannot be. */
    | { kind: 'restore'; title: string; chosen: Chosen; preview?: RestorePreview; problem?: ApiError };

interface State {
    /** Null until it is read. */
    overview: BackupOverview | null;
    /** Why it could not be read. */
    problem: ApiError | null;
    question: BackupsQuestion | null;
    /** The copies in progress, by site: also the ones of those that are not open. */
    progress: Record<number, BackupProgress>;
}

const NOTHING = { overview: null, problem: null, question: null };

export const useBackups = create<State>(() => ({ ...NOTHING, progress: {} }));

const { getState: get, setState: set } = useBackups;

export const ask = (question: BackupsQuestion | null) => set({ question });

export async function watchBackups() {
    useSites.subscribe(({ site }, before) => {
        if (site?.id === before.site?.id) return;
        set(NOTHING);
        void loadBackups();
    });
    try {
        await api.backups.onReport(onReport);
    } catch (error) {
        tell('No se pudieron seguir las copias', error);
    }
    await loadBackups();
}

export async function loadBackups() {
    const site = useSites.getState().site?.id;
    if (!site) return;
    try {
        const overview = await api.backups.overview(site);
        if (!isOpen(site)) return;
        note(site, overview.progress);
        set({ overview, problem: null });
    } catch (error) {
        if (isOpen(site)) set({ problem: toApiError(error) });
    }
}

function note(site: number, now: BackupProgress | null) {
    const { [site]: _, ...others } = get().progress;
    set({ progress: now ? { ...others, [site]: now } : others });
}

function onReport({ site, progress, ended }: BackupReport) {
    const isNew = progress?.run !== get().progress[site]?.run;
    note(site, progress);
    if (isNew && isOpen(site)) void loadBackups();
    if (ended) announce(site, ended);
}

/** With a notice of the system or, if the person is looking at the app, inside of it. */
function announce(site: number, run: Run) {
    const name = useSites.getState().sites?.find(({ id }) => id === site)?.name;
    // The person stopped it.
    if (!name || (run.state === 'stopped' && !run.problem)) return;
    const good = run.state === 'done';
    const title = good
        ? `La copia de ${name} terminó`
        : `La copia de ${name} ${run.state === 'stopped' ? 'se detuvo' : 'quedó incompleta'}`;
    const text = good ? describeRun(run) : explainRun(run);
    void notify(good ? 'notify_backups' : 'notify_problems', title, text, { section: 'backups', site });
    // The screen already says it.
    if (isOpen(site) && useNavigation.getState().section === 'backups') return;
    const action = isOpen(site) ? { label: 'Ver', onClick: () => goTo('backups') } : undefined;
    toast[good ? 'success' : 'warning'](title, { description: text, action });
}
