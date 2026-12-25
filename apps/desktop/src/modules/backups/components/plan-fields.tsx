// What is copied and when: the pieces of the form.
import type { Schedule } from '@stowbay/api';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@stowbay/ui/select';
import { useFiles } from '@/modules/files/store';
import { useSites } from '@/modules/sites/store';
import { Field } from '@/shared/components/field';
import { displayName, formatHour } from '@/shared/format';
import { inside, join } from '@/shared/path';
import { WEEKDAYS } from '../texts';

/** One of a few options. `id` or `label` say what it is. */
function Choice(props: {
    id?: string;
    label?: string;
    value: string;
    options: [value: string, name: string][];
    onChange: (value: string) => void;
    className?: string;
}) {
    const { id, label, value, options, onChange, className } = props;
    return (
        <Select value={value} onValueChange={onChange}>
            <SelectTrigger id={id} aria-label={label} className={className}>
                <SelectValue />
            </SelectTrigger>
            <SelectContent>
                {options.map(([value, name]) => (
                    <SelectItem key={value} value={value}>
                        {name}
                    </SelectItem>
                ))}
            </SelectContent>
        </Select>
    );
}

/** The whole account, or one of its folders: the ones that are at its start, and the one that is open. */
export function RemoteField({ value, onChange }: { value: string; onChange: (folder: string) => void }) {
    const home = useSites((s) => s.connection?.home ?? '/');
    const here = useFiles((s) => s.path);
    const entries = useFiles((s) => s.folders[home]?.folder?.entries) ?? [];
    const folders = entries.filter((entry) => entry.kind === 'folder').map((entry) => join(home, entry.name));
    const name = (folder: string) => `Solo ${displayName(folder.startsWith(home) ? inside(home, folder) : folder)}`;
    const options = [...new Set([home, ...folders, here])].map((folder): [string, string] => [
        folder,
        folder === home ? 'Toda la cuenta' : name(folder),
    ]);
    return (
        <Field id="remote" label="Qué se copia">
            <Choice id="remote" value={value} options={options} onChange={onChange} />
        </Field>
    );
}

const EVERY: [Schedule['every'], string][] = [
    ['day', 'Cada día'],
    ['week', 'Cada semana'],
    ['never', 'Solo cuando la pida'],
];
const DAYS = WEEKDAYS.map((name, i): [string, string] => [String(i + 1), name]);
const HOURS = Array.from({ length: 24 }, (_, hour): [string, string] => [String(hour * 60), formatHour(hour * 60)]);

export function ScheduleFields({ value, onChange }: { value: Schedule; onChange: (schedule: Schedule) => void }) {
    const { every, weekday, minute } = value;
    const change = (chosen: Partial<Schedule>) => onChange({ ...value, ...chosen });
    return (
        <div className="grid gap-2">
            <div className="flex items-end gap-2">
                <Field id="every" label="Cuándo" className="flex-1">
                    <Choice
                        id="every"
                        value={every}
                        options={EVERY}
                        onChange={(every) => change({ every: every as Schedule['every'] })}
                    />
                </Field>
                {every === 'week' && (
                    <Choice
                        label="Día"
                        className="w-32"
                        value={String(weekday)}
                        options={DAYS}
                        onChange={(day) => change({ weekday: Number(day) })}
                    />
                )}
                {every !== 'never' && (
                    <Choice
                        label="Hora"
                        className="w-28"
                        value={String(minute)}
                        options={HOURS}
                        onChange={(minute) => change({ minute: Number(minute) })}
                    />
                )}
            </div>
            {every !== 'never' && (
                <p className="text-muted-foreground">Si a esa hora Stowbay está cerrado, se hace en cuanto lo abras.</p>
            )}
        </div>
    );
}
