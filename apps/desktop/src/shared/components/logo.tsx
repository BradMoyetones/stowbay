import { cn } from 'cn';

export const Logo = ({ className }: { className?: string }) => (
    <svg aria-hidden viewBox="0 0 24 24" className={cn('pointer-events-none size-5 shrink-0 fill-primary', className)}>
        <rect x="2" y="13" width="20" height="8" rx="2" />
        <rect x="2" y="3" width="8" height="8" rx="2" opacity="0.6" />
        <rect x="12" y="3" width="10" height="8" rx="2" opacity="0.85" />
    </svg>
);
