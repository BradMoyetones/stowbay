import { Button } from '@stowbay/ui/button';
import { Bug, Code, Newspaper, RefreshCw } from 'lucide-react';
import { Logo } from '@/shared/components/logo';
import { ISSUES, REPO } from '../lib/links';
import { lookNow, openNotes, useUpdates } from '../store';
import { UpdateButton } from './update-button';

/** Which version this is, and how to have the last one. */
export function About() {
    const { version, next, step } = useUpdates();
    return (
        <>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-3 border-b py-5">
                <Logo className="size-10" />
                <div className="min-w-40 flex-1">
                    <p className="text-[13.5px] font-medium">Stowbay {version}</p>
                    <p className="text-muted-foreground">Software libre, con licencia GPL-3.0.</p>
                </div>
                {next ? (
                    <UpdateButton />
                ) : (
                    <Button variant="secondary" disabled={step === 'looking'} onClick={() => void lookNow()}>
                        <RefreshCw className={step === 'looking' ? 'animate-spin' : undefined} />
                        {step === 'looking' ? 'Buscando…' : 'Buscar actualizaciones'}
                    </Button>
                )}
            </div>
            <div className="flex flex-wrap gap-2.5 pt-5">
                <Button variant="secondary" onClick={() => openNotes('this')}>
                    <Newspaper /> Novedades
                </Button>
                <Button variant="secondary" asChild>
                    <a href={REPO}>
                        <Code /> Código
                    </a>
                </Button>
                <Button variant="secondary" asChild>
                    <a href={ISSUES}>
                        <Bug /> Avisar de un fallo
                    </a>
                </Button>
            </div>
        </>
    );
}
