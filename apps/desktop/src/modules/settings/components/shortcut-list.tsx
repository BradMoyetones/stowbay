import { Kbd } from '@stowbay/ui/kbd';
import { SHORTCUT_GROUPS, SHORTCUTS, shortcutText, type ShortcutId } from '@/shared/shortcuts';

const GROUPS = Object.entries(SHORTCUT_GROUPS);
const IDS = Object.keys(SHORTCUTS) as ShortcutId[];

export const ShortcutList = () => (
    <div className="flex flex-col gap-6 pt-3.5">
        {GROUPS.map(([group, name]) => (
            <section key={group}>
                <h2 className="pb-1 text-[12.5px] font-medium text-muted-foreground">{name}</h2>
                <dl>
                    {IDS.filter((id) => SHORTCUTS[id].group === group).map((id) => (
                        <div key={id} className="flex h-10 items-center justify-between gap-6 border-b last:border-0">
                            <dt className="truncate text-[13.5px]">{SHORTCUTS[id].label}</dt>
                            <dd className="flex gap-2">
                                {SHORTCUTS[id].keys.map((_, i) => (
                                    <Kbd key={i}>{shortcutText(id, i)}</Kbd>
                                ))}
                            </dd>
                        </div>
                    ))}
                </dl>
            </section>
        ))}
    </div>
);
