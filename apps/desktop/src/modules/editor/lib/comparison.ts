// The lines that are different from those of another text, marked while the person writes.
import { EditorState, RangeSetBuilder, RangeValue, StateEffect, StateField, type Text } from '@codemirror/state';
import { Decoration, EditorView, gutterLineClass, GutterMarker } from '@codemirror/view';
import { compare, compareAgain, type Comparison } from './changes';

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
