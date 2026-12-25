import { useEffect, useState } from 'react';
import { api } from '@stowbay/api';
import { unsaved } from '@/modules/editor/store';
import { isRunning, useTransfers } from '@/modules/transfers/store';
import { Answer, Confirm, Question } from '@/shared/components/question';
import { count, nameAll } from '@/shared/format';
import { baseName } from '@/shared/path';

const closeWindow = () => void api.system.window().destroy();

/** With something on its way or without saving, closing the window asks first. */
export function CloseApp() {
    const [asking, setAsking] = useState(false);
    useEffect(() => {
        const stop = api.system.onClose(() => {
            const stay = useTransfers.getState().transfers.some(isRunning) || unsaved().length > 0;
            if (stay) setAsking(true);
            return stay;
        });
        return () => void stop.then((stop) => stop());
    }, []);
    return <Question close={() => setAsking(false)}>{asking && <Ask />}</Question>;
}

function Ask() {
    const running = useTransfers((s) => s.transfers.filter(isRunning).length);
    const files = unsaved().map((doc) => baseName(doc.path));
    if (files.length) {
        return (
            <Confirm
                title={`Hay cambios sin guardar en ${files.length === 1 ? nameAll(files) : count(files.length, 'archivo', 'archivos')}`}
                text={`Si cierras Stowbay se pierden.${running ? ' Las transferencias en curso quedan en pausa.' : ''}`}
                names={files}
            >
                <Answer variant="destructive" onClick={closeWindow}>
                    Cerrar sin guardar
                </Answer>
                <Answer autoFocus>Seguir aquí</Answer>
            </Confirm>
        );
    }
    return (
        <Confirm
            title={`Hay ${count(running, 'transferencia', 'transferencias')} en curso`}
            text="Si cierras Stowbay se quedan en pausa. Al volver a abrirlo podrás continuarlas donde iban."
        >
            <Answer variant="ghost" onClick={closeWindow}>
                Cerrar Stowbay
            </Answer>
            <Answer autoFocus>Seguir aquí</Answer>
        </Confirm>
    );
}
