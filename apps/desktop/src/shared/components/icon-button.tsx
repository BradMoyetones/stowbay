import type { ComponentProps } from 'react';
import { Button } from '@stowbay/ui/button';

/** A button with only an icon: what it does is said when the mouse stops on it, and by the screen reader. */
export const IconButton = ({ label, ...props }: { label: string } & ComponentProps<typeof Button>) => (
    <Button variant="ghost" size="icon" aria-label={label} title={label} {...props} />
);
