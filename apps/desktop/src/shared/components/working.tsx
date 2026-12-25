import { LoaderCircle } from 'lucide-react';

export function Working({ text }: { text: string }) {
    return (
        <div role="status" className="grid flex-1 place-items-center text-muted-foreground">
            <span className="flex items-center gap-2.5">
                <LoaderCircle className="size-4 animate-spin" />
                {text}
            </span>
        </div>
    );
}
