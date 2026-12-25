import { useState, type FormEvent } from 'react';
import { toApiError, type ApiError, type Site } from '@stowbay/api';
import { Button } from '@stowbay/ui/button';
import { Checkbox } from '@stowbay/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@stowbay/ui/dialog';
import { Input } from '@stowbay/ui/input';
import { Label } from '@stowbay/ui/label';
import { LoaderCircle } from 'lucide-react';
import { Problem } from '@/shared/components/problem';
import { closeForm, saveSite, useSites } from '../store';
import { UnknownCertificate } from './unknown-certificate';

export function SiteDialog() {
    const form = useSites((s) => s.form);
    return (
        <Dialog open={!!form} onOpenChange={(open) => !open && closeForm()}>
            <DialogContent className="sm:max-w-md" onInteractOutside={(e) => e.preventDefault()}>
                {form && <SiteForm site={form.site} />}
            </DialogContent>
        </Dialog>
    );
}

/** People paste what their hosting gives them: `ftp://user@host:21/`. */
function readAddress(text: string) {
    const [, user, host, port] = text.trim().match(/^(?:ftps?:\/\/)?(?:([^@/]+)@)?([^:/]*)(?::(\d+))?/i)!;
    return { user, host, port };
}

function SiteForm({ site }: { site: Site | null }) {
    const [host, setHost] = useState(site?.host ?? '');
    const [port, setPort] = useState(String(site?.port ?? 21));
    const [user, setUser] = useState(site?.user ?? '');
    const [password, setPassword] = useState('');
    const [name, setName] = useState(site?.name ?? '');
    const [encrypted, setEncrypted] = useState(site?.encrypted ?? true);
    // It survives a wrong password: the same question is not asked twice.
    const [accepted, setAccepted] = useState(site?.certificate ?? null);
    // The saved password is only for the server it was typed for.
    const savedPassword =
        !!site &&
        host === site.host &&
        Number(port) === site.port &&
        user.trim() === site.user &&
        (encrypted || !site.encrypted);
    const [connecting, setConnecting] = useState(false);
    const [problem, setProblem] = useState<ApiError | null>(null);

    async function submit(certificate = accepted) {
        setAccepted(certificate);
        setConnecting(true);
        setProblem(null);
        const draft: Site = {
            id: site?.id ?? null,
            name: name.trim() || host.replace(/^ftp\./, ''),
            host,
            port: Number(port),
            user: user.trim(),
            encrypted,
            certificate,
        };
        try {
            await saveSite(draft, password || undefined);
        } catch (error) {
            setProblem(toApiError(error));
            setConnecting(false);
        }
    }

    if (problem?.code === 'untrustedCertificate') {
        return (
            <>
                <DialogHeader>
                    <DialogTitle>¿Confías en este servidor?</DialogTitle>
                    <DialogDescription>Tu sistema no reconoce el certificado de {host}.</DialogDescription>
                </DialogHeader>
                <UnknownCertificate fingerprint={problem.detail} changed={!!accepted && accepted !== problem.detail} />
                <DialogFooter>
                    <Button variant="ghost" onClick={() => setProblem(null)}>
                        Volver
                    </Button>
                    <Button autoFocus onClick={() => submit(problem.detail)}>
                        Confiar y conectar
                    </Button>
                </DialogFooter>
            </>
        );
    }

    const onSubmit = (event: FormEvent) => {
        event.preventDefault();
        void submit();
    };
    return (
        <form onSubmit={onSubmit} className="grid gap-5" autoComplete="off">
            <DialogHeader>
                <DialogTitle>{site ? `Editar ${site.name}` : 'Añadir un sitio'}</DialogTitle>
                <DialogDescription>Son los datos de la cuenta FTP que te da tu hosting.</DialogDescription>
            </DialogHeader>
            <fieldset disabled={connecting} className="grid grid-cols-[1fr_84px] gap-x-3 gap-y-4">
                <Field id="host" label="Servidor">
                    <Input
                        id="host"
                        required
                        autoFocus
                        spellCheck={false}
                        placeholder="ftp.mitienda.com"
                        value={host}
                        onChange={(e) => {
                            setHost(e.target.value.trim());
                            setAccepted(null);
                        }}
                        onBlur={() => {
                            const address = readAddress(host);
                            setHost(address.host);
                            if (address.port) setPort(address.port);
                            if (address.user) setUser(address.user);
                        }}
                    />
                </Field>
                <Field id="port" label="Puerto">
                    <Input
                        id="port"
                        required
                        type="number"
                        min={1}
                        max={65535}
                        className="[appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
                        value={port}
                        onChange={(e) => {
                            setPort(e.target.value);
                            setAccepted(null);
                        }}
                    />
                </Field>
                <Field id="user" label="Usuario" wide>
                    <Input
                        id="user"
                        required
                        spellCheck={false}
                        value={user}
                        onChange={(e) => setUser(e.target.value)}
                    />
                </Field>
                <Field id="password" label="Contraseña" wide>
                    <Input
                        id="password"
                        type="password"
                        autoComplete="new-password"
                        required={!savedPassword}
                        placeholder={savedPassword ? 'La que ya está guardada' : undefined}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                    />
                </Field>
                <Field id="name" label="Nombre" wide>
                    <Input
                        id="name"
                        placeholder={host.replace(/^ftp\./, '') || 'mitienda.com'}
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                    />
                </Field>
                <div className="col-span-2 flex gap-2.5">
                    <Checkbox
                        id="encrypted"
                        className="mt-[3px]"
                        checked={encrypted}
                        onCheckedChange={(checked) => setEncrypted(checked === true)}
                    />
                    <div>
                        <Label htmlFor="encrypted" className="leading-5">
                            Cifrar la conexión
                        </Label>
                        {!encrypted && (
                            <p className="text-warning">
                                Sin cifrar, tu contraseña y tus archivos viajan a la vista de cualquiera en la red.
                            </p>
                        )}
                    </div>
                </div>
            </fieldset>
            {problem && <Problem error={problem} />}
            <DialogFooter>
                <Button type="submit" disabled={connecting}>
                    {connecting && <LoaderCircle className="animate-spin" />}
                    {connecting ? 'Conectando…' : site ? 'Guardar y conectar' : 'Conectar'}
                </Button>
            </DialogFooter>
        </form>
    );
}

function Field(props: { id: string; label: string; wide?: boolean; children: React.ReactNode }) {
    return (
        <div className={props.wide ? 'col-span-2 grid gap-2' : 'grid gap-2'}>
            <Label htmlFor={props.id}>{props.label}</Label>
            {props.children}
        </div>
    );
}
