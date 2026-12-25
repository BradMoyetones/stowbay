import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { api } from '@stowbay/api';
import { ThemeProvider } from 'next-themes';
import { App } from '@/app/app';
import { openNotice } from '@/app/open-notice';
import { watchBackups } from '@/modules/backups/store';
import { loadSettings } from '@/modules/settings/store';
import { start } from '@/modules/sites/store';
import { watchTransfers } from '@/modules/transfers/store';
import { watchUpdates } from '@/modules/updates/store';
import { ErrorBoundary } from '@/shared/components/error-boundary';
import { tell } from '@/shared/notify';
import './index.css';

// theme-init.js already does what this script does. As a data block, React does not complain about it.
const SCRIPT = { type: 'application/json' };

// What the browser does with these belongs to a web page: reloading would lose the connection, and its menu is of no use.
window.addEventListener('keydown', (event) => {
    const key = event.ctrlKey || event.metaKey ? event.key.toLowerCase() : '';
    // To save and to print the page.
    if (event.key === 'F5' || ['r', 's', 'p'].includes(key)) event.preventDefault();
});
window.addEventListener('contextmenu', (event) => {
    const editable = (event.target as Element).closest('input, textarea, .cm-content');
    if (!editable && !window.getSelection()?.toString()) event.preventDefault();
});
// A link to the outside opens in the browser of the person, and not in the place of the app.
window.addEventListener('click', (event) => {
    const link = (event.target as Element).closest<HTMLAnchorElement>('a[href^="http"]');
    if (!link) return;
    event.preventDefault();
    api.system.openLink(link.href).catch((error) => tell('No se pudo abrir el enlace', error));
});

void loadSettings();
void start();
void watchTransfers();
void watchBackups();
watchUpdates().catch(console.error);
void api.system.onOpen(openNotice);

createRoot(document.getElementById('root')!).render(
    <StrictMode>
        <ThemeProvider attribute="class" defaultTheme="system" disableTransitionOnChange scriptProps={SCRIPT}>
            <ErrorBoundary>
                <App />
            </ErrorBoundary>
        </ThemeProvider>
    </StrictMode>
);
