import { EFFECTS } from './effects.js';
import { editor } from './editor.js';
import { toggleEffect } from './commands.js';
import { $, isNarrowScreen, make } from './util.js';
import { t } from './text.js';

const menu = $('#menu');
const backdrop = $('#menuBackdrop');

let buildItems = null;
let anchor = { x: 0, y: 0 };
let heading = '';

export function openMenu(build, { x = 0, y = 0, title = '' } = {}) {
  buildItems = build;
  anchor = { x, y };
  heading = title;

  const sheet = isNarrowScreen();
  menu.classList.toggle('sheet', sheet);
  backdrop.hidden = !sheet;
  menu.hidden = false;
  if (sheet) {
    menu.style.left = '';
    menu.style.top = '';
  }
  render();
}

export function closeMenu() {
  menu.hidden = true;
  backdrop.hidden = true;
  buildItems = null;
}

function render() {
  menu.textContent = '';
  const sheet = menu.classList.contains('sheet');
  if (sheet) menu.append(renderSheetHeader());

  const body = make('div', 'menu-body');
  for (const item of buildItems()) body.append(renderItem(item));
  menu.append(body);

  if (!sheet) positionNearPointer();
}

function renderSheetHeader() {
  const header = make('div', 'menu-header');
  header.append(make('span', 'menu-title', heading));
  const close = make('button', 'menu-close', 'Done');
  close.type = 'button';
  close.addEventListener('click', closeMenu);
  header.append(close);
  return header;
}

function renderItem(item) {
  if (item === 'separator') return make('hr');
  if (item.heading) return make('div', 'menu-heading', item.heading);
  if (item.effects) return renderEffectChips();
  if (item.row) return renderRow(item.row);
  return renderEntry(item);
}

function renderEntry(item) {
  const button = make('button', 'menu-entry');
  button.type = 'button';
  button.classList.toggle('danger', Boolean(item.danger));
  button.classList.toggle('checked', Boolean(item.checked));
  button.append(make('span', 'menu-label', item.label));
  if (item.hint) button.append(make('em', 'menu-hint', item.hint));
  button.addEventListener('click', () => activate(item));
  return button;
}

function renderRow(buttons) {
  const row = make('div', 'menu-row');
  for (const item of buttons) {
    const button = make('button', 'menu-row-button', item.label);
    button.type = 'button';
    button.addEventListener('click', () => activate(item));
    row.append(button);
  }
  return row;
}

function renderEffectChips() {
  const selected = editor.selectedWords();
  const grid = make('div', 'chips');
  for (const effect of EFFECTS) {
    const chip = make('button', 'chip', effect.name);
    chip.type = 'button';
    chip.title = t(`effects.${effect.id}`);
    chip.classList.toggle('on', selected.length > 0 && selected.every(({ word }) => word.effects.includes(effect.id)));
    chip.addEventListener('click', () => {
      toggleEffect(effect.id);
      render();
    });
    grid.append(chip);
  }
  return grid;
}

function activate(item) {
  if (item.keepOpen) {
    item.run();
    render();
  } else {
    closeMenu();
    item.run();
  }
}

function positionNearPointer() {
  const box = menu.getBoundingClientRect();
  const margin = 8;
  menu.style.left = `${Math.max(margin, Math.min(anchor.x, innerWidth - box.width - margin))}px`;
  menu.style.top = `${Math.max(margin, Math.min(anchor.y, innerHeight - box.height - margin))}px`;
}

document.addEventListener(
  'pointerdown',
  (event) => {
    if (!menu.hidden && !menu.classList.contains('sheet') && !event.target.closest('#menu')) closeMenu();
  },
  true,
);
backdrop.addEventListener('click', closeMenu);
window.addEventListener('blur', closeMenu);
window.addEventListener('resize', closeMenu);
