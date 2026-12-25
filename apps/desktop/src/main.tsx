import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { ThemeProvider } from 'next-themes';
import { App } from '@/app';
import { ErrorBoundary } from '@/components/error-boundary';
import { refresh, start } from '@/store';
import { watchTransfers } from '@/transfers';
import './index.css';

// theme-init.js already does what this script does. As a data block, React does not complain about it.
const SCRIPT = { type: 'application/json' };

// What the browser does with these belongs to a web page: reloading would lose the connection, and its menu is of no use.
window.addEventListener('keydown', (event) => {
    if (event.key !== 'F5' && !((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'r')) return;
    event.preventDefault();
    void refresh();
});
window.addEventListener('contextmenu', (event) => {
    const editable = (event.target as Element).closest('input, textarea');
    if (!editable && !window.getSelection()?.toString()) event.preventDefault();
});

void start();
void watchTransfers();

createRoot(document.getElementById('root')!).render(
    <StrictMode>
        <ThemeProvider attribute="class" defaultTheme="system" disableTransitionOnChange scriptProps={SCRIPT}>
            <ErrorBoundary>
                <App />
            </ErrorBoundary>
        </ThemeProvider>
    </StrictMode>
);
