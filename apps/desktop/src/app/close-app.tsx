import { useEffect, useState } from 'react';
import { api } from '@stowbay/api';
import { useBackups } from '@/modules/backups/store';
import { unsaved } from '@/modules/editor/store';
import { useSettings } from '@/modules/settings/store';
import { isRunning, useTransfers } from '@/modules/transfers/store';
import { Answer, Confirm, Question } from '@/shared/components/question';
import { count, nameAll } from '@/shared/format';
import { baseName } from '@/shared/path';

/** The person already knows that closing the window does not close the app. */
const KNOWS = 'knowsAboutBackground';

const quit = () => void api.system.window().destroy();

const runningTransfers = () => useTransfers.getState().transfers.filter(isRunning).length;
const runningBackups = () => Object.keys(useBackups.getState().progress).length;
const isBusy = () => runningTransfers() + runningBackups() + unsaved().length > 0;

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

/** With something on its way or without saving, leaving asks first. */
export function CloseApp() {
    const [asking, setAsking] = useState(false);
    useEffect(() => {
        const stops = [
            api.system.onClose(() => {
                if (useSettings.getState().background) {
                    hide().catch(console.error);
                    return true;
                }
                if (isBusy()) setAsking(true);
                return isBusy();
            }),
            api.system.onQuit(() => {
                if (!isBusy()) return quit();
                setAsking(true);
                const appWindow = api.system.window();
                void appWindow.show().then(() => appWindow.setFocus(), console.error);
            }),
        ];
        return () => stops.forEach((stop) => void stop.then((stop) => stop()));
    }, []);
    return <Question close={() => setAsking(false)}>{asking && <Ask />}</Question>;
}

function Ask() {
    const files = unsaved().map((doc) => baseName(doc.path));
    const [transfers, copies] = [runningTransfers(), runningBackups()];
    const running = [
        transfers && count(transfers, 'transferencia', 'transferencias'),
        copies && count(copies, 'copia de seguridad', 'copias de seguridad'),
    ].filter(Boolean);
    if (files.length) {
        return (
            <Confirm
                title={`Hay cambios sin guardar en ${files.length === 1 ? nameAll(files) : count(files.length, 'archivo', 'archivos')}`}
                text={`Si cierras Stowbay se pierden.${running.length ? ' Lo que está en curso se detiene, y podrá seguir donde iba.' : ''}`}
                names={files}
            >
                <Answer variant="destructive" onClick={quit}>
                    Cerrar sin guardar
                </Answer>
                <Answer autoFocus>Seguir aquí</Answer>
            </Confirm>
        );
    }
    return (
        <Confirm
            title={`Hay ${running.join(' y ')} en curso`}
            text="Si cierras Stowbay se detiene. Al volver a abrirlo podrá seguir donde iba."
        >
            <Answer variant="ghost" onClick={quit}>
                Cerrar Stowbay
            </Answer>
            <Answer autoFocus>Seguir aquí</Answer>
        </Confirm>
    );
}
