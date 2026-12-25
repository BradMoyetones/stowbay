// What CodeMirror does in Stowbay.
import { autocompletion, closeBrackets, closeBracketsKeymap, completionKeymap } from '@codemirror/autocomplete';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { bracketMatching, indentOnInput, indentUnit, syntaxHighlighting } from '@codemirror/language';
import { highlightSelectionMatches, search, searchKeymap } from '@codemirror/search';
import { EditorState, type Text } from '@codemirror/state';
import { drawSelection, keymap, lineNumbers } from '@codemirror/view';
import { phrases } from './phrases';
import { highlight, theme } from './theme';

/** To look at a text. */
export const DISPLAY = [
    phrases,
    lineNumbers(),
    drawSelection(),
    bracketMatching(),
    highlightSelectionMatches(),
    search({ top: true }),
    syntaxHighlighting(highlight),
    theme,
];

/** To change it. Tab indents; Esc and then Tab leaves the editor. */
export const EDITING = [
    DISPLAY,
    history(),
    indentOnInput(),
    closeBrackets(),
    autocompletion({ icons: false }),
    EditorState.allowMultipleSelections.of(true),
    keymap.of([
        ...closeBracketsKeymap,
        ...completionKeymap,
        ...searchKeymap,
        ...historyKeymap,
        indentWithTab,
        ...defaultKeymap,
    ]),
];

/** What the text already uses to indent. */
export function indentation(text: Text) {
    let least = 0;
    for (const line of text.iterLines(1, Math.min(text.lines, 500) + 1)) {
        const [spaces] = line.match(/^(?:\t| {2,}(?=\S))/) ?? [];
        if (spaces === '\t') return indentUnit.of('\t');
        // With one more space, the continuation of a comment.
        if (spaces && spaces.length % 2 === 0) least = Math.min(least || 8, spaces.length);
    }
    return indentUnit.of(' '.repeat(least || 4));
}
