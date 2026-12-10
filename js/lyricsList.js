import { editor, keyOf } from './editor.js';
import { player } from './player.js';
import { effectTag } from './effects.js';
import { isTimed, repeatCount } from './model.js';
import { addLine, addWord, editLine, pasteLyrics, selectWord } from './commands.js';
import { openWordMenu, openLineMenu } from './contextMenus.js';
import { isSyncOn } from './sync.js';
import { $, $$, make } from './util.js';
import { t } from './text.js';

const LONG_PRESS_MS = 480;
const MOVE_TOLERANCE = 9;

const list = $('#lines');
let longPressFiredAt = 0;
let playingKey = '';

export function initLyricsList() {
  editor.on('project', render);
  editor.on('edit', ({ structure }) => (structure ? render() : refreshTimedState()));
  editor.on('selection', () => {
    refreshSelection();
    scrollCursorIntoView();
  });

  list.addEventListener('click', onClick);
  list.addEventListener('dblclick', (event) => {
    const chip = event.target.closest('.word');
    if (chip) editLine(Number(chip.dataset.line));
  });
  list.addEventListener('contextmenu', onContextMenu);
  list.addEventListener('pointerdown', onPointerDown);

  $('#btnPasteLyrics').addEventListener('click', pasteLyrics);
  $('#btnAddLine').addEventListener('click', () => addLine());
  $('#btnMultiSelect').addEventListener('click', () => editor.setMultiSelect(!editor.multiSelect));
}

function render() {
  const scrollTop = list.scrollTop;
  list.textContent = '';

  if (!editor.project.lines.length) {
    list.append(renderEmptyState());
    return;
  }

  const fragment = document.createDocumentFragment();
  editor.project.lines.forEach((line, lineIndex) => {
    const row = make('div', line.background ? 'line background' : 'line');
    row.dataset.line = lineIndex;

    const number = make('span', 'line-number', String(lineIndex + 1));
    number.dataset.line = lineIndex;
    number.title = t('tips.lineNumber');

    const words = make('div', 'words');
    line.words.forEach((word, index) => words.append(renderWord(word, lineIndex, index)));

    const add = make('button', 'add-word', '+');
    add.dataset.line = lineIndex;
    add.title = t('tips.addToLine');
    add.setAttribute('aria-label', `Add a word to line ${lineIndex + 1}`);

    row.append(number, words, add);
    fragment.append(row);
  });
  list.append(fragment);
  list.scrollTop = scrollTop;
  playingKey = '';
  refreshSelection();
}

function renderWord(word, line, index) {
  const classes = ['word'];
  if (word.joined) classes.push('joined');
  if (!isTimed(word)) classes.push('untimed');
  const chip = make('span', classes.join(' '), word.text);
  chip.dataset.line = line;
  chip.dataset.index = index;
  if (repeatCount(word) > 1) chip.append(make('span', 'rep', t('labels.repeatValue', { count: repeatCount(word) })));
  if (word.effects.length) chip.append(make('span', 'tag', word.effects.map(effectTag).join(' ')));
  return chip;
}

function renderEmptyState() {
  const box = make('div', 'empty');
  box.append(make('b', '', 'No lyrics yet'));
  box.append(t('hints.emptyLyrics'));
  box.append(make('br'));
  const paste = make('button', 'btn primary', 'Paste lyrics');
  paste.addEventListener('click', pasteLyrics);
  box.append(paste);
  return box;
}

function refreshSelection() {
  for (const chip of $$('.word', list)) {
    const line = Number(chip.dataset.line);
    const index = Number(chip.dataset.index);
    chip.classList.toggle('selected', editor.selected.has(keyOf(line, index)));
    chip.classList.toggle('cursor', editor.cursor?.line === line && editor.cursor?.index === index);
  }
  for (const row of $$('.line', list)) {
    row.classList.toggle('current', editor.cursor?.line === Number(row.dataset.line));
  }
  $('#btnMultiSelect').classList.toggle('on', editor.multiSelect);
  $('#btnMultiSelect').textContent = editor.multiSelect ? 'Done' : 'Select';
}

