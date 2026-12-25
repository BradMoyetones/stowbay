import { useEffect, useState } from 'react';
import { api, isMac } from '@stowbay/api';
import { cn } from 'cn';
import { Copy, Minus, Settings, Square, X } from 'lucide-react';
import { SiteSwitcher } from '@/modules/sites/components/site-switcher';
import { useSites } from '@/modules/sites/store';
import { IconButton } from '@/shared/components/icon-button';
import { Logo } from '@/shared/components/logo';
import { goTo, useNavigation } from '@/shared/navigation';
import { Palette } from './palette';
import { Tabs } from './tabs';

export function TitleBar() {
    const hasSite = useSites((s) => !!s.site);
    const inSettings = useNavigation((s) => s.section === 'settings');
    return (
        <header
            data-tauri-drag-region
            // On macOS the system draws its buttons here.
            className={cn('flex h-[46px] shrink-0 items-center gap-2.5', isMac ? 'pl-20' : 'pl-3.5')}
        >
            <Logo />
            {hasSite ? <SiteSwitcher /> : <span className="pointer-events-none font-medium">Stowbay</span>}
            <Tabs />
            <Palette />
            <IconButton
                label="Ajustes"
                aria-current={inSettings ? 'page' : undefined}
                className="mr-1 aria-[current]:bg-sidebar-accent aria-[current]:text-sidebar-primary"
                onClick={() => goTo('settings')}
            >
                <Settings strokeWidth={1.75} />
            </IconButton>
            {!isMac && <WindowControls />}
        </header>
    );
}

/** Like those of the system and not like a button of the app: square, as tall as the bar, and red to close. */
const CONTROL = 'grid w-11 place-items-center outline-none hover:bg-foreground/5 focus-visible:bg-foreground/10';

function WindowControls() {
    const [maximized, setMaximized] = useState(false);
    const appWindow = api.system.window();

    useEffect(() => {
        const read = () => void appWindow.isMaximized().then(setMaximized).catch(console.error);
        read();
        const stop = appWindow.onResized(read);
        return () => void stop.then((unlisten) => unlisten());
    }, []);

    const run = (action: Promise<void>) => void action.catch(console.error);
    const Size = maximized ? Copy : Square;
    return (
        <div className="-ml-2.5 flex shrink-0 self-stretch text-muted-foreground">
            <button type="button" aria-label="Minimizar" className={CONTROL} onClick={() => run(appWindow.minimize())}>
                <Minus className="size-[15px]" strokeWidth={1.75} />
            </button>
            <button
                type="button"
                aria-label={maximized ? 'Restaurar' : 'Ampliar'}
                className={CONTROL}
                onClick={() => run(appWindow.toggleMaximize())}
            >
                <Size className={cn('size-3', maximized && '-scale-x-100')} strokeWidth={1.75} />
            </button>
            <button
                type="button"
                aria-label="Cerrar"
                className={cn(CONTROL, 'hover:bg-red-600 hover:text-white')}
                onClick={() => run(appWindow.close())}
            >
                <X className="size-[15px]" strokeWidth={1.75} />
            </button>
        </div>
    );
}
