import * as React from 'react';

import { cn } from 'cn';

/** A key or a shortcut. Every one that the app shows is one of these. */
function Kbd({ className, ...props }: React.ComponentProps<'kbd'>) {
    return (
        <kbd
            data-slot="kbd"
            className={cn(
                'pointer-events-none inline-flex h-[19px] w-fit min-w-[19px] shrink-0 items-center justify-center rounded-[5px] border px-1.5 font-sans text-[11px] font-medium text-muted-foreground select-none',
                // On the colour of the main button.
                'in-[[data-slot=button][data-variant=default]]:border-current/30 in-[[data-slot=button][data-variant=default]]:text-inherit',
                className
            )}
            {...props}
        />
    );
}

export { Kbd };
