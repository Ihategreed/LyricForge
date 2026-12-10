import { editor } from './editor.js';
import { player } from './player.js';
import { ask, askForLyrics, toast } from './dialogs.js';
import { isTimed, lineToEditableText, MAX_REPEAT, parseLines, repeatCount } from './model.js';
import { settings } from './settings.js';
import { t } from './text.js';

const needWord = () => toast(t('toasts.needWord'));

export function selectWord(line, index, options) {
  editor.select(line, index, options);
  seekToWordIfPaused(editor.wordAt(line, index));
}

export function moveCursor(delta, extend) {
  seekToWordIfPaused(editor.step(delta, extend));
}

export function moveCursorLine(delta, extend) {
  seekToWordIfPaused(editor.stepLine(delta, extend));
}

function seekToWordIfPaused(word) {
  if (!player.playing && word && isTimed(word)) player.seek(word.start + 0.001);
}

export async function pasteLyrics() {
  const result = await askForLyrics();
  if (!result) return;
  const lines = parseLines(result.text, editor.project.style.defaultEffects);
  if (!lines.length) return;

  if (result.mode === 'replace') editor.replaceLines(lines);
  else editor.insertLines(editor.project.lines.length, lines);
  toast(t('toasts.linesAdded', { count: lines.length }));
}

export async function addLine(afterLine = editor.cursor ? editor.cursor.line : editor.project.lines.length - 1) {
  const text = await ask({
    title: t('prompts.newLine.title'),
    hint: t('prompts.newLine.hint'),
    okLabel: t('prompts.newLine.ok'),
  });
  if (text === null) return;
  const [line] = parseLines(text, editor.project.style.defaultEffects);
  if (line) editor.insertLines(afterLine + 1, [line]);
}

export async function addWord(line, afterIndex) {
  const target = line === undefined ? editor.cursor ?? lastWordPosition() : { line, index: afterIndex };
  const text = await ask({
    title: t('prompts.addWord.title'),
    hint: t('prompts.addWord.hint'),
    okLabel: t('prompts.addWord.ok'),
  });
  if (text === null) return;
  const parsed = editor.newWords(text);
  if (!parsed.words.length) return;

  if (target) editor.insertWordsAfter(target.line, target.index, parsed.words);
  else editor.insertLines(0, [parsed]);
}

function lastWordPosition() {
  const lines = editor.project.lines;
  if (!lines.length) return null;
  return { line: lines.length - 1, index: lines.at(-1).words.length - 1 };
}

export async function editLine(line = editor.cursor?.line) {
  if (line === undefined || !editor.project.lines[line]) return needWord();
  const text = await ask({
    title: t('prompts.editLine.title', { line: line + 1 }),
    value: lineToEditableText(editor.project.lines[line]),
    hint: t('prompts.editLine.hint'),
    okLabel: t('prompts.editLine.ok'),
  });
  if (text !== null) editor.rewriteLine(line, text);
}

export async function splitWord() {
  const selected = editor.selectedWords();
  if (selected.length !== 1) return toast(t('toasts.needOneWordToSplit'));

  const { text } = selected[0].word;
  const middle = Math.max(1, Math.floor(text.length / 2));
  const answer = await ask({
    title: t('prompts.splitWord.title'),
    value: `${text.slice(0, middle)}|${text.slice(middle)}`,
    hint: t('prompts.splitWord.hint'),
    okLabel: t('prompts.splitWord.ok'),
  });
  if (answer === null) return;
  const pieces = answer.split('|').map((piece) => piece.trim()).filter(Boolean);
  if (pieces.length >= 2) editor.splitWord(pieces);
}

export function mergeWithNext() {
  if (!editor.selected.size) return needWord();
  if (!editor.mergeWithNext()) toast(t('toasts.noNextWord'));
}

export function removeSelection() {
  if (!editor.selected.size) return needWord();
  editor.removeSelected();
}

export function removeLine(line = editor.cursor?.line) {
  if (line === undefined) return needWord();
  editor.removeLine(line);
}

export async function copySelection() {
  const text = editor.copySelection();
  if (text === null) return needWord();
  await writeSystemClipboard(text);
  toast(t('toasts.copied'));
}

export async function cutSelection() {
  const text = editor.cutSelection();
  if (text === null) return needWord();
  await writeSystemClipboard(text);
  toast(t('toasts.cut'));
}

export async function pasteFromClipboard() {
  let text = '';
  try {
    text = await navigator.clipboard.readText();
  } catch {
    text = editor.clipboard?.text ?? '';
  }
  reportPaste(editor.paste(text));
}

export function reportPaste(count) {
  if (!count) toast(t('toasts.nothingToPaste'));
  else toast(t(count === 1 ? 'toasts.pastedOne' : 'toasts.pastedMany', { count }));
}

export function duplicateSelection() {
  if (!editor.duplicateSelection()) needWord();
}

async function writeSystemClipboard(text) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
  }
}

export function toggleEffect(id) {
  if (!editor.toggleEffect(id)) return needWord();
  if (!player.playing && editor.cursorWord && isTimed(editor.cursorWord)) previewWord(true);
}

export function copyLook() {
  if (editor.copyLook()) toast(t('toasts.lookCopied'));
  else needWord();
}

export function pasteLook() {
  if (!editor.lookClipboard) return toast(t('toasts.copyLookFirst'));
  if (!editor.pasteLook()) needWord();
}

export function applyLookTo(scope) {
  if (!editor.applyLookTo(scope)) return needWord();
  toast(t(scope === 'all' ? 'toasts.lookToAll' : 'toasts.lookToLine'));
}

export function previewWord(quiet = false) {
  const word = editor.cursorWord;
  if (!word || !isTimed(word)) {
    if (!quiet) toast(t('toasts.timeWordFirst'));
    return;
  }
  player.seek(Math.max(0, word.start - settings.get('previewLead')));
  player.playUntil(word.end + 0.6);
}

export function setStartHere() {
  if (!editor.setStartAt(player.time)) needWord();
}

export function setEndHere() {
  if (!editor.setEndAt(player.time)) needWord();
}

export function nudge(edge, seconds) {
  if (!editor.nudge(edge, seconds)) toast(t('toasts.needTimedWord'));
}

export function clearTiming() {
  if (!editor.clearTiming()) needWord();
}

export function undo() {
  if (!editor.undo()) toast(t('toasts.nothingToUndo'));
}

export function redo() {
  if (!editor.redo()) toast(t('toasts.nothingToRedo'));
}

export function setRepeat(count) {
  if (!editor.selected.size) return needWord();
  const value = editor.setRepeat(count);
  const word = editor.cursorWord;
  toast(value > 1 ? t('toasts.repeatSet', { word: word?.text ?? '', count: value }) : t('toasts.repeatOff'));
  if (!player.playing && word && isTimed(word)) previewWord(true);
}

export function changeRepeat(delta) {
  const word = editor.cursorWord;
  if (!word) return needWord();
  setRepeat(Math.min(MAX_REPEAT, Math.max(1, repeatCount(word) + delta)));
}
