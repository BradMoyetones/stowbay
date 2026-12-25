import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { ThemeProvider } from 'next-themes';
import { App } from '@/app';
import { ErrorBoundary } from '@/components/error-boundary';
import './index.css';

// theme-init.js already does what this script does. As a data block, React does not complain about it.
const SCRIPT = { type: 'application/json' };

createRoot(document.getElementById('root')!).render(
    <StrictMode>
        <ThemeProvider attribute="class" defaultTheme="system" disableTransitionOnChange scriptProps={SCRIPT}>
            <ErrorBoundary>
                <App />
            </ErrorBoundary>
        </ThemeProvider>
    </StrictMode>
);
