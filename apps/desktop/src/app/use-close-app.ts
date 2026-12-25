import { useEffect } from 'react';
import { api } from '@stowbay/api';
import { ask, isBusy, leave } from '@/modules/leaving/store';
import { useSettings } from '@/modules/settings/store';

/** The person already knows that closing the window does not close the app. */
const KNOWS = 'knowsAboutBackground';

const CLOSE = { how: 'close', go: () => void api.system.window().destroy() } as const;

/** Leaves the app next to the clock. */
async function hide() {
    await api.system.window().hide();
    if (localStorage.getItem(KNOWS)) return;
    localStorage.setItem(KNOWS, 'true');
    await api.system.notify(
        'Stowbay sigue abierto',
        'Está junto al reloj. Si prefieres que se cierre, dilo en Ajustes.'
    );
}

/** What the window and the icon next to the clock ask for. With something on its way or without saving, it asks first. */
export function useCloseApp() {
    useEffect(() => {
        const stops = [
            api.system.onClose(() => {
                if (useSettings.getState().background) {
                    hide().catch(console.error);
                    return true;
                }
                if (isBusy()) ask(CLOSE);
                return isBusy();
            }),
            api.system.onQuit(() => {
                const appWindow = api.system.window();
                if (isBusy()) void appWindow.show().then(() => appWindow.setFocus(), console.error);
                leave(CLOSE);
            }),
        ];
        return () => stops.forEach((stop) => void stop.then((stop) => stop()));
    }, []);
}
