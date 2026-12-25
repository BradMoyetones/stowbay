import { useRef, useState, type ComponentProps, type FormEvent, type ReactNode } from 'react';
import { api, toApiError, type ApiError } from '@stowbay/api';
import { Button } from '@stowbay/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@stowbay/ui/dialog';
import { Input } from '@stowbay/ui/input';
import { LoaderCircle } from 'lucide-react';
import { remove, save, saveAsUtf8, unsaved, useEditor } from '@/editor';
import { deleteForever, makeFile, makeFolder, moveToTrash, rename, title } from '@/files';
import { count, displayName } from '@/lib/format';
import { baseName } from '@/lib/path';
import { explain } from '@/lib/problems';
import { useStore, type Question } from '@/store';
import { useTransfers } from '@/transfers';
import { Problem } from './problem';

/** Names that are shown. The rest are counted. */
const SHOWN = 6;

const close = () => useStore.setState({ question: null });

/** The questions of the app, one at a time. */
export function Questions() {
    const question = useStore((s) => s.question);
    return (
        <Dialog open={!!question} onOpenChange={(open) => !open && close()}>
            <DialogContent
                className="sm:max-w-md"
                // Nothing in particular opened it: back to the files, or to the text.
                onCloseAutoFocus={() =>
                    (
                        document.getElementById('files') ?? document.querySelector<HTMLElement>('main .cm-content')
                    )?.focus()
                }
            >
                {question && <Ask question={question} />}
            </DialogContent>
        </Dialog>
    );
}

function Ask({ question }: { question: Question }) {
    switch (question.kind) {
        case 'newFolder':
            return <NameForm title="Nueva carpeta" name="" button="Crear" save={makeFolder} />;
        case 'newFile':
            return <NameForm title="Nuevo archivo" name="" button="Crear" save={makeFile} />;
        case 'rename': {
            const { entry } = question;
            return (
                <NameForm
                    title={`Cambiar el nombre de ${displayName(entry.name)}`}
                    name={entry.name}
                    folder={entry.folder}
                    button="Cambiar"
                    save={(name) => rename(entry, name)}
                />
            );
        }
        case 'trash':
            return (
                <Confirm
                    title={`¿Mover ${title(question.names)} a la papelera?`}
                    text="Lo podrás restaurar cuando quieras."
                    names={question.names}
                >
                    <Answer autoFocus onClick={() => void moveToTrash(question.folder, question.names)}>
                        Mover a la papelera
                    </Answer>
                </Confirm>
            );
        case 'forever': {
            const { folder, names, titles = names, reason } = question;
            const why = reason && `No se pudo mover a la papelera. ${explain(reason)} ${reason.detail}`;
            return (
                <Confirm
                    title={`¿Borrar ${title(titles)} para siempre?`}
                    text={why ? `${why} Si lo borras ahora, no se puede deshacer.` : 'No se puede deshacer.'}
                    names={titles}
                >
                    <Answer variant="destructive" onClick={() => void deleteForever(folder, names)}>
                        Borrar para siempre
                    </Answer>
                </Confirm>
            );
        }
        case 'taken': {
            const { folder, names, answer } = question;
            const where = displayName(baseName(folder)) || 'esta carpeta';
            const known = useStore.getState().folders[folder]?.folder?.entries;
            const onlyFiles = known?.every((entry) => !entry.folder || !names.includes(entry.name));
            return (
                <Confirm
                    title={`Ya ${names.length === 1 ? 'existe' : 'existen'} ${title(names)} en ${where}`}
                    text={`${onlyFiles ? '' : 'Las carpetas se unen, y lo que elijas vale para los archivos de dentro. '}De lo que reemplaces se guarda una versión en este equipo, si no pasa de 5 MB.`}
                    names={names}
                >
                    <Answer variant="ghost" onClick={() => answer('skip')}>
                        Omitir
                    </Answer>
                    <Answer variant="secondary" onClick={() => answer('replace')}>
                        Reemplazar
                    </Answer>
                    <Answer autoFocus onClick={() => answer('keepBoth')}>
                        Conservar los dos
                    </Answer>
                </Confirm>
            );
        }
        case 'unsaved':
            return <CloseFile doc={question.doc} />;
        case 'encoding':
            return (
                <Confirm
                    title={`«${question.character}» no existe en la codificación de este archivo`}
                    text="Está en Windows-1252, que solo tiene los caracteres de Europa occidental. En UTF-8 están todos, pero si la página dice que usa la otra, los acentos se verán mal hasta que también lo cambies ahí."
                >
                    <Answer variant="secondary" onClick={() => void saveAsUtf8(question.doc)}>
                        Guardar en UTF-8
                    </Answer>
                    <Answer autoFocus>Seguir editando</Answer>
                </Confirm>
            );
        case 'close':
            return <CloseApp />;
    }
}

function Confirm(props: { title: string; text: string; names?: string[]; children: ReactNode }) {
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
function Answer({ onClick, ...props }: ComponentProps<typeof Button> & { onClick?: () => void }) {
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

function NameForm(props: {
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

function CloseFile({ doc: id }: { doc: number }) {
    const name = displayName(baseName(useEditor((s) => s.docs.find((doc) => doc.id === id)?.path ?? '')));
    return (
        <Confirm title={`¿Guardar los cambios de ${name}?`} text="Si no los guardas, se pierden.">
            <Answer variant="ghost" onClick={() => remove(id)}>
                No guardar
            </Answer>
            <Answer variant="secondary">Cancelar</Answer>
            <Answer autoFocus onClick={async () => (await save(id)) && remove(id)}>
                Guardar
            </Answer>
        </Confirm>
    );
}

function CloseApp() {
    const running = useTransfers((s) => s.transfers.filter((transfer) => transfer.state === 'queued').length);
    const files = unsaved().map((doc) => baseName(doc.path));
    if (files.length) {
        return (
            <Confirm
                title={`Hay cambios sin guardar en ${files.length === 1 ? title(files) : count(files.length, 'archivo', 'archivos')}`}
                text={`Si cierras Stowbay se pierden.${running ? ' Las transferencias en curso quedan en pausa.' : ''}`}
                names={files}
            >
                <Answer variant="destructive" onClick={() => void api.window().destroy()}>
                    Cerrar sin guardar
                </Answer>
                <Answer autoFocus>Seguir aquí</Answer>
            </Confirm>
        );
    }
    return (
        <Confirm
            title={`Hay ${count(running, 'transferencia', 'transferencias')} en curso`}
            text="Si cierras Stowbay se quedan en pausa. Al volver a abrirlo podrás continuarlas donde iban."
        >
            <Answer variant="ghost" onClick={() => void api.window().destroy()}>
                Cerrar Stowbay
            </Answer>
            <Answer autoFocus>Seguir aquí</Answer>
        </Confirm>
    );
}
