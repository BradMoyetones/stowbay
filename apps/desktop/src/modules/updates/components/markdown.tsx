import { isValidElement, type ComponentProps, type ReactNode } from 'react';
import { cn } from 'cn';
import Markdown, { type Components } from 'react-markdown';
import { slug } from '../lib/notes';

/** Each kind of change, with its colour. */
const KINDS: Record<string, string> = {
    new: 'bg-success',
    improved: 'bg-primary',
    fixed: 'bg-warning',
    security: 'bg-destructive',
};

function textOf(node: ReactNode): string {
    if (Array.isArray(node)) return node.map(textOf).join('');
    if (isValidElement<{ children?: ReactNode }>(node)) return textOf(node.props.children);
    return typeof node === 'string' || typeof node === 'number' ? String(node) : '';
}

/** The same element with these classes. */
const styled = (Tag: 'p' | 'ul' | 'ol' | 'li' | 'strong' | 'pre' | 'code', className: string) =>
    function Styled({ children }: ComponentProps<typeof Tag>) {
        return <Tag className={className}>{children}</Tag>;
    };

const LIST = 'my-3 space-y-1.5 pl-5 marker:text-muted-foreground';

const COMPONENTS: Components = {
    h2: ({ children }) => (
        <h2 id={slug(textOf(children))} className="mt-8 mb-2 scroll-mt-6 text-lg font-semibold tracking-tight">
            {children}
        </h2>
    ),
    h3: ({ children }) => {
        const id = slug(textOf(children));
        return (
            <h3 id={id} className="mt-5 mb-1.5 flex scroll-mt-6 items-center gap-2 font-semibold">
                {KINDS[id] && <span aria-hidden className={cn('size-2 rounded-full', KINDS[id])} />}
                {children}
            </h3>
        );
    },
    p: styled('p', 'my-3 text-pretty text-foreground/80'),
    ul: styled('ul', `${LIST} list-disc`),
    ol: styled('ol', `${LIST} list-decimal`),
    li: styled('li', 'pl-1 text-pretty text-foreground/80'),
    strong: styled('strong', 'font-semibold text-foreground'),
    code: styled('code', 'rounded bg-secondary px-1 py-0.5 font-mono text-xs text-foreground'),
    pre: styled(
        'pre',
        'my-4 overflow-x-auto rounded-xl border bg-card p-3.5 leading-relaxed *:bg-transparent *:p-0 *:text-xs'
    ),
    a: ({ children, href }) => (
        <a href={href} className="font-medium text-foreground underline underline-offset-3">
            {children}
        </a>
    ),
};

/** The text of the notes. What it has in HTML is not drawn. */
export const Text = ({ children }: { children: string }) => (
    <div className="cursor-text text-sm leading-relaxed select-text">
        <Markdown components={COMPONENTS}>{children}</Markdown>
    </div>
);
