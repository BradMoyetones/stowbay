import type { Run } from '@stowbay/api';
import { Button } from '@stowbay/ui/button';
import { DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@stowbay/ui/dialog';
import { LoaderCircle } from 'lucide-react';
import { useSites } from '@/modules/sites/store';
import { Problem } from '@/shared/components/problem';
import { ProblemList } from '@/shared/components/problem-list';
import { Answer, Confirm, Question } from '@/shared/components/question';
import { displayName } from '@/shared/format';
import { explainAll } from '@/shared/problems';
import { useRead } from '@/shared/use-read';
import { askToRestore, forget, readLeftOut, restore } from '../actions';
import { ask, useBackups, type BackupsQuestion } from '../store';
import { explainPreview, explainRun } from '../texts';
import { PlanForm } from './plan-form';

export function BackupsQuestions() {
    const question = useBackups((s) => s.question);
    return <Question close={() => ask(null)}>{question && <Ask question={question} />}</Question>;
}

function Ask({ question }: { question: BackupsQuestion }) {
    const site = useSites((s) => s.site!);
    switch (question.kind) {
        case 'plan':
            return <PlanForm site={site} />;
        case 'forget':
            return (
                <Confirm
                    title={`¿Dejar de copiar ${site.name}?`}
                    text="Los archivos que ya bajaste se quedan en su carpeta, pero desde Stowbay no podrás volver a ellos ni restaurarlos."
                >
                    <Answer variant="ghost">Cancelar</Answer>
                    <Answer variant="destructive" onClick={() => void forget()}>
                        Dejar de copiar
                    </Answer>
                </Confirm>
            );
        case 'database':
            return <Database />;
        case 'leftOut':
            return <LeftOut run={question.run} />;
        case 'restore':
            return <Restore question={question} />;
    }
}

function Restore({ question }: { question: BackupsQuestion & { kind: 'restore' } }) {
    const { title, chosen, preview, problem } = question;
    const heading = `Restaurar ${displayName(title)}`;
    if (problem) {
        return (
            <Confirm title={heading} text={`No se pudo comparar con el servidor. ${explainAll(problem)}`}>
                <Answer variant="secondary" onClick={() => void askToRestore(title, chosen)}>
                    Reintentar
                </Answer>
            </Confirm>
        );
    }
    if (!preview) {
        return (
            <DialogHeader>
                <DialogTitle className="pr-6 leading-5 wrap-anywhere">{heading}</DialogTitle>
                <DialogDescription className="flex items-center gap-2.5">
                    <LoaderCircle className="size-4 shrink-0 animate-spin" />
                    Mirando qué hay ahora en el servidor. Todavía no se cambia nada.
                </DialogDescription>
            </DialogHeader>
        );
    }
    if (!preview.added && !preview.replaced) {
        return (
            <Confirm title={heading} text={`No hay nada que subir. ${explainPreview(preview)}`}>
                <Answer autoFocus>Entendido</Answer>
            </Confirm>
        );
    }
    return (
        <Confirm title={heading} text={explainPreview(preview)} names={preview.paths}>
            <Answer variant="ghost">Cancelar</Answer>
            <Answer onClick={() => void restore(preview.id)}>Restaurar</Answer>
        </Confirm>
    );
}

function LeftOut({ run }: { run: Run }) {
    const { data: all = [], error } = useRead(() => readLeftOut(run.id), [run.id]);
    const failed = all.filter((file) => !file.chosen);
    const chosen = all.filter((file) => file.chosen);
    return (
        <>
            <DialogHeader>
                <DialogTitle>Lo que esta copia no tiene</DialogTitle>
                <DialogDescription>
                    {run.failed
                        ? explainRun({ ...run, problem: null, missing: 0 })
                        : 'No hace falta para volver a poner el sitio en marcha.'}
                </DialogDescription>
            </DialogHeader>
            {error && <Problem error={error} />}
            {failed.length > 0 && (
                <ProblemList
                    problems={failed.map(({ path, problem }) => [path, problem])}
                    total={run.failed}
                    className="max-h-56"
                />
            )}
            {chosen.length > 0 && (
                <>
                    {failed.length > 0 && <h3 className="-mb-2 font-medium">A propósito</h3>}
                    <ProblemList
                        problems={chosen.map(({ path, problem }) => [path, problem])}
                        total={run.skipped}
                        className="max-h-56 bg-muted"
                    />
                </>
            )}
        </>
    );
}

const Database = () => (
    <>
        <DialogHeader>
            <DialogTitle>La base de datos, junto a tus archivos</DialogTitle>
            <DialogDescription>
                Por FTP solo se llega a los archivos. Si algo deja la base de datos en uno, Stowbay lo reconoce y se lo
                trae en cada copia.
            </DialogDescription>
        </DialogHeader>
        <ol className="flex list-decimal flex-col gap-3 pl-4 marker:text-muted-foreground">
            <li>
                <span className="font-medium">Si usas WordPress,</span> instala un plugin de copias que guarde la base
                de datos en su propio archivo, como UpdraftPlus, y prográmalo para antes de la hora de la copia. De su
                carpeta solo se trae la última base de datos, no todo lo que guarda.
            </li>
            <li>
                <span className="font-medium">En cualquier otro sitio,</span> programa en tu hosting una exportación que
                deje un archivo <span className="font-mono">.sql</span> o <span className="font-mono">.sql.gz</span>{' '}
                dentro de lo que copias, pero fuera de la carpeta pública: ahí cualquiera podría bajarlo.
            </li>
        </ol>
        <DialogFooter>
            <Button autoFocus onClick={() => ask(null)}>
                Entendido
            </Button>
        </DialogFooter>
    </>
);
