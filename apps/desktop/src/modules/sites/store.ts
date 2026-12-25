// The saved sites and the connection with the open one.
import { api, toApiError, type ApiError, type Connected, type Site } from '@stowbay/api';
import { create } from 'zustand';

const LAST_SITE = 'lastSite';

interface State {
    /** Null until they are read. */
    sites: Site[] | null;
    site: Site | null;
    status: 'connecting' | 'connected' | 'failed';
    /** Why it could not connect. */
    problem: ApiError | null;
    /** Another one each time a site is opened: what each area knew was of the one before. Null until it connects. */
    connection: { home: string } | null;
    passwordLost: boolean;
    latency: number;
    /** The connection was lost and could not be made again. */
    offline: boolean;
    /** The form of a site: a new one, or the one to edit. */
    form: { site: Site | null } | null;
}

const NO_CONNECTION = { connection: null, problem: null, passwordLost: false, latency: 0, offline: false };

export const useSites = create<State>(() => ({
    sites: null,
    site: null,
    status: 'connecting',
    form: null,
    ...NO_CONNECTION,
}));

const { getState: get, setState: set } = useSites;

/** The open one. */
export const siteId = () => get().site!.id!;
export const isOpen = (id: number) => get().site?.id === id;

/** Does something each time a site is opened, or the one that was open is left. */
export const onConnection = (listener: (connection: State['connection']) => void) =>
    useSites.subscribe(({ connection }, before) => connection !== before.connection && listener(connection));

/** Whether the connection of this moment is still there later. */
export function stillConnected() {
    const { connection } = get();
    return () => get().connection === connection && get().status === 'connected';
}

/** Reads the saved sites and goes back to the last one. */
export async function start() {
    try {
        const sites = await api.sites.list();
        set({ sites });
        const last = sites.find((site) => String(site.id) === localStorage.getItem(LAST_SITE)) ?? sites[0];
        if (last) await connect(last);
    } catch (error) {
        set({ sites: [], status: 'failed', problem: toApiError(error) });
    }
}

/** What the person has answered since the last connection. A server can ask for the password and the certificate, and
 * both are needed at once. */
let answers: { site?: number | null; password?: string; certificate?: string } = {};

export async function connect(site: Site, answer?: { password?: string; certificate?: string }) {
    answers = { ...(answers.site === site.id && answers), ...answer, site: site.id };
    set({ site, status: 'connecting', ...NO_CONNECTION });
    const { password, certificate } = answers;
    try {
        const connected = await api.sites.connect(site.id!, { password, certificate });
        // Meanwhile the person may have gone to another site, or edited this one.
        if (get().site === site) enter(connected);
    } catch (error) {
        if (get().site === site) set({ status: 'failed', problem: toApiError(error) });
    }
}

function enter({ site, home, password_lost }: Connected) {
    answers = {};
    localStorage.setItem(LAST_SITE, String(site.id));
    set({ site, status: 'connected', ...NO_CONNECTION, passwordLost: password_lost, connection: { home } });
}

/** Opens the form: of a new site, or to edit one. */
export const editSite = (site: Site | null) => set({ form: { site } });
export const closeForm = () => set({ form: null });

/** Rejects with an `ApiError` if it cannot connect: nothing is saved then. */
export async function saveSite(site: Site, password?: string) {
    const connected = await api.sites.save(site, password);
    set({ sites: await api.sites.list(), form: null });
    enter(connected);
}

export async function removeSite(site: Site) {
    await api.sites.remove(site.id!);
    const sites = await api.sites.list();
    set({ sites });
    if (!isOpen(site.id!)) return;
    set({ site: null, ...NO_CONNECTION });
    if (sites[0]) await connect(sites[0]);
}

/** The server answered. */
export const noteAnswer = (latency: number) => set({ latency, offline: false });

/** The server did not do something. It can be the whole connection, and not only that. */
export function noteFailure(error: ApiError) {
    // It changed its certificate or its password.
    if (error.code === 'untrustedCertificate' || error.code === 'login') set({ status: 'failed', problem: error });
    // One that refuses something is there.
    else set({ offline: error.code !== 'refused' });
}
