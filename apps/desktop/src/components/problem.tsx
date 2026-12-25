import type { ApiError } from '@stowbay/api';
import { TriangleAlert } from 'lucide-react';
import { explain } from '@/lib/problems';

/** What went wrong in our words, and under it what the server said in its own. */
export function Problem({ error }: { error: ApiError }) {
    return (
        <div role="alert" className="flex gap-3 rounded-xl bg-destructive/10 px-3.5 py-2.5">
            <TriangleAlert className="mt-0.5 size-4 shrink-0 text-destructive" />
            <div className="min-w-0">
                <p>{explain(error)}</p>
                <p className="text-muted-foreground wrap-anywhere select-text empty:hidden">{error.detail}</p>
            </div>
        </div>
    );
}

/** The question about a certificate the system does not trust. `changed`: another one was accepted before. */
export function UnknownCertificate({ fingerprint, changed }: { fingerprint: string; changed: boolean }) {
    return (
        <div className="flex flex-col gap-3">
            <p className="text-muted-foreground">
                {changed
                    ? 'El certificado de este servidor no es el que aceptaste antes. Puede que tu hosting lo haya renovado, o que alguien se esté haciendo pasar por él. Si no esperabas el cambio, pregúntale a tu hosting antes de seguir.'
                    : 'Es común en hosting compartido: el certificado es propio, está vencido o lleva otro nombre. Si confías en él, no se volverá a preguntar mientras no cambie.'}
            </p>
            <div className="rounded-xl bg-background px-3.5 py-2.5">
                <p className="text-xs text-muted-foreground">Huella del certificado (SHA-256)</p>
                <p className="mt-1 font-mono text-xs wrap-anywhere select-text">{fingerprint}</p>
            </div>
        </div>
    );
}
