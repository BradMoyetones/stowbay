import { unsaved } from '@/modules/editor/store';
import { Answer, Confirm, Question } from '@/shared/components/question';
import { count, nameAll } from '@/shared/format';
import { baseName } from '@/shared/path';
import { ask, runningBackups, runningTransfers, useLeaving, type Way } from '../store';

const TEXTS = {
    close: { if: 'Si cierras Stowbay', later: 'Al volver a abrirlo', button: 'Cerrar' },
    restart: { if: 'Si reinicias Stowbay para actualizarlo', later: 'Al abrirse', button: 'Reiniciar' },
};

export function LeavingQuestion() {
    const asking = useLeaving((s) => s.asking);
    return <Question close={() => ask(null)}>{asking && <Ask {...asking} />}</Question>;
}

function Ask({ how, go }: Way) {
    const texts = TEXTS[how];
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
                text={`${texts.if}, se pierden.${running.length ? ' Lo que está en curso se detiene, y podrá seguir donde iba.' : ''}`}
                names={files}
            >
                <Answer variant="destructive" onClick={go}>
                    {texts.button} sin guardar
                </Answer>
                <Answer autoFocus>Seguir aquí</Answer>
            </Confirm>
        );
    }
    return (
        <Confirm
            title={`Hay ${running.join(' y ')} en curso`}
            text={`${texts.if}, se detiene. ${texts.later} podrá seguir donde iba.`}
        >
            <Answer variant="ghost" onClick={go}>
                {texts.button} Stowbay
            </Answer>
            <Answer autoFocus>Seguir aquí</Answer>
        </Confirm>
    );
}
