import type { Settings } from '@stowbay/api';
import { Label } from '@stowbay/ui/label';
import { Switch } from '@stowbay/ui/switch';
import { change, useSettings } from '../store';

/** Something that is on or off. */
export function Toggle({ setting, label, text }: { setting: keyof Settings; label: string; text: string }) {
    const on = useSettings((s) => s[setting]);
    return (
        <div className="flex items-center gap-6 border-b py-3.5 last:border-0">
            <div className="min-w-0 flex-1">
                <Label htmlFor={setting} className="text-[13.5px] leading-5">
                    {label}
                </Label>
                <p id={`${setting}-text`} className="text-muted-foreground">
                    {text}
                </p>
            </div>
            <Switch
                id={setting}
                aria-describedby={`${setting}-text`}
                checked={on}
                onCheckedChange={(on) => void change({ [setting]: on })}
            />
        </div>
    );
}
