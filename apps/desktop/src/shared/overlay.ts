/** When what was on top goes away and nothing in particular had opened it: back to the files, or to the text. */
export const focusContent = () =>
    (document.getElementById('files') ?? document.querySelector<HTMLElement>('main .cm-content'))?.focus();

/** Whether there is something open on top, with its own keys: a question, a form or a menu. */
export const isCovered = () => !!document.querySelector('[role=dialog], [role=alertdialog], [role=menu]');
