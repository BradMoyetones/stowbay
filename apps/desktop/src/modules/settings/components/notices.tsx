import { Button } from '@stowbay/ui/button';
import { BellRing } from 'lucide-react';
import { tryNotice } from '../store';
import { Toggle } from './toggle';

export const Notices = () => (
    <>
        <Toggle
            setting="notify_backups"
            label="Una copia terminó"
            text="Cuántos archivos bajó y cuántos habían cambiado."
        />
        <Toggle
            setting="notify_problems"
            label="Una copia necesita que la mires"
            text="Se detuvo, le falta algo, o en el servidor ya no están muchos archivos."
        />
        <Toggle
            setting="notify_transfers"
            label="Las transferencias terminaron"
            text="Un solo aviso cuando acaba todo lo que estaba en curso."
        />
        <Button variant="secondary" className="mt-5 self-start" onClick={() => void tryNotice()}>
            <BellRing /> Probar un aviso
        </Button>
    </>
);
