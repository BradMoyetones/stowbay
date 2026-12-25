// How CodeMirror looks and behaves in Stowbay. The colours are the tokens of the app.
import { autocompletion, closeBrackets, closeBracketsKeymap, completionKeymap } from '@codemirror/autocomplete';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { bracketMatching, HighlightStyle, indentOnInput, indentUnit, syntaxHighlighting } from '@codemirror/language';
import { highlightSelectionMatches, search, searchKeymap } from '@codemirror/search';
import { EditorState, RangeSetBuilder, RangeValue, StateEffect, StateField, type Text } from '@codemirror/state';
import {
    Decoration,
    drawSelection,
    EditorView,
    gutterLineClass,
    GutterMarker,
    keymap,
    lineNumbers,
} from '@codemirror/view';
import { tags as t } from '@lezer/highlight';
import { compare, compareAgain, type Comparison } from './changes';

export const highlight = HighlightStyle.define([
    {
        tag: [
            t.keyword,
            t.modifier,
            t.meta,
            t.documentMeta,
            t.processingInstruction,
            t.atom,
            t.bool,
            t.null,
            t.number,
            t.self,
            t.tagName,
            t.heading,
        ],
        color: 'var(--code-keyword)',
        fontWeight: '700',
    },
    { tag: [t.string, t.special(t.string), t.regexp, t.attributeValue, t.url], color: 'var(--code-string)' },
    { tag: t.comment, color: 'var(--code-comment)' },
    {
        tag: [t.function(t.variableName), t.function(t.propertyName), t.className, t.typeName],
        color: 'var(--code-function)',
        fontWeight: '700',
    },
    { tag: [t.attributeName, t.propertyName], color: 'var(--code-function)' },
    { tag: [t.special(t.variableName), t.labelName], color: 'var(--code-variable)' },
    // In PHP they stand out, with their `$`. In others they are almost everything: see index.css.
    { tag: t.variableName, class: 'code-variable' },
    { tag: [t.heading, t.strong], fontWeight: '600' },
    { tag: t.emphasis, fontStyle: 'italic' },
    { tag: t.link, textDecoration: 'underline' },
]);

const primary = (amount: number) => `color-mix(in oklab, var(--primary) ${amount}%, transparent)`;
const added = 'color-mix(in oklab, var(--success) 13%, transparent)';
const removed = 'color-mix(in oklab, var(--destructive) 13%, transparent)';

