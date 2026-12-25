import { Button } from '@stowbay/ui/button';
import { Pause, Play } from 'lucide-react';
import { pause, resume } from '../actions';
import { isRunning, useTransfers } from '../store';

/** Pauses all of them or, if none is running, goes on with them. */
export function PauseButton() {
    const running = useTransfers((s) => s.transfers.some(isRunning));
    return running ? (
        <Button variant="ghost" size="sm" onClick={() => pause()}>
            <Pause /> Pausar todo
        </Button>
    ) : (
        <Button variant="ghost" size="sm" onClick={() => resume()}>
            <Play /> Continuar
        </Button>
    );
}
