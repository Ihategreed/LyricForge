import { editor } from './editor.js';
import { addWord, editLine, moveCursor } from './commands.js';
import { openEffectsSheet, openMoreSheet } from './contextMenus.js';
import { fitCanvas } from './preview.js';
import { timeline } from './timelinePanel.js';
import { toast } from './dialogs.js';
import { $, $$, isNarrowScreen } from './util.js';
import { t } from './text.js';

const INSPECTOR_TABS = ['word', 'style', 'look', 'project'];

export function setTab(name) {
  document.body.dataset.tab = name;
  if (INSPECTOR_TABS.includes(name)) {
    for (const button of $$('#tabs button')) button.classList.toggle('on', button.dataset.pane === name);
    for (const pane of $$('#right .pane')) pane.classList.toggle('on', pane.dataset.pane === name);
  }
  for (const button of $$('#nav button')) button.classList.toggle('on', button.dataset.nav === name);
  requestAnimationFrame(() => {
    timeline?.resize();
    fitCanvas();
  });
}

export function initLayout() {
  for (const button of $$('#tabs button')) button.addEventListener('click', () => setTab(button.dataset.pane));
  for (const button of $$('#nav button')) button.addEventListener('click', () => setTab(button.dataset.nav));

  $('#quickBar').addEventListener('click', (event) => {
    const button = event.target.closest('[data-action]');
    if (button) runQuickAction(button.dataset.action);
  });

  setTab(isNarrowScreen() ? 'lyrics' : 'word');
  if (isNarrowScreen()) {
    editor.on('selection', () => {
      if (editor.multiSelect) toast(t('toasts.selectMode'));
    });
  }
}

function runQuickAction(action) {
  if (action === 'prev') moveCursor(-1, false);
  else if (action === 'next') moveCursor(1, false);
  else if (action === 'add') addWord();
  else if (action === 'edit') editLine();
  else if (action === 'more') openMoreSheet();
  else if (action === 'effects') {
    if (!editor.cursor) toast(t('toasts.needWord'));
    else openEffectsSheet();
  }
}
