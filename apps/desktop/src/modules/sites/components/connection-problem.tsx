import { useState, type FormEvent } from 'react';
import { Button } from '@stowbay/ui/button';
import { Input } from '@stowbay/ui/input';
import { Pencil, RefreshCw } from 'lucide-react';
import { explain } from '@/shared/problems';
import { connect, editSite, useSites } from '../store';
import { UnknownCertificate } from './unknown-certificate';

/** Why the site did not open, with what can be done about it. */
export function ConnectionProblem() {
    const site = useSites((s) => s.site)!;
    const problem = useSites((s) => s.problem)!;
    const [password, setPassword] = useState('');
    const { code, detail } = problem;

    const retryWithPassword = (event: FormEvent) => {
        event.preventDefault();
        void connect(site, { password });
    };

    let answer;
    if (code === 'untrustedCertificate') {
        answer = (
            <>
                <UnknownCertificate fingerprint={detail} changed={!!site.certificate} />
                <Button onClick={() => connect(site, { certificate: detail })}>Confiar y conectar</Button>
            </>
        );
    } else if (code === 'login' || code === 'passwordNeeded') {
        answer = (
            <form onSubmit={retryWithPassword} className="flex gap-2">
                <Input
                    type="password"
                    autoComplete="new-password"
                    aria-label={`Contraseña de ${site.user}`}
                    placeholder={`Contraseña de ${site.user}`}
                    required
                    autoFocus
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                />
                <Button type="submit">Conectar</Button>
            </form>
        );
    } else {
        answer = (
            <Button onClick={() => connect(site)}>
                <RefreshCw /> Reintentar
            </Button>
        );
    }

    return (
        <div className="grid flex-1 place-items-center overflow-y-auto p-6">
            <div role="alert" className="flex w-full max-w-md flex-col gap-4">
                <div className="flex flex-col gap-1">
                    <h1 className="text-base font-semibold">No se pudo abrir {site.name}</h1>
                    <p>{explain(problem)}</p>
                    {code !== 'untrustedCertificate' && (
                        <p className="text-muted-foreground wrap-anywhere select-text empty:hidden">{detail}</p>
                    )}
                </div>
                {answer}
                <Button variant="ghost" onClick={() => editSite(site)}>
                    <Pencil /> Editar los datos del sitio
                </Button>
            </div>
        </div>
    );
}
