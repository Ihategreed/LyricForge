import { editor } from './editor.js';
import { player } from './player.js';
import { toast } from './dialogs.js';
import { settings } from './settings.js';
import { t } from './text.js';
import { $, formatTime, roundMs } from './util.js';
import { isTimed, wordsToText } from './model.js';

const MIN_SPAN = 0.06;
const CHAIN_WORD_LENGTH = 0.45;
const CHAIN_GAP = 0.02;

let active = false;
let open = null;
let lastChained = null;

export function isSyncOn() {
  return active;
}

const mode = () => settings.get('syncMode');
const unit = () => (mode() === 'chain' ? 'word' : settings.get('syncUnit'));

export function toggleSync() {
  setSync(!active);
}

export function setSync(on) {
  cancelOpen();
  active = on;
  lastChained = null;
  editor.setMultiSelect(false);

  if (on && !editor.project.lines.length) {
    active = false;
    toast(t('sync.toasts.noLyrics'));
  }
  if (active && !editor.cursor) {
    const first = firstUntimedPosition();
    editor.select(first.line, first.index);
  }
  if (active) toast(t(`sync.toasts.on${mode()[0].toUpperCase()}${mode().slice(1)}`));
  $('#btnSync').classList.toggle('on', active);
  $('#tapBtn').hidden = !active;
  refresh();
}

function firstUntimedPosition() {
  const positions = editor.allPositions();
  return positions.find((p) => !isTimed(editor.wordAt(p.line, p.index))) ?? positions[0];
}

function currentTargets() {
  const cursor = editor.cursor;
  if (!cursor) return [];
  const line = editor.project.lines[cursor.line];
  if (!line) return [];
  const picks = unit() === 'line' ? line.words.map((word, index) => ({ line: cursor.line, index, word })) : [{ line: cursor.line, index: cursor.index, word: line.words[cursor.index] }];
  return picks.filter((pick) => pick.word);
}

function targetLabel() {
  const cursor = editor.cursor;
  if (!cursor) return '…';
  if (unit() === 'line') {
    const text = wordsToText(editor.project.lines[cursor.line]?.words ?? []);
    return text.length > 38 ? `${text.slice(0, 37)}…` : text;
  }
  return editor.cursorWord?.text ?? '…';
}

function tapTime(reacting) {
  const offset = reacting ? settings.get('syncLatency') / 1000 : 0;
  return roundMs(Math.max(0, player.time - offset));
}

export function pressSync() {
  if (!active) return;
  if (!editor.cursor) return;

  const closing = open && mode() === 'startStop';
  const wasPlaying = player.playing;
  if (!wasPlaying && !closing) {
    if (!settings.get('syncAutoPlay')) {
      toast(t('sync.toasts.pressPlay'));
      return;
    }
    player.play();
  }
  const time = tapTime(wasPlaying);

  if (mode() === 'chain') tapChain(time);
  else if (closing) finish(time);
  else begin(time);
  refresh();
}

export function releaseSync() {
  if (!active || mode() !== 'hold' || !open) return;
  finish(tapTime(true));
  refresh();
}

function begin(time) {
  const picks = currentTargets();
  if (!picks.length) return;
  open = {
    start: time,
    targets: picks.map((pick) => ({
      ...pick,
      before: { start: pick.word.start, end: pick.word.end },
      weight: Math.max(1, pick.word.text.length),
    })),
  };
  applySpan(time);
}

function finish(time) {
  if (!open) return;
  applySpan(time);
  const last = open.targets.at(-1);
  open = null;
  editor.commit({ label: 'sync', structure: false });
  advanceFrom(last);
}

function applySpan(end) {
  const { start, targets } = open;
  const total = targets.reduce((sum, target) => sum + target.weight, 0);
  const stop = Math.max(end, roundMs(start + MIN_SPAN * targets.length));
  let used = 0;
  for (const target of targets) {
    target.word.start = roundMs(start + ((stop - start) * used) / total);
    used += target.weight;
    target.word.end = roundMs(start + ((stop - start) * used) / total);
  }
}

function tapChain(time) {
  const word = editor.cursorWord;
  if (!word) return;
  if (lastChained && lastChained !== word && (lastChained.end == null || lastChained.end > time - CHAIN_GAP)) {
    lastChained.end = Math.max(roundMs(lastChained.start + MIN_SPAN), roundMs(time - CHAIN_GAP));
  }
  word.start = time;
  word.end = roundMs(time + CHAIN_WORD_LENGTH);
  lastChained = word;
  editor.commit({ label: 'sync', structure: false });
  advanceFrom({ line: editor.cursor.line, index: editor.cursor.index });
}

export function updateSync(time) {
  if (open) {
    applySpan(roundMs(time));
    editor.emit('timing');
  }
  refresh();
}

