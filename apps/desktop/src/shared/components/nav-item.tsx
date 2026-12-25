import type { ReactNode } from 'react';
import { cn } from 'cn';
import type { LucideIcon } from 'lucide-react';

/** One of the places that can be on screen. `children`, what there is to say about it. */
export function NavItem(props: {
    name: string;
    icon: LucideIcon;
    active: boolean;
    onClick: () => void;
    children?: ReactNode;
}) {
    const { name, icon: Icon, active, onClick, children } = props;
    return (
        <button
            type="button"
            aria-current={active ? 'page' : undefined}
            onClick={onClick}
            className={cn(
                'flex h-[34px] shrink-0 items-center gap-2.5 rounded-lg px-2.5 font-medium outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring/50',
                active ? 'bg-sidebar-accent text-sidebar-accent-foreground' : 'text-sidebar-foreground hover:bg-muted'
            )}
        >
            <Icon className={cn('size-4 shrink-0', active && 'text-sidebar-primary')} strokeWidth={1.75} />
            <span className="truncate">{name}</span>
            {children}
        </button>
    );
}