const theme = EditorView.theme({
    '&': { height: '100%', fontSize: '13px', color: 'var(--foreground)', backgroundColor: 'transparent' },
    '&.cm-focused': { outline: 'none' },
    '.cm-scroller': { fontFamily: 'var(--font-mono)', lineHeight: '25px' },
    '.cm-content': { padding: '14px 0', caretColor: 'var(--primary)' },
    '.cm-line': { padding: '0 18px' },
    '.cm-cursor': { borderLeft: '2px solid var(--primary)' },
    '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground': {
        backgroundColor: `${primary(25)} !important`,
    },
    '.cm-selectionMatch': { backgroundColor: primary(12) },
    '&.cm-focused .cm-matchingBracket': { backgroundColor: primary(20) },
    // `<?php` counts as one, and nobody closes it.
    '&.cm-focused .cm-nonmatchingBracket': { backgroundColor: 'transparent' },
    // With a background, because the code goes under it when it is scrolled to the right.
    '.cm-gutters': { backgroundColor: 'var(--background)', border: 'none', color: 'var(--muted-foreground)' },
    '.cm-lineNumbers .cm-gutterElement': { minWidth: '48px', padding: '0' },

    '.cm-changedLine': { backgroundColor: `${added} !important` },
    '.cm-changedLineNumber': {
        background: `linear-gradient(${added}, ${added})`,
        color: 'var(--success)',
    },
    '.cm-deletedChunk': { padding: '0', backgroundColor: removed },
    '.cm-deletedLine': { padding: '0 18px' },
    // Which part of the line, for those that are almost the same.
    '&.cm-merge-b .cm-changedText': { background: 'color-mix(in oklab, var(--success) 22%, transparent)' },
    '& .cm-deletedChunk .cm-deletedText': { background: 'color-mix(in oklab, var(--destructive) 22%, transparent)' },
    '& .cm-collapsedLines': {
        margin: '4px 0',
        padding: '4px 18px',
        background: 'var(--muted)',
        color: 'var(--muted-foreground)',
        fontFamily: 'var(--font-sans)',
        fontSize: '12.5px',
        lineHeight: '20px',
        '&::before, &::after': { content: 'none' },
        '&:hover': { color: 'var(--foreground)' },
    },

    '.cm-tooltip': {
        overflow: 'hidden',
        border: '1px solid var(--border)',
        borderRadius: '8px',
        backgroundColor: 'var(--popover)',
        color: 'var(--popover-foreground)',
    },
    '.cm-tooltip.cm-tooltip-autocomplete > ul': { fontFamily: 'var(--font-mono)', fontSize: '12.5px' },
    '.cm-tooltip.cm-tooltip-autocomplete > ul > li': { padding: '3px 10px' },
    '.cm-tooltip.cm-tooltip-autocomplete > ul > li[aria-selected]': {
        backgroundColor: 'var(--accent)',
        color: 'var(--accent-foreground)',
    },
    '.cm-completionMatchedText': { color: 'var(--primary)', textDecoration: 'none' },
    '.cm-completionDetail': { color: 'var(--muted-foreground)', fontStyle: 'normal' },

    // The search and the line to go to, with the shape of the fields and buttons of the app.
    '.cm-panels': { backgroundColor: 'var(--background)', color: 'inherit' },
    '.cm-panels.cm-panels-top': { borderBottom: '1px solid var(--border)' },
    '.cm-panels.cm-panels-bottom': { borderTop: '1px solid var(--border)' },
    '.cm-searchMatch': { borderRadius: '2px', backgroundColor: 'color-mix(in oklab, var(--warning) 25%, transparent)' },
    '.cm-searchMatch.cm-searchMatch-selected': {
        backgroundColor: 'color-mix(in oklab, var(--warning) 50%, transparent)',
    },
    '.cm-panel.cm-search, .cm-panel.cm-dialog': {
        padding: '10px 48px 2px 18px',
        fontFamily: 'var(--font-sans)',
        fontSize: '13px',
        '& .cm-textfield, & .cm-button, & label': { margin: '0 8px 8px 0', verticalAlign: 'middle' },
        '& .cm-textfield, & .cm-button': {
            height: '32px',
            padding: '0 12px',
            border: '1px solid var(--border)',
            borderRadius: '8px',
            backgroundColor: 'var(--secondary)',
            backgroundImage: 'none',
            color: 'var(--secondary-foreground)',
            fontSize: '13px',
            outline: 'none',
        },
        '& .cm-textfield': { width: '220px', backgroundColor: 'transparent' },
        '& .cm-button': { fontWeight: '500' },
        '& .cm-button:hover': { backgroundColor: 'var(--muted)' },
        '& .cm-textfield:focus, & .cm-button:focus-visible': {
            borderColor: 'var(--ring)',
            boxShadow: `0 0 0 3px ${primary(25)}`,
        },
        '& label': {
            display: 'inline-flex',
            height: '32px',
            alignItems: 'center',
            gap: '6px',
            color: 'var(--muted-foreground)',
            fontSize: '13px',
        },
        '& label .cm-textfield': { margin: '0' },
        '& input[type=checkbox]': { margin: '0', accentColor: 'var(--primary)' },
        '& [name=close], & .cm-dialog-close': {
            top: '10px',
            right: '12px',
            width: '32px',
            height: '32px',
            borderRadius: '8px',
            color: 'var(--muted-foreground)',
            fontSize: '18px',
            cursor: 'pointer',
        },
        '& [name=close]:hover, & .cm-dialog-close:hover': {
            backgroundColor: 'var(--secondary)',
            color: 'var(--foreground)',
        },
    },
});

const PHRASES = EditorState.phrases.of({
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

/** To look at a text. */
export const DISPLAY = [
    PHRASES,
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

/** What is being compared with the text, or nothing. */
export const compareWith = StateEffect.define<Text | null>();

const LINE = Decoration.line({ class: 'cm-changedLine' });
const NUMBER = new (class extends GutterMarker {
    elementClass = 'cm-changedLineNumber';
})();

/** The lines that are different from those of another text. They are marked. */
export const comparison = StateField.define<Comparison | null>({
    create: () => null,
    update(value, { state, changes, docChanged, effects }) {
        for (const effect of effects) {
            if (effect.is(compareWith)) return effect.value && compare(effect.value, state.doc);
        }
        return value && docChanged ? compareAgain(value, state.doc, changes) : value;
    },
    provide: (field) => [
        EditorView.decorations.compute([field], (state) => mark(state, LINE)),
        gutterLineClass.compute([field], (state) => mark(state, NUMBER)),
    ],
});

function mark<T extends RangeValue>(state: EditorState, mark: T) {
    const marks = new RangeSetBuilder<T>();
    for (const { newFrom, newTo } of state.field(comparison)?.changes ?? []) {
        for (let line = newFrom; line < newTo; line++) {
            const { from } = state.doc.line(line + 1);
            marks.add(from, from, mark);
        }
    }
    return marks.finish();
}