function advanceFrom(position) {
  const next = positionAfter(position);
  if (!next) {
    setSync(false);
    toast(t('sync.toasts.done'));
    return;
  }
  editor.select(next.line, next.index);
}

function positionAfter({ line, index }) {
  const lines = editor.project.lines;
  if (unit() === 'line') return lines[line + 1] ? { line: line + 1, index: 0 } : null;
  if (lines[line]?.words[index + 1]) return { line, index: index + 1 };
  return lines[line + 1] ? { line: line + 1, index: 0 } : null;
}

function positionBefore({ line, index }) {
  const lines = editor.project.lines;
  if (unit() === 'line') return line > 0 ? { line: line - 1, index: 0 } : null;
  if (index > 0) return { line, index: index - 1 };
  return line > 0 ? { line: line - 1, index: lines[line - 1].words.length - 1 } : null;
}

function cancelOpen() {
  if (!open) return false;
  for (const { word, before } of open.targets) {
    word.start = before.start;
    word.end = before.end;
  }
  open = null;
  editor.emit('timing');
  return true;
}

export function cancelSyncStep() {
  if (!active || !open) return false;
  cancelOpen();
  toast(t('sync.toasts.cancelled'));
  refresh();
  return true;
}

export function syncBack() {
  if (!active) return;
  const rewind = settings.get('syncRewind');

  if (open) {
    const startedAt = open.start;
    cancelOpen();
    player.seek(Math.max(0, startedAt - rewind));
    refresh();
    return;
  }

  const here = editor.cursor;
  const previous = here && positionBefore(here);
  if (!previous) return toast(t('sync.toasts.nothingBack'));

  const line = editor.project.lines[previous.line];
  const words = unit() === 'line' ? line.words : [line.words[previous.index]];
  const earliest = Math.min(...words.filter(isTimed).map((word) => word.start), Infinity);
  for (const word of words) {
    word.start = null;
    word.end = null;
  }
  lastChained = null;
  editor.commit({ label: 'sync', structure: false });
  editor.select(previous.line, previous.index);
  if (Number.isFinite(earliest)) player.seek(Math.max(0, earliest - rewind));
  toast(t('sync.toasts.stepBack', { target: targetLabel() }));
  refresh();
}

let lastBanner = '';
let lastButton = '';

function refresh() {
  const banner = $('#syncBanner');
  banner.hidden = !active;
  if ($('#syncMode').value !== mode()) $('#syncMode').value = mode();
  if (!active) {
    lastBanner = '';
    lastButton = '';
    return;
  }

  const target = targetLabel();
  let key;
  if (mode() === 'chain') key = 'chain';
  else if (mode() === 'hold') key = open ? 'holdOpen' : 'hold';
  else if (open) key = 'endOpen';
  else key = player.playing ? 'startPlaying' : settings.get('syncAutoPlay') ? 'startPaused' : 'pressPlay';

  const text = t(`sync.banner.${key}`, { target, time: formatTime(player.time) });
  if (text !== lastBanner) {
    lastBanner = text;
    banner.textContent = text;
  }

  const buttonKey = mode() === 'chain' ? 'tapChain' : mode() === 'hold' ? 'tapHold' : open ? 'tapEnd' : 'tapStart';
  const label = t(`labels.${buttonKey}`);
  if (label !== lastButton) {
    lastButton = label;
    $('#tapBtn').textContent = label;
  }
  $('#tapBtn').classList.toggle('open', Boolean(open));
}

export function initSync() {
  $('#btnSync').addEventListener('click', toggleSync);
  $('#syncMode').value = mode();
  $('#syncMode').addEventListener('change', (event) => {
    cancelOpen();
    settings.set('syncMode', event.target.value);
  });
  settings.onChange((id) => {
    if (open && (id === null || id === 'syncMode' || id === 'syncUnit')) cancelOpen();
    refresh();
  });

  editor.on('selection', () => {
    if (open && !currentTargetsMatchOpen()) cancelOpen();
    refresh();
  });
  editor.on('project', () => {
    open = null;
    lastChained = null;
    refresh();
  });

  const tap = $('#tapBtn');
  tap.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    tap.setPointerCapture(event.pointerId);
    tap.classList.add('down');
    pressSync();
  });
  const release = () => {
    tap.classList.remove('down');
    releaseSync();
  };
  tap.addEventListener('pointerup', release);
  tap.addEventListener('pointercancel', release);
  tap.addEventListener('contextmenu', (event) => event.preventDefault());
}

function currentTargetsMatchOpen() {
  const cursor = editor.cursor;
  if (!open || !cursor) return false;
  const first = open.targets[0];
  return unit() === 'line' ? cursor.line === first.line : cursor.line === first.line && cursor.index === first.index;
}
