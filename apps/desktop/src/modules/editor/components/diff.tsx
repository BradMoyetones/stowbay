import { useEffect, useRef } from 'react';
import { unifiedMergeView } from '@codemirror/merge';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { languageOf } from '../lib/languages';
import { DISPLAY } from '../lib/setup';

/** The whole text `to`, with what it does not have from `from` in red, and what is only in it in green. */
export function Diff({ from, to, name }: { from: string; to: string; name: string }) {
    const host = useRef<HTMLDivElement>(null);
    useEffect(() => {
        let view: EditorView | undefined;
        let there = true;
        // With the language from the beginning: what was deleted is only coloured once.
        void Promise.resolve(languageOf(name)?.load())
            .catch(console.error)
            .then((support) => {
                if (!there) return;
                view = new EditorView({
                    parent: host.current!,
                    doc: to,
                    extensions: [
                        DISPLAY,
                        support ?? [],
                        EditorState.readOnly.of(true),
                        EditorView.contentAttributes.of({ 'aria-label': name }),
                        unifiedMergeView({
                            original: from,
                            gutter: false,
                            mergeControls: false,
                            collapseUnchanged: { margin: 3, minSize: 6 },
                        }),
                    ],
                });
            });
        return () => {
            there = false;
            view?.destroy();
        };
    }, [from, to, name]);
    return (
        <div
            ref={host}
            className="h-full min-h-0 min-w-0 flex-1 overflow-hidden rounded-xl border bg-background select-text"
        />
    );
}
