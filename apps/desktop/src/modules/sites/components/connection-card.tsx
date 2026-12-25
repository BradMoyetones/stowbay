import { LoaderCircle, LockKeyhole, LockKeyholeOpen, Unplug } from 'lucide-react';
import { useSites } from '../store';

export function ConnectionCard() {
    const site = useSites((s) => s.site);
    const status = useSites((s) => s.status);
    const latency = useSites((s) => s.latency);
    const offline = useSites((s) => s.offline);
    if (!site) return null;

    let icon = <LockKeyhole className="text-success" />;
    let title = 'Conectado con cifrado';
    if (status === 'connecting') {
        icon = <LoaderCircle className="animate-spin text-muted-foreground" />;
        title = 'Conectando…';
    } else if (status === 'failed' || offline) {
        icon = <Unplug className="text-destructive" />;
        title = 'Sin conexión';
    } else if (!site.encrypted) {
        icon = <LockKeyholeOpen className="text-warning" />;
        title = 'Conectado sin cifrar';
    }
    return (
        <div
            role="status"
            className="mt-2 flex shrink-0 items-center gap-[9px] rounded-xl border bg-background p-2.5 [&>svg]:size-4 [&>svg]:shrink-0"
        >
            {icon}
            <div className="flex min-w-0 flex-col gap-px">
                <span className="truncate text-[12.5px] leading-4 font-medium">{title}</span>
                <span className="truncate text-xs text-muted-foreground">
                    {site.host}
                    {status === 'connected' && !offline && latency > 0 && `, ${latency} ms`}
                </span>
            </div>
        </div>
    );
}
