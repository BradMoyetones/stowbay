import type { ReactNode } from 'react';
import { Label } from '@stowbay/ui/label';
import { cn } from 'cn';

/** A field of a form with its name. `id` is the one of the field. */
export const Field = (props: { id: string; label: string; className?: string; children: ReactNode }) => (
    <div className={cn('grid min-w-0 gap-2', props.className)}>
        <Label htmlFor={props.id}>{props.label}</Label>
        {props.children}
    </div>
);
