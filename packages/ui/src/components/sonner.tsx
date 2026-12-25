import type { CSSProperties } from 'react';
import { CircleCheck, LoaderCircle, OctagonX } from 'lucide-react';
import { Toaster as Sonner, type ToasterProps } from 'sonner';

function Toaster(props: ToasterProps) {
    return (
        <Sonner
            className="toaster group"
            icons={{
                success: <CircleCheck className="size-4 text-success" />,
                error: <OctagonX className="size-4 text-destructive" />,
                loading: <LoaderCircle className="size-4 animate-spin" />,
            }}
            style={
                {
                    '--normal-bg': 'var(--popover)',
                    '--normal-text': 'var(--popover-foreground)',
                    '--normal-border': 'var(--border)',
                    '--border-radius': 'var(--radius-xl)',
                    fontFamily: 'inherit',
                } as CSSProperties
            }
            toastOptions={{ closeButtonAriaLabel: 'Cerrar' }}
            {...props}
        />
    );
}

export { Toaster };
