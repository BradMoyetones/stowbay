import { Label } from '@stowbay/ui/label';
import { RadioGroup, RadioGroupItem } from '@stowbay/ui/radio-group';
import { useTheme } from 'next-themes';
import { THEMES } from '../themes';

export function Appearance() {
    const { theme, setTheme } = useTheme();
    return (
        <RadioGroup aria-label="Tema" value={theme} onValueChange={setTheme} className="grid-cols-3 gap-3 pt-3.5">
            {THEMES.map(({ value, name }) => (
                <Label
                    key={value}
                    className="cursor-pointer flex-col items-stretch gap-0 overflow-hidden rounded-xl border hover:border-muted-foreground/40 has-data-checked:border-primary has-data-checked:ring-1 has-data-checked:ring-primary"
                >
                    <span aria-hidden className="relative h-28 border-b">
                        <Sample theme={value === 'dark' ? 'dark' : 'light'} />
                        {value === 'system' && <Sample theme="dark" half />}
                    </span>
                    <span className="flex items-center gap-2.5 px-3 py-2.5 text-[13.5px]">
                        <RadioGroupItem value={value} />
                        {name}
                    </span>
                </Label>
            ))}
        </RadioGroup>
    );
}

/** The window in small, with the colours of a theme whatever the one of the app is. */
const Sample = ({ theme, half }: { theme: 'light' | 'dark'; half?: boolean }) => (
    <span className={`${theme} absolute inset-0 flex bg-sidebar ${half ? '[clip-path:inset(0_0_0_50%)]' : ''}`}>
        <span className="flex w-1/4 flex-col gap-1.5 px-2 pt-4">
            <span className="h-1.5 rounded-full bg-primary" />
            <span className="h-1.5 w-4/5 rounded-full bg-muted-foreground/35" />
            <span className="h-1.5 w-3/5 rounded-full bg-muted-foreground/35" />
        </span>
        <span className="mt-2.5 flex flex-1 flex-col gap-2 rounded-tl-lg border-t border-l bg-background px-2.5 pt-3">
            {['w-3/5', 'w-4/5', 'w-1/2', 'w-2/3'].map((width) => (
                <span key={width} className="flex items-center gap-1.5">
                    <span className="size-2 rounded-xs bg-primary/60" />
                    <span className={`h-1.5 rounded-full bg-foreground/25 ${width}`} />
                </span>
            ))}
        </span>
    </span>
);