function refreshTimedState() {
  for (const chip of $$('.word', list)) {
    const word = editor.wordAt(Number(chip.dataset.line), Number(chip.dataset.index));
    chip.classList.toggle('untimed', !word || !isTimed(word));
  }
}

function chipFor(line, index) {
  return $(`.word[data-line="${line}"][data-index="${index}"]`, list);
}

function scrollCursorIntoView() {
  if (!editor.cursor || !list.offsetParent) return;
  chipFor(editor.cursor.line, editor.cursor.index)?.scrollIntoView({ block: 'nearest' });
}

export function highlightPlaying(time) {
  let key = '';
  outer: for (let line = 0; line < editor.project.lines.length; line++) {
    const words = editor.project.lines[line].words;
    for (let index = 0; index < words.length; index++) {
      const word = words[index];
      if (isTimed(word) && time >= word.start && time < word.end) {
        key = keyOf(line, index);
        break outer;
      }
    }
  }
  if (key === playingKey) return;
  playingKey = key;

  $$('.word.playing', list).forEach((chip) => chip.classList.remove('playing'));
  $$('.line.playing', list).forEach((row) => row.classList.remove('playing'));
  if (!key) return;

  const [line, index] = key.split(':').map(Number);
  const chip = chipFor(line, index);
  if (!chip) return;
  chip.classList.add('playing');
  chip.closest('.line').classList.add('playing');
  if (player.playing && list.offsetParent) chip.scrollIntoView({ block: 'nearest' });
}

function onClick(event) {
  if (Date.now() - longPressFiredAt < 700) return;

  const add = event.target.closest('.add-word');
  if (add) {
    const line = Number(add.dataset.line);
    addWord(line, editor.project.lines[line].words.length - 1);
    return;
  }

  const chip = event.target.closest('.word');
  if (chip) {
    const line = Number(chip.dataset.line);
    const index = Number(chip.dataset.index);
    const options = { extend: event.shiftKey, toggle: event.ctrlKey || event.metaKey };
    if (isSyncOn()) editor.select(line, index, options);
    else selectWord(line, index, options);
    return;
  }

  const number = event.target.closest('.line-number');
  if (number) editor.selectLine(Number(number.dataset.line));
}

function onContextMenu(event) {
  event.preventDefault();
  if (Date.now() - longPressFiredAt < 800) return;
  openMenuFor(event.target, event.clientX, event.clientY);
}

function openMenuFor(target, x, y) {
  const chip = target.closest('.word');
  const row = target.closest('.line-number, .line');
  if (chip) {
    const line = Number(chip.dataset.line);
    const index = Number(chip.dataset.index);
    if (!editor.isSelected(line, index)) editor.select(line, index);
    openWordMenu(x, y);
  } else if (row) {
    openLineMenu(Number(row.dataset.line), x, y);
  }
}

function onPointerDown(event) {
  if (event.pointerType === 'mouse') return;
  if (!event.target.closest('.word, .line-number')) return;

  const { clientX, clientY, target } = event;
  const timer = setTimeout(() => {
    longPressFiredAt = Date.now();
    navigator.vibrate?.(15);
    openMenuFor(target, clientX, clientY);
  }, LONG_PRESS_MS);

  const cancel = () => {
    clearTimeout(timer);
    list.removeEventListener('pointermove', onMove);
  };
  const onMove = (moveEvent) => {
    if (Math.hypot(moveEvent.clientX - clientX, moveEvent.clientY - clientY) > MOVE_TOLERANCE) cancel();
  };
  list.addEventListener('pointermove', onMove);
  list.addEventListener('pointerup', cancel, { once: true });
  list.addEventListener('pointercancel', cancel, { once: true });
}
