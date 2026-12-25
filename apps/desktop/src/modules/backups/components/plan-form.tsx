import { useState, type FormEvent } from 'react';
import { toApiError, type ApiError, type Schedule, type Site } from '@stowbay/api';
import { Button } from '@stowbay/ui/button';
import { DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@stowbay/ui/dialog';
import { Input } from '@stowbay/ui/input';
import { FolderOpen, LoaderCircle } from 'lucide-react';
import { useFiles } from '@/modules/files/store';
import { Field } from '@/shared/components/field';
import { Problem } from '@/shared/components/problem';
import { create, pickFolder, relocate, reschedule, reveal } from '../actions';
import { ask, useBackups } from '../store';
import { RemoteField, ScheduleFields } from './plan-fields';

/** Prepares the backups of a site or, if they already are, changes when and where they are made. */
export function PlanForm({ site }: { site: Site }) {
    const plan = useBackups((s) => s.overview?.plan);
    const here = useFiles((s) => s.path);
    const [remote, setRemote] = useState(here);
    const [parent, setParent] = useState('');
    const [schedule, setSchedule] = useState<Schedule>(plan ?? { every: 'day', weekday: 1, minute: 3 * 60 });
    const [saving, setSaving] = useState(false);
    const [problem, setProblem] = useState<ApiError | null>(null);

    async function submit(event: FormEvent) {
        event.preventDefault();
        setSaving(true);
        setProblem(null);
        try {
            const { every, weekday, minute } = schedule;
            const chosen = { every, weekday, minute };
            await (plan ? reschedule(chosen) : create(remote, parent, chosen));
            ask(null);
        } catch (error) {
            setProblem(toApiError(error));
            setSaving(false);
        }
    }

    return (
        <form onSubmit={submit} className="grid min-w-0 gap-5">
            <DialogHeader>
                <DialogTitle className="pr-6 leading-5 wrap-anywhere">
                    {plan ? `Las copias de ${site.name}` : `Preparar las copias de ${site.name}`}
                </DialogTitle>
                <DialogDescription>
                    {plan
                        ? 'Se guarda lo que cambió en los últimos 30 días.'
                        : 'La primera baja todo y puede tardar. Las demás solo traen lo que cambió.'}
                </DialogDescription>
            </DialogHeader>
            <fieldset disabled={saving} className="grid min-w-0 gap-4">
                {!plan && <RemoteField value={remote} onChange={setRemote} />}
                <Field id="parent" label={plan ? 'Se guardan en' : 'Dónde se guardan, en este equipo'}>
                    <div className="flex gap-2">
                        <Input
                            id="parent"
                            readOnly
                            // Only to be read or copied: the button is what the keyboard goes to.
                            tabIndex={-1}
                            className="min-w-0 flex-1"
                            placeholder="Elige una carpeta"
                            value={plan?.folder ?? parent}
                            title={plan?.folder ?? parent}
                        />
                        <Button
                            type="button"
                            variant="secondary"
                            onClick={async () => (plan ? void reveal() : setParent((await pickFolder()) ?? parent))}
                        >
                            <FolderOpen /> {plan ? 'Abrir' : 'Elegir'}
                        </Button>
                    </div>
                    {plan ? (
                        <p className="text-muted-foreground">
                            Si la mueves,{' '}
                            <Button type="button" variant="link" className="h-auto p-0" onClick={() => void relocate()}>
                                di dónde está ahora
                            </Button>
                            .
                        </p>
                    ) : (
                        <p className="text-muted-foreground">
                            Dentro se crea la de {site.name}. No va cifrada y lleva las contraseñas que haya en tus
                            archivos, como la de <span className="font-mono">wp-config.php</span>.
                        </p>
                    )}
                </Field>
                <ScheduleFields value={schedule} onChange={setSchedule} />
            </fieldset>
            {problem && <Problem error={problem} />}
            <DialogFooter>
                {plan && (
                    <Button
                        type="button"
                        variant="destructive"
                        className="mr-auto"
                        onClick={() => ask({ kind: 'forget' })}
                    >
                        Dejar de copiar
                    </Button>
                )}
                <Button type="submit" disabled={saving || (!plan && !parent)}>
                    {saving && <LoaderCircle className="animate-spin" />}
                    {plan ? 'Guardar' : 'Empezar a copiar'}
                </Button>
            </DialogFooter>
        </form>
    );
}
