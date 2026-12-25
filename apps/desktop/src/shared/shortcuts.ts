import { isMac } from '@stowbay/api';
import { getHotkeyHandler, useHotkeys } from '@mantine/hooks';
import { isCovered } from './overlay';

/**
 * All the shortcuts of Stowbay. The key that is listened to and the one that is shown come from here: a new one is
 * added here, and connected where the thing it does is.
 */
interface Shortcut {
    group: keyof typeof SHORTCUT_GROUPS;
    label: string;
    /** As `useHotkeys` writes them. `mod` is ⌘ on a Mac and Ctrl elsewhere. The first one is shown. */
    keys: string[];
    /** While writing, the key belongs to the field. */
    notTyping?: true;
}

export const SHORTCUT_GROUPS = {
    app: 'En toda la aplicación',
    tabs: 'Pestañas',
    files: 'Archivos',
    editor: 'Editor',
};

export const SHORTCUTS = {
    search: { group: 'app', label: 'Buscar archivos o comandos', keys: ['mod+K'] },
    refresh: { group: 'app', label: 'Actualizar', keys: ['F5', 'mod+R'] },
    settings: { group: 'app', label: 'Abrir los ajustes', keys: ['mod+,'] },

    nextTab: { group: 'tabs', label: 'Pestaña siguiente', keys: ['ctrl+Tab'] },
    previousTab: { group: 'tabs', label: 'Pestaña anterior', keys: ['ctrl+shift+Tab'] },
    closeTab: { group: 'tabs', label: 'Cerrar la pestaña', keys: ['mod+W'] },

    back: { group: 'files', label: 'Carpeta anterior', keys: ['alt+ArrowLeft'], notTyping: true },
    forward: { group: 'files', label: 'Carpeta siguiente', keys: ['alt+ArrowRight'], notTyping: true },
    up: { group: 'files', label: 'Subir a la carpeta que la contiene', keys: ['Backspace'], notTyping: true },
    open: { group: 'files', label: 'Abrir o editar', keys: ['Enter'] },
    rename: { group: 'files', label: 'Cambiar el nombre', keys: ['F2'] },
    trash: { group: 'files', label: 'Mover a la papelera', keys: ['Delete'] },
    selectAll: { group: 'files', label: 'Elegir todo', keys: ['mod+A'] },

    save: { group: 'editor', label: 'Guardar en el servidor', keys: ['mod+S'] },
} satisfies Record<string, Shortcut>;

export type ShortcutId = keyof typeof SHORTCUTS;

/** How each key is written: on a Mac and elsewhere. */
const NAMES: Record<string, [mac: string, other: string]> = {
    ctrl: ['⌃', 'Ctrl'],
    alt: ['⌥', 'Alt'],
    shift: ['⇧', 'Mayús'],
    mod: ['⌘', 'Ctrl'],
    Enter: ['↵', 'Entrar'],
    Delete: ['⌦', 'Supr'],
    Backspace: ['⌫', 'Retroceso'],
    ArrowLeft: ['←', '←'],
    ArrowRight: ['→', '→'],
};

/** To show it in a `Kbd`: `⌘S` or `Ctrl S`. `which`, if it has several keys. */
export const shortcutText = (id: ShortcutId, which = 0) =>
    SHORTCUTS[id].keys[which]
        .split('+')
        .map((key) => NAMES[key]?.[isMac ? 0 : 1] ?? key)
        .join(isMac ? '' : ' ');

type Actions = Partial<Record<ShortcutId, () => void>>;

const FIELD = 'input, textarea, [contenteditable=true]';

function toHotkeys(actions: Actions) {
    return (Object.keys(actions) as ShortcutId[]).flatMap((id) => {
        const { keys, notTyping }: Shortcut = SHORTCUTS[id];
        const run = (event: KeyboardEvent) => {
            if (isCovered()) return;
            if (notTyping && (event.target as Element).closest(FIELD)) return;
            event.preventDefault();
            actions[id]!();
        };
        // The `mod` of Mantine takes both, and on a Mac Ctrl with a letter moves the cursor.
        return keys.map((key): [string, typeof run, { preventDefault: boolean }] => [
            key.replace('mod', isMac ? 'meta' : 'ctrl'),
            run,
            { preventDefault: false },
        ]);
    });
}

/** Listens to them, wherever the focus is, while the component is there. */
export const useShortcuts = (actions: Actions) => useHotkeys(toHotkeys(actions), [], true);

/** The same for the `onKeyDown` of an element: only with the focus inside. */
export const onShortcuts = (actions: Actions) => getHotkeyHandler(toHotkeys(actions));
