import { $, make } from './util.js';
import { richText, t, tList } from './text.js';
import { buildSettingsDialog, settings } from './settings.js';

const toastElement = $('#toast');
let toastTimer = 0;

export function toast(message) {
  toastElement.textContent = message;
  toastElement.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastElement.classList.remove('show'), 2400);
}

const askDialog = $('#dlgAsk');
const askInput = $('#askInput');

askInput.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') {
    event.preventDefault();
    askDialog.close('ok');
  }
});

export function ask({ title, value = '', hint = '', okLabel = 'OK' }) {
  return new Promise((resolve) => {
    $('#askTitle').textContent = title;
    richText($('#askHint'), hint);
    $('#askOk').textContent = okLabel;
    askInput.value = value;

    const onClose = () => {
      askDialog.removeEventListener('close', onClose);
      resolve(askDialog.returnValue === 'ok' ? askInput.value : null);
    };
    askDialog.addEventListener('close', onClose);
    askDialog.returnValue = '';
    askDialog.showModal();
    setTimeout(() => {
      askInput.focus();
      askInput.select();
    }, 30);
  });
}

const pasteDialog = $('#dlgPaste');
const pasteText = $('#pasteText');

export function askForLyrics() {
  return new Promise((resolve) => {
    pasteText.value = '';
    const onClose = () => {
      pasteDialog.removeEventListener('close', onClose);
      const mode = pasteDialog.returnValue;
      resolve(mode === 'replace' || mode === 'append' ? { mode, text: pasteText.value } : null);
    };
    pasteDialog.addEventListener('close', onClose);
    pasteDialog.returnValue = '';
    pasteDialog.showModal();
    setTimeout(() => pasteText.focus(), 30);
  });
}

function buildHelp() {
  const grid = $('#helpGrid');
  grid.textContent = '';
  for (const section of tList('help.sections')) {
    const column = make('div');
    column.append(make('h4', '', section.title));
    for (const row of section.rows ?? []) column.append(richText(make('p'), row));
    grid.append(column);
  }
}

export function showHelp() {
  $('#dlgHelp').showModal();
}

export function showSettings() {
  $('#dlgSettings').showModal();
}

export function initDialogs() {
  buildHelp();
  buildSettingsDialog();
  $('#btnSettingsReset').addEventListener('click', () => {
    settings.reset();
    toast(t('toasts.settingsReset'));
  });
}

export function isDialogOpen() {
  return Boolean(document.querySelector('dialog[open]'));
}
