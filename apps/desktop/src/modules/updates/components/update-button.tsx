import { Button } from '@stowbay/ui/button';
import { Download } from 'lucide-react';
import { update, useUpdates } from '../store';

/** Installs the next version. */
export function UpdateButton({ className }: { className?: string }) {
    const { version } = useUpdates((s) => s.next!);
    const step = useUpdates((s) => s.step);
    return (
        <Button className={className} disabled={step === 'downloading'} onClick={() => void update()}>
            <Download />
            {step === 'ready' ? `Reiniciar con la ${version}` : `Actualizar a la ${version}`}
        </Button>
    );
}
