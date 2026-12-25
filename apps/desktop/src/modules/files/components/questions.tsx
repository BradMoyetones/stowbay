import { Answer, Confirm, NameForm, Question } from '@/shared/components/question';
import { displayName, nameAll, nameOf } from '@/shared/format';
import { makeFile, makeFolder, rename } from '../actions';
import { ask, useFiles, type FilesQuestion } from '../store';

export function FilesQuestions() {
    const question = useFiles((s) => s.question);
    return <Question close={() => ask(null)}>{question && <Ask question={question} />}</Question>;
}

function Ask({ question }: { question: FilesQuestion }) {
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
        case 'taken': {
            const { folder, names, answer } = question;
            const known = useFiles.getState().folders[folder]?.folder?.entries;
            const onlyFiles = known?.every((entry) => !entry.folder || !names.includes(entry.name));
            return (
                <Confirm
                    title={`Ya ${names.length === 1 ? 'existe' : 'existen'} ${nameAll(names)} en ${nameOf(folder) || 'esta carpeta'}`}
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
    }
}
