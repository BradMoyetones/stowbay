'use client';

import * as React from 'react';
import { cn } from 'cn';
import { Switch as SwitchPrimitive } from 'radix-ui';

function Switch({ className, ...props }: React.ComponentProps<typeof SwitchPrimitive.Root>) {
    return (
        <SwitchPrimitive.Root
            data-slot="switch"
            className={cn(
                'peer relative inline-flex h-[18px] w-8 shrink-0 items-center rounded-full border border-transparent bg-muted-foreground/40 transition-colors outline-none after:absolute after:-inset-x-3 after:-inset-y-2 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 data-checked:bg-primary data-disabled:cursor-not-allowed data-disabled:opacity-50',
                className
            )}
            {...props}
        >
            <SwitchPrimitive.Thumb
                data-slot="switch-thumb"
                className="pointer-events-none block size-3.5 translate-x-px rounded-full bg-white transition-transform data-checked:translate-x-[15px] dark:data-checked:bg-primary-foreground"
            />
        </SwitchPrimitive.Root>
    );
}

export { Switch };
