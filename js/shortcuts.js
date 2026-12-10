import { editor } from './editor.js';
import { player } from './player.js';
import { effectForKey } from './effects.js';
import * as commands from './commands.js';
import { addLine, addWord } from './commands.js';
import { closeMenu } from './menus.js';
import { isDialogOpen, showHelp } from './dialogs.js';
import { cancelSyncStep, isSyncOn, pressSync, releaseSync, setSync, syncBack, toggleSync } from './sync.js';
import { settings } from './settings.js';
import { isFullscreen, toggleFullscreen } from './preview.js';
import { saveProjectFile } from './files.js';
import { isTextEntry } from './util.js';

export function initShortcuts() {
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);

  document.addEventListener('change', (event) => {
    const target = event.target;
    const losesFocus = target.tagName === 'SELECT' || ['range', 'checkbox', 'color'].includes(target.type);
    if (losesFocus) setTimeout(() => target.blur(), 0);
  });
}

function onKeyDown(event) {
  if (isDialogOpen() || isTextEntry(event.target)) return;
  if (event.target.type === 'range' && event.key.startsWith('Arrow')) return;

  const handled = handleKey(event);
  if (handled) event.preventDefault();
}

function onKeyUp(event) {
  if (isDialogOpen() || isTextEntry(event.target)) return;
  if (event.key !== ' ') return;
  if (isSyncOn()) releaseSync();
  event.preventDefault();
}

function handleKey(event) {
  const { key, shiftKey } = event;
  const upper = key.length === 1 ? key.toUpperCase() : key;
  const fine = shiftKey ? settings.fineNudge : settings.nudge;

  if (event.ctrlKey || event.metaKey) return handleCtrlKey(event, upper);

  if (event.altKey && event.code === 'KeyC') {
    commands.copyLook();
    return true;
  }
  if (event.altKey && event.code === 'KeyV') {
    commands.pasteLook();
    return true;
  }
  if (event.altKey && (key === 'ArrowLeft' || key === 'ArrowRight')) {
    commands.nudge('both', (key === 'ArrowLeft' ? -1 : 1) * fine);
    return true;
  }
  if (event.altKey) return false;

  if (key === ' ') {
    if (event.repeat) return true;
    if (isSyncOn() && !shiftKey) pressSync();
    else player.toggle();
    return true;
  }

  switch (key) {
    case 'ArrowLeft': commands.moveCursor(-1, shiftKey); return true;
    case 'ArrowRight': commands.moveCursor(1, shiftKey); return true;
    case 'ArrowUp': commands.moveCursorLine(-1, shiftKey); return true;
    case 'ArrowDown': commands.moveCursorLine(1, shiftKey); return true;
    case '[': case '{': commands.nudge('start', -fine); return true;
    case ']': case '}': commands.nudge('start', fine); return true;
    case ',': case '<': commands.nudge('end', -fine); return true;
    case '.': case '>': commands.nudge('end', fine); return true;
    case '+': case '=': addWord(); return true;
    case 'Enter': commands.editLine(); return true;
    case 'Home': player.seek(0); return true;
    case '?': showHelp(); return true;
    case 'Backspace':
      if (isSyncOn()) {
        syncBack();
        return true;
      }
    case 'Delete':
      if (shiftKey) commands.removeLine();
      else commands.removeSelection();
      return true;
    case 'Escape': return handleEscape();
  }

  switch (upper) {
    case 'T': toggleSync(); return true;
    case 'I': commands.setStartHere(); return true;
    case 'O': commands.setEndHere(); return true;
    case 'P': commands.previewWord(); return true;
    case 'J': player.seek(player.time - 2); return true;
    case 'L': player.seek(player.time + 2); return true;
    case 'N': addLine(); return true;
    case 'R': commands.changeRepeat(shiftKey ? -1 : 1); return true;
    case 'S': commands.splitWord(); return true;
    case 'M': commands.mergeWithNext(); return true;
    case 'F': toggleFullscreen(); return true;
  }

  const effect = effectForKey(upper);
  if (effect) {
    commands.toggleEffect(effect.id);
    return true;
  }
  return false;
}

function handleCtrlKey(event, upper) {
  switch (upper) {
    case 'Z':
      if (event.shiftKey) commands.redo();
      else commands.undo();
      return true;
    case 'Y': commands.redo(); return true;
    case 'S': saveProjectFile(); return true;
    case 'A': editor.selectAll(); return true;
    case 'D': commands.duplicateSelection(); return true;
    default: return false;
  }
}

function handleEscape() {
  closeMenu();
  if (isFullscreen()) toggleFullscreen(false);
  else if (cancelSyncStep()) return true;
  else if (isSyncOn()) setSync(false);
  else if (editor.multiSelect) editor.setMultiSelect(false);
  else editor.clearSelection();
  return true;
}
