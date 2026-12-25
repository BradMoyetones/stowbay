import { cn } from 'cn';

/** From 0 to 100, or null if it is not known. */
export function Progress({ value, className }: { value: number | null; className?: string }) {
    return (
        <div
            role="progressbar"
            aria-valuenow={value === null ? undefined : Math.round(value)}
            className={cn('h-1 overflow-hidden rounded-full bg-border', className)}
        >
            <div
                className={cn('h-full rounded-full bg-primary', value === null && 'w-1/4 animate-pulse')}
                style={value === null ? undefined : { width: `${value}%` }}
            />
        </div>
    );
}
