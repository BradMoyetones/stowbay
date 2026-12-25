/** Whether there is something open on top, with its own keys: a question, a form or a menu. */
export const isCovered = () => !!document.querySelector('[role=dialog], [role=alertdialog], [role=menu]');
