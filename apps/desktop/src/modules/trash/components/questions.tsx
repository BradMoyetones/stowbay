import { Answer, Confirm, Question } from '@/shared/components/question';
import { nameAll } from '@/shared/format';
import { explainAll } from '@/shared/problems';
import { ask, deleteForever, moveToTrash, useTrash, type TrashQuestion } from '../store';

export function TrashQuestions() {
    const question = useTrash((s) => s.question);
    return <Question close={() => ask(null)}>{question && <Ask question={question} />}</Question>;
}

function Ask({ question }: { question: TrashQuestion }) {
    const { folder, names } = question;
    if (question.kind === 'trash') {
        return (
            <Confirm
                title={`¿Mover ${nameAll(names)} a la papelera?`}
                text="Lo podrás restaurar cuando quieras."
                names={names}
            >
                <Answer variant="destructive" autoFocus onClick={() => void moveToTrash(folder, names)}>
                    Mover a la papelera
                </Answer>
            </Confirm>
        );
    }
    const { titles = names, reason } = question;
    const why = reason && `No se pudo mover a la papelera. ${explainAll(reason)}`;
    return (
        <Confirm
            title={`¿Borrar ${nameAll(titles)} para siempre?`}
            text={why ? `${why} Si lo borras ahora, no se puede deshacer.` : 'No se puede deshacer.'}
            names={titles}
        >
            <Answer variant="destructive" onClick={() => void deleteForever(folder, names)}>
                Borrar para siempre
            </Answer>
        </Confirm>
    );
}
