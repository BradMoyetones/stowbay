import type { BackupOverview } from '@stowbay/api';
import { Button } from '@stowbay/ui/button';
import { CalendarClock, FolderSearch, RefreshCw, Square } from 'lucide-react';
import { useSites } from '@/modules/sites/store';
import { Notice } from '@/shared/components/notice';
import { Progress } from '@/shared/components/progress';
import { ViewTitle } from '@/shared/components/view-title';
import { follow, relocate, start, stop } from '../actions';
import { ask, useBackups } from '../store';
import { describeSchedule, headline, percent } from '../texts';

/** How the files of the person are, and what they can do about it. */
export function Header({ overview }: { overview: BackupOverview }) {
    const progress = useBackups((s) => s.progress[overview.plan!.site]);
    const { title, text } = headline(overview, progress);
    return (
        <>
            <ViewTitle
                title={title}
                text={
                    <>
                        <p className="select-text">{text}</p>
                        {progress && <Progress value={percent(progress)} className="mt-2 max-w-lg" />}
                    </>
                }
            >
                <Button variant="secondary" onClick={() => ask({ kind: 'plan' })}>
                    <CalendarClock /> {describeSchedule(overview.plan!)}
                </Button>
                {progress ? (
                    <Button variant="secondary" onClick={() => void stop()}>
                        <Square className="size-3.5" /> Detener
                    </Button>
                ) : (
                    <Button onClick={() => void start()}>
                        <RefreshCw /> Copiar ahora
                    </Button>
                )}
            </ViewTitle>
            {!progress && <Attention overview={overview} />}
        </>
    );
}

/** What only the person can solve. */
function Attention({ overview: { plan, runs, available } }: { overview: BackupOverview }) {
    const host = useSites((s) => s.site?.host);
    const [last] = runs;
    let notice = null;
    if (!available) {
        notice = (
            <Notice text={`No encontramos ${plan!.folder}. Si está en un disco externo, conéctalo.`}>
                <Button variant="link" size="sm" onClick={() => void relocate()}>
                    <FolderSearch /> La moví a otro sitio
                </Button>
            </Notice>
        );
    } else if (last?.problem?.code === 'serverChanged') {
        notice = (
            <Notice
                text={`Este sitio ahora se conecta a ${host}. Si es otro hosting, sus archivos se mezclarían con los de esta copia.`}
            >
                <Button variant="link" size="sm" onClick={() => void follow()}>
                    Es el mismo, sigue copiando
                </Button>
            </Notice>
        );
    } else if (last?.missing) {
        notice = (
            <Notice text="Por si no fue a propósito, tu copia los conserva como estaban. Si los borraste tú, saldrán de la próxima y quedarán 30 días en las anteriores.">
                <Button variant="link" size="sm" onClick={() => void start(true)}>
                    Los borré yo, sigue copiando
                </Button>
            </Notice>
        );
    }
    return notice && <div className="pb-3">{notice}</div>;
}
