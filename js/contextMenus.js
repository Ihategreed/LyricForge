import { editor } from './editor.js';
import { openMenu } from './menus.js';
import * as commands from './commands.js';
import { loadDemoProject } from './files.js';
import { $ } from './util.js';
import { t } from './text.js';

function wordItems({ withEffects }) {
  return [
    ...(withEffects ? [{ heading: 'Effects (they stack)' }, { effects: true }, 'separator'] : []),
    {
      row: [
        { label: 'Copy', run: commands.copySelection },
        { label: 'Cut', run: commands.cutSelection },
        { label: 'Paste', run: commands.pasteFromClipboard },
        { label: 'Duplicate', run: commands.duplicateSelection },
      ],
    },
    'separator',
    { heading: t('menus.repeatHeading') },
    {
      row: [
        { label: t('menus.repeatOff'), run: () => commands.setRepeat(1) },
        ...[2, 3, 4, 6].map((count) => ({ label: t('labels.repeatValue', { count }), run: () => commands.setRepeat(count) })),
      ],
    },
    'separator',
    { label: 'Edit line text', hint: 'Enter', run: () => commands.editLine() },
    { label: 'Add word after', hint: '+', run: () => commands.addWord() },
    { label: 'Split word', hint: 'S', run: commands.splitWord },
    { label: 'Merge with next', hint: 'M', run: commands.mergeWithNext },
    'separator',
    {
      row: [
        { label: 'Start = now', run: commands.setStartHere },
        { label: 'End = now', run: commands.setEndHere },
        { label: 'Clear timing', run: commands.clearTiming },
      ],
    },
    {
      row: [
        { label: 'Copy look', run: commands.copyLook },
        { label: 'Paste look', run: commands.pasteLook },
      ],
    },
    {
      row: [
        { label: 'Look to line', run: () => commands.applyLookTo('line') },
        { label: 'Look to all', run: () => commands.applyLookTo('all') },
      ],
    },
    'separator',
    { label: 'Delete word', hint: 'Del', danger: true, run: commands.removeSelection },
    { label: 'Delete line', hint: 'Shift+Del', danger: true, run: () => commands.removeLine() },
  ];
}

export function openWordMenu(x, y) {
  const word = editor.cursorWord;
  openMenu(() => wordItems({ withEffects: true }), { x, y, title: word ? `“${word.text}”` : 'Word' });
}

export function openEffectsSheet() {
  const word = editor.cursorWord;
  openMenu(() => [{ effects: true }], { title: word ? `Effects for “${word.text}”` : 'Effects' });
}

export function openMoreSheet() {
  if (!editor.cursor) {
    openGeneralMenu();
    return;
  }
  openMenu(() => wordItems({ withEffects: false }), { title: `“${editor.cursorWord.text}”` });
}

export function openLineMenu(line, x, y) {
  const lineData = () => editor.project.lines[line];
  openMenu(
    () => [
      { label: 'Edit line text', run: () => commands.editLine(line) },
      { label: 'Add line below', run: () => commands.addLine(line) },
      { label: 'Add line above', run: () => commands.addLine(line - 1) },
      { label: 'Duplicate line', run: () => duplicateLine(line) },
      { label: 'Move up', run: () => editor.moveLine(line, -1) },
      { label: 'Move down', run: () => editor.moveLine(line, 1) },
      'separator',
      { label: 'Background vocal', checked: lineData().background, run: () => editor.setLineOption(line, 'background', !lineData().background) },
      { label: 'Align left', checked: lineData().align === 'left', run: () => editor.setLineOption(line, 'align', 'left') },
      { label: 'Align centre', checked: lineData().align === 'center', run: () => editor.setLineOption(line, 'align', 'center') },
      { label: 'Align right', checked: lineData().align === 'right', run: () => editor.setLineOption(line, 'align', 'right') },
      { label: 'Default alignment', checked: !lineData().align, run: () => editor.setLineOption(line, 'align', '') },
      'separator',
      { label: 'Delete line', danger: true, run: () => commands.removeLine(line) },
    ],
    { x, y, title: `Line ${line + 1}` },
  );
}

function duplicateLine(line) {
  editor.selectLine(line);
  commands.duplicateSelection();
}

function openGeneralMenu() {
  openMenu(
    () => [
      { label: 'Paste lyrics', run: commands.pasteLyrics },
      { label: 'Add a line', run: () => commands.addLine() },
      { label: 'Select all words', run: () => editor.selectAll() },
      'separator',
      { label: 'Import a song', run: () => $('#fileAudio').click() },
      { label: 'Load the demo', run: loadDemoProject },
      'separator',
      { label: 'Undo', run: commands.undo },
      { label: 'Redo', run: commands.redo },
    ],
    { title: 'Lyricforge' },
  );
}
