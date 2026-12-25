// The pieces that the questions of each area are made of. One question at a time, over everything else.
import {
    createContext,
    useContext,
    useRef,
    useState,
    type ComponentProps,
    type FormEvent,
    type ReactNode,
} from 'react';
import { toApiError, type ApiError } from '@stowbay/api';
import { Button } from '@stowbay/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@stowbay/ui/dialog';
import { Input } from '@stowbay/ui/input';
import { LoaderCircle } from 'lucide-react';
import { count, displayName } from '../format';
import { Problem } from './problem';

/** Names that are shown. The rest are counted. */
const SHOWN = 6;

/** Takes the question away. */
const Close = createContext(() => {});

/** Without `children` there is nothing to ask. */
export function Question({ close, children }: { close: () => void; children: ReactNode }) {
    return (
        <Dialog open={!!children} onOpenChange={(open) => !open && close()}>
            <DialogContent
                className="sm:max-w-md"
                // Nothing in particular opened it: back to the files, or to the text.
                onCloseAutoFocus={() =>
                    (
                        document.getElementById('files') ?? document.querySelector<HTMLElement>('main .cm-content')
                    )?.focus()
                }
            >
                <Close value={close}>{children}</Close>
            </DialogContent>
        </Dialog>
    );
}

/** Something to accept or not. `children` are the answers. */
export function Confirm(props: { title: string; text: string; names?: string[]; children: ReactNode }) {
    const { names = [] } = props;
    const shown = names.length === SHOWN + 1 ? names : names.slice(0, SHOWN);
    return (
        <>
            <DialogHeader>
                <DialogTitle className="pr-6 leading-5 wrap-anywhere">{props.title}</DialogTitle>
                <DialogDescription className="wrap-anywhere">{props.text}</DialogDescription>
            </DialogHeader>
            {names.length > 1 && (
                <ul className="flex min-w-0 flex-col gap-1 rounded-xl border bg-background px-3.5 py-2.5">
                    {shown.map((name, i) => (
                        <li key={i} className="truncate">
                            {displayName(name)}
                        </li>
                    ))}
                    {names.length > shown.length && (
                        <li className="text-muted-foreground">y {count(names.length - shown.length, 'más', 'más')}</li>
                    )}
                </ul>
            )}
            <DialogFooter>{props.children}</DialogFooter>
        </>
    );
}

/** The question goes away before its answer: the answer may bring another one. */
export function Answer({ onClick, ...props }: ComponentProps<typeof Button> & { onClick?: () => void }) {
    const close = useContext(Close);
    return (
        <Button
            {...props}
            onClick={() => {
                close();
                onClick?.();
            }}
        />
    );
}

/** `save` rejects with an `ApiError` if the name does not work, and the form stays there to try another one. */
export function NameForm(props: {
    title: string;
    name: string;
    folder?: boolean;
    button: string;
    save: (name: string) => Promise<void>;
}) {
    const [name, setName] = useState(props.name);
    const [saving, setSaving] = useState(false);
    const [problem, setProblem] = useState<ApiError | null>(null);
    const input = useRef<HTMLInputElement>(null);
    const close = useContext(Close);

    // The extension is almost never what is changed. When the menu closes, the dialog gives the focus back
    // to the field and selects it whole, so this goes right after that.
    function selectName() {
        if (name !== props.name) return;
        const dot = props.folder ? -1 : props.name.lastIndexOf('.');
        queueMicrotask(() => input.current?.setSelectionRange(0, dot > 0 ? dot : props.name.length));
    }

    async function submit(event: FormEvent) {
        event.preventDefault();
        if (name === props.name) return close();
        setSaving(true);
        try {
            await props.save(name);
            close();
        } catch (error) {
            setProblem(toApiError(error));
            setSaving(false);
        }
    }

    return (
        <form onSubmit={submit} className="grid gap-5" autoComplete="off">
            <DialogHeader>
                <DialogTitle className="pr-6 leading-5 wrap-anywhere">{props.title}</DialogTitle>
                <DialogDescription className="sr-only">Escribe el nombre.</DialogDescription>
            </DialogHeader>
            <Input
                ref={input}
                autoFocus
                onFocus={selectName}
                required
                aria-label="Nombre"
                spellCheck={false}
                value={name}
                readOnly={saving}
                onChange={(e) => {
                    setName(e.target.value);
                    setProblem(null);
                }}
            />
            {problem && <Problem error={problem} />}
            <DialogFooter>
                <Button type="submit" disabled={saving}>
                    {saving && <LoaderCircle className="animate-spin" />}
                    {props.button}
                </Button>
            </DialogFooter>
        </form>
    );
}
