import { editor } from './editor.js';
import { reportPaste } from './commands.js';
import { toast, isDialogOpen } from './dialogs.js';
import { isTextEntry } from './util.js';
import { t } from './text.js';

export function initClipboardEvents() {
  document.addEventListener('copy', (event) => {
    if (isDialogOpen() || isTextEntry(event.target)) return;
    const text = editor.copySelection();
    if (text === null) return;
    event.preventDefault();
    event.clipboardData.setData('text/plain', text);
    toast(t('toasts.copied'));
  });

  document.addEventListener('cut', (event) => {
    if (isDialogOpen() || isTextEntry(event.target)) return;
    const text = editor.cutSelection();
    if (text === null) return;
    event.preventDefault();
    event.clipboardData.setData('text/plain', text);
    toast(t('toasts.cut'));
  });

  document.addEventListener('paste', (event) => {
    if (isDialogOpen() || isTextEntry(event.target)) return;
    event.preventDefault();
    reportPaste(editor.paste(event.clipboardData.getData('text/plain')));
  });
}
