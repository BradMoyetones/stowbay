import { EditorState } from '@codemirror/state';

/** What CodeMirror says, in Spanish. */
export const phrases = EditorState.phrases.of({
    Find: 'Buscar',
    next: 'Siguiente',
    previous: 'Anterior',
    all: 'Todas',
    'match case': 'Mayúsculas',
    regexp: 'Expresión regular',
    'by word': 'Palabra completa',
    close: 'Cerrar',
    Replace: 'Reemplazar por',
    replace: 'Reemplazar',
    'replace all': 'Reemplazar todas',
    'replaced $ matches': '$ reemplazadas',
    'replaced match on line $': 'reemplazada en la línea $',
    'current match': 'coincidencia actual',
    'on line': 'en la línea',
    'Go to line': 'Ir a la línea',
    go: 'Ir',
    '$ unchanged lines': '$ líneas iguales',
    '$ more lines': '$ líneas más',
});
