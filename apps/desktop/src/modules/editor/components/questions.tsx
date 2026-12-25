import { Answer, Confirm, Question } from '@/shared/components/question';
import { nameOf } from '@/shared/format';
import { remove } from '../open';
import { ask, docOf, useEditor, type EditorQuestion } from '../store';
import { save, saveAsUtf8 } from '../sync';

export function EditorQuestions() {
    const question = useEditor((s) => s.question);
    return <Question close={() => ask(null)}>{question && <Ask question={question} />}</Question>;
}

function Ask({ question }: { question: EditorQuestion }) {
    const id = question.doc;
    switch (question.kind) {
        case 'unsaved':
            return (
                <Confirm
                    title={`¿Guardar los cambios de ${nameOf(docOf(id)?.path ?? '')}?`}
                    text="Si no los guardas, se pierden."
                >
                    <Answer variant="destructive" onClick={() => remove(id)}>
                        No guardar
                    </Answer>
                    <Answer variant="secondary">Cancelar</Answer>
                    <Answer autoFocus onClick={async () => (await save(id)) && remove(id)}>
                        Guardar
                    </Answer>
                </Confirm>
            );
        case 'encoding':
            return (
                <Confirm
                    title={`«${question.character}» no existe en la codificación de este archivo`}
                    text="Está en Windows-1252, que solo tiene los caracteres de Europa occidental. En UTF-8 están todos, pero si la página dice que usa la otra, los acentos se verán mal hasta que también lo cambies ahí."
                >
                    <Answer variant="secondary" onClick={() => void saveAsUtf8(id)}>
                        Guardar en UTF-8
                    </Answer>
                    <Answer autoFocus>Seguir editando</Answer>
                </Confirm>
            );
    }
}
