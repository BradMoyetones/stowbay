import { useState, type ComponentType } from 'react';
import { AppWindow, Bell, Info, Keyboard, Palette, type LucideIcon } from 'lucide-react';
import { About } from '@/modules/updates/components/about';
import { NavItem } from '@/shared/components/nav-item';
import { ViewTitle } from '@/shared/components/view-title';
import { Appearance } from './appearance';
import { Background } from './background';
import { Notices } from './notices';
import { ShortcutList } from './shortcut-list';

interface Page {
    name: string;
    icon: LucideIcon;
    text: string;
    content: ComponentType;
}

/** Each section of the settings: a new one is added here. */
const PAGES: Page[] = [
    {
        name: 'Apariencia',
        icon: Palette,
        text: 'Con qué colores se ve Stowbay.',
        content: Appearance,
    },
    {
        name: 'Avisos',
        icon: Bell,
        text: 'Te avisa tu sistema, solo cuando no estás mirando Stowbay.',
        content: Notices,
    },
    {
        name: 'Segundo plano',
        icon: AppWindow,
        text: 'Qué hace Stowbay cuando no tienes su ventana abierta.',
        content: Background,
    },
    {
        name: 'Atajos',
        icon: Keyboard,
        text: 'Lo que puedes hacer sin soltar el teclado.',
        content: ShortcutList,
    },
    {
        name: 'Acerca de',
        icon: Info,
        text: 'Qué versión tienes y cómo estar al día.',
        content: About,
    },
];

export function SettingsView() {
    const [page, setPage] = useState(PAGES[0]);
    return (
        <div className="flex min-w-0 flex-1">
            <nav aria-label="Ajustes" className="flex w-52 shrink-0 flex-col gap-0.5 border-r px-3 py-4">
                {PAGES.map((other) => (
                    <NavItem
                        key={other.name}
                        name={other.name}
                        icon={other.icon}
                        active={other === page}
                        onClick={() => setPage(other)}
                    />
                ))}
            </nav>
            <div className="flex min-w-0 flex-1 flex-col">
                <ViewTitle title={page.name} text={page.text} />
                <div className="min-h-0 flex-1 overflow-y-auto">
                    <div className="flex max-w-2xl flex-col px-6 pt-2 pb-6">
                        <page.content />
                    </div>
                </div>
            </div>
        </div>
    );
}
