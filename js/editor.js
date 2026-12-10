import {
  clampRepeat,
  cloneWord,
  createProject,
  createWord,
  isTimed,
  normalizeProject,
  parseLine,
  parseLines,
  projectEndTime,
  wordsToText,
} from './model.js';
import { clamp, roundMs } from './util.js';

const HISTORY_LIMIT = 120;
const COALESCE_WINDOW_MS = 800;
const MIN_WORD_LENGTH = 0.04;
const LOOK_FIELDS = ['effects', 'intensity', 'attack', 'scale', 'color', 'font'];

export const keyOf = (line, index) => `${line}:${index}`;

export class Editor {
  constructor() {
    this.project = createProject();
    this.selected = new Set();
    this.cursor = null;
    this.multiSelect = false;
    this.clipboard = null;
    this.lookClipboard = null;

    this.listeners = new Map();
    this.undoStack = [];
    this.redoStack = [];
    this.snapshot = JSON.stringify(this.project);
    this.lastLabel = '';
    this.lastCommitAt = 0;
  }

  on(event, listener) {
    if (!this.listeners.has(event)) this.listeners.set(event, []);
    this.listeners.get(event).push(listener);
  }

  emit(event, detail) {
    for (const listener of this.listeners.get(event) ?? []) listener(detail);
  }

  loadProject(project, { fresh = true } = {}) {
    this.project = project;
    if (fresh) {
      this.selected.clear();
      this.cursor = null;
      this.undoStack = [];
      this.redoStack = [];
      this.snapshot = JSON.stringify(project);
    } else {
      this.dropInvalidSelection();
    }
    this.emit('project', { fresh });
    this.emit('selection');
    this.emit('history');
  }

  commit({ label = '', structure = true } = {}) {
    this.growSilentLength();
    const current = JSON.stringify(this.project);
    if (current === this.snapshot) return;

    const now = performance.now();
    const merge = label && label === this.lastLabel && now - this.lastCommitAt < COALESCE_WINDOW_MS;
    if (!merge) {
      this.undoStack.push(this.snapshot);
      if (this.undoStack.length > HISTORY_LIMIT) this.undoStack.shift();
    }
    this.lastLabel = label;
    this.lastCommitAt = now;
    this.snapshot = current;
    this.redoStack = [];

    this.emit('edit', { structure });
    this.emit('history');
  }

  undo() {
    if (!this.undoStack.length) return false;
    this.redoStack.push(this.snapshot);
    this.snapshot = this.undoStack.pop();
    this.loadProject(normalizeProject(JSON.parse(this.snapshot)), { fresh: false });
    return true;
  }

  redo() {
    if (!this.redoStack.length) return false;
    this.undoStack.push(this.snapshot);
    this.snapshot = this.redoStack.pop();
    this.loadProject(normalizeProject(JSON.parse(this.snapshot)), { fresh: false });
    return true;
  }

  get canUndo() {
    return this.undoStack.length > 0;
  }

  get canRedo() {
    return this.redoStack.length > 0;
  }

  growSilentLength() {
    const end = projectEndTime(this.project);
    if (end + 3 > this.project.silentLength) this.project.silentLength = Math.ceil(end + 8);
  }

  wordAt(line, index) {
    return this.project.lines[line]?.words[index];
  }

  get cursorWord() {
    return this.cursor ? this.wordAt(this.cursor.line, this.cursor.index) : undefined;
  }

  isSelected(line, index) {
    return this.selected.has(keyOf(line, index));
  }

  selectedWords() {
    const result = [];
    for (const key of this.selected) {
      const [line, index] = key.split(':').map(Number);
      const word = this.wordAt(line, index);
      if (word) result.push({ line, index, word });
    }
    return result.sort((a, b) => a.line - b.line || a.index - b.index);
  }

  allPositions() {
    const positions = [];
    this.project.lines.forEach((line, lineIndex) => {
      line.words.forEach((_, index) => positions.push({ line: lineIndex, index }));
    });
    return positions;
  }

  select(line, index, { extend = false, toggle = false } = {}) {
    if (!this.wordAt(line, index)) return;
    const key = keyOf(line, index);

    if (toggle || this.multiSelect) {
      if (this.selected.has(key) && this.selected.size > 1) this.selected.delete(key);
      else this.selected.add(key);
    } else if (extend && this.cursor) {
      if (this.cursor.line === line) {
        const from = Math.min(this.cursor.index, index);
        const to = Math.max(this.cursor.index, index);
        for (let i = from; i <= to; i++) this.selected.add(keyOf(line, i));
      } else {
        this.selected.add(key);
      }
    } else if (!this.selected.has(key) || this.selected.size < 2) {
      this.selected.clear();
      this.selected.add(key);
    }
    this.cursor = { line, index };
    this.emit('selection');
  }

  setSelection(positions, cursor = positions[0] ?? null) {
    this.selected = new Set(positions.map(({ line, index }) => keyOf(line, index)));
    this.cursor = cursor ? { line: cursor.line, index: cursor.index } : null;
    this.emit('selection');
  }

  clearSelection() {
    this.selected.clear();
    this.cursor = null;
    this.emit('selection');
  }

  selectLine(line) {
    const words = this.project.lines[line]?.words ?? [];
    this.setSelection(words.map((_, index) => ({ line, index })));
  }

  selectAll() {
    const positions = this.allPositions();
    if (positions.length) this.setSelection(positions, this.cursor ?? positions[0]);
  }

  setMultiSelect(on) {
    this.multiSelect = on;
    this.emit('selection');
  }

  step(delta, extend = false) {
    const positions = this.allPositions();
    if (!positions.length) return undefined;
    let current = this.cursor
      ? positions.findIndex((p) => p.line === this.cursor.line && p.index === this.cursor.index)
      : -1;
    current = current < 0 ? (delta > 0 ? 0 : positions.length - 1) : clamp(current + delta, 0, positions.length - 1);
    this.select(positions[current].line, positions[current].index, { extend });
    return this.cursorWord;
  }

  stepLine(delta, extend = false) {
    const lines = this.project.lines;
    if (!lines.length) return undefined;
    if (!this.cursor) {
      this.select(0, 0);
      return this.cursorWord;
    }
    const line = clamp(this.cursor.line + delta, 0, lines.length - 1);
    this.select(line, Math.min(this.cursor.index, lines[line].words.length - 1), { extend });
    return this.cursorWord;
  }

  dropInvalidSelection() {
    for (const key of [...this.selected]) {
      const [line, index] = key.split(':').map(Number);
      if (!this.wordAt(line, index)) this.selected.delete(key);
    }
    if (this.cursor && !this.wordAt(this.cursor.line, this.cursor.index)) this.cursor = null;
  }

  newWords(text) {
    return parseLine(text, this.project.style.defaultEffects);
  }

  markAsOwn() {
    delete this.project.demo;
  }

  insertWordsAfter(lineIndex, afterIndex, words) {
    this.markAsOwn();
    words[0].joined = false;
    this.project.lines[lineIndex].words.splice(afterIndex + 1, 0, ...words);
    this.setSelection(words.map((_, i) => ({ line: lineIndex, index: afterIndex + 1 + i })));
    this.commit();
  }

  insertLines(atIndex, lines) {
    this.markAsOwn();
    this.project.lines.splice(atIndex, 0, ...lines);
    const positions = [];
    lines.forEach((line, i) => line.words.forEach((_, index) => positions.push({ line: atIndex + i, index })));
    this.setSelection(positions);
    this.commit();
  }

  rewriteLine(lineIndex, text) {
    const parsed = this.newWords(text);
    if (!parsed.words.length) {
      this.removeLine(lineIndex);
      return;
    }
    this.markAsOwn();
    const old = this.project.lines[lineIndex].words;
    parsed.words.forEach((word, i) => {
      if (!old[i]) return;
      const { text, joined, repeat } = word;
      Object.assign(word, cloneWord(old[i]), { text, joined });
      if (repeat > 1) word.repeat = repeat;
      else delete word.repeat;
    });
    const line = this.project.lines[lineIndex];
    line.words = parsed.words;
    line.background = parsed.background;
    this.setSelection([{ line: lineIndex, index: 0 }]);
    this.commit();
  }

  removeSelected() {
    const selected = this.selectedWords();
    if (!selected.length) return;

    const byLine = new Map();
    for (const { line, index } of selected) {
      if (!byLine.has(line)) byLine.set(line, []);
      byLine.get(line).push(index);
    }
    const anchor = this.cursor ?? { line: 0, index: 0 };

    for (const line of [...byLine.keys()].sort((a, b) => b - a)) {
      for (const index of byLine.get(line).sort((a, b) => b - a)) {
        this.project.lines[line].words.splice(index, 1);
      }
      if (!this.project.lines[line].words.length) this.project.lines.splice(line, 1);
    }

    const lines = this.project.lines;
    if (lines.length) {
      const line = clamp(anchor.line, 0, lines.length - 1);
      this.setSelection([{ line, index: Math.min(anchor.index, lines[line].words.length - 1) }]);
    } else {
      this.clearSelection();
    }
    this.commit();
  }

  removeLine(lineIndex) {
    if (!this.project.lines[lineIndex]) return;
    this.project.lines.splice(lineIndex, 1);
    if (this.project.lines.length) {
      this.setSelection([{ line: Math.min(lineIndex, this.project.lines.length - 1), index: 0 }]);
    } else {
      this.clearSelection();
    }
    this.commit();
  }

  moveLine(lineIndex, delta) {
    const target = lineIndex + delta;
    const lines = this.project.lines;
    if (target < 0 || target >= lines.length) return;
    [lines[lineIndex], lines[target]] = [lines[target], lines[lineIndex]];
    this.setSelection([{ line: target, index: 0 }]);
    this.commit();
  }

  setLineOption(lineIndex, option, value) {
    this.project.lines[lineIndex][option] = value;
    this.commit();
  }

  splitWord(pieces) {
    const [selected, ...others] = this.selectedWords();
    if (!selected || others.length || pieces.length < 2) return false;

    const { line, index, word } = selected;
    const totalLength = pieces.reduce((sum, piece) => sum + piece.length, 0);
    let used = 0;
    const parts = pieces.map((text, i) => {
      const part = cloneWord(word);
      delete part.repeat;
      part.text = text;
      part.joined = i === 0 ? word.joined : true;
      if (isTimed(word)) {
        const length = word.end - word.start;
        part.start = roundMs(word.start + (length * used) / totalLength);
        used += text.length;
        part.end = roundMs(word.start + (length * used) / totalLength);
      }
      return part;
    });

    this.project.lines[line].words.splice(index, 1, ...parts);
    this.setSelection(parts.map((_, i) => ({ line, index: index + i })), { line, index });
    this.commit();
    return true;
  }

  mergeWithNext() {
    const [selected] = this.selectedWords();
    if (!selected) return false;
    const { line, index, word } = selected;
    const next = this.wordAt(line, index + 1);
    if (!next) return false;

    word.text = (word.text + next.text).slice(0, 60);
    delete word.repeat;
    if (isTimed(word) && isTimed(next)) {
      word.start = Math.min(word.start, next.start);
      word.end = Math.max(word.end, next.end);
    } else if (isTimed(next)) {
      word.start = next.start;
      word.end = next.end;
    }
    this.project.lines[line].words.splice(index + 1, 1);
    this.setSelection([{ line, index }]);
    this.commit();
    return true;
  }

  toggleEffect(id) {
    const selected = this.selectedWords();
    if (!selected.length) return false;
    const allHave = selected.every(({ word }) => word.effects.includes(id));
    for (const { word } of selected) {
      const at = word.effects.indexOf(id);
      if (allHave && at >= 0) word.effects.splice(at, 1);
      else if (!allHave && at < 0) word.effects.push(id);
    }
    this.commit();
    return true;
  }

  updateSelected(change, label, structure = false) {
    const selected = this.selectedWords();
    if (!selected.length) return;
    for (const { word } of selected) change(word);
    this.commit({ label, structure });
  }

  setRepeat(count) {
    const value = clampRepeat(count);
    this.updateSelected((word) => {
      if (value > 1) word.repeat = value;
      else delete word.repeat;
    }, 'repeat', true);
    return value;
  }

  copyLook() {
    const word = this.cursorWord;
    if (!word) return false;
    this.lookClipboard = pickLook(word);
    return true;
  }

  pasteLook() {
    if (!this.lookClipboard) return false;
    const selected = this.selectedWords();
    if (!selected.length) return false;
    for (const { word } of selected) applyLook(word, this.lookClipboard);
    this.commit();
    return true;
  }

  applyLookTo(scope) {
    const source = this.cursorWord;
    if (!source) return false;
    const look = pickLook(source);
    this.project.lines.forEach((line, lineIndex) => {
      if (scope === 'all' || lineIndex === this.cursor.line) line.words.forEach((word) => applyLook(word, look));
    });
    this.commit();
    return true;
  }

  setStartAt(time) {
    const word = this.cursorWord;
    if (!word) return false;
    const start = roundMs(time);
    if (!isTimed(word)) {
      word.start = start;
      word.end = roundMs(start + 0.4);
    } else {
      word.start = start;
      if (word.end < start + MIN_WORD_LENGTH) word.end = roundMs(start + 0.3);
    }
    this.commit({ label: 'timing', structure: false });
    return true;
  }

  setEndAt(time) {
    const word = this.cursorWord;
    if (!word) return false;
    const end = roundMs(time);
    if (!isTimed(word)) {
      word.start = roundMs(Math.max(0, end - 0.4));
      word.end = end;
    } else {
      word.end = roundMs(Math.max(end, word.start + MIN_WORD_LENGTH));
    }
    this.commit({ label: 'timing', structure: false });
    return true;
  }

  setTimeField(edge, value) {
    const word = this.cursorWord;
    if (!word || !Number.isFinite(value)) return;
    if (!isTimed(word)) {
      word.start = Math.max(0, edge === 'start' ? value : value - 0.4);
      word.end = edge === 'end' ? value : value + 0.4;
    } else if (edge === 'start') {
      word.start = roundMs(clamp(value, 0, word.end - MIN_WORD_LENGTH));
    } else {
      word.end = roundMs(Math.max(value, word.start + MIN_WORD_LENGTH));
    }
    this.commit({ label: 'timing', structure: false });
  }

  nudge(edge, seconds) {
    const timed = this.selectedWords().filter(({ word }) => isTimed(word));
    if (!timed.length) return false;
    for (const { word } of timed) {
      if (edge === 'both') {
        const shift = Math.max(seconds, -word.start);
        word.start = roundMs(word.start + shift);
        word.end = roundMs(word.end + shift);
      } else if (edge === 'start') {
        word.start = roundMs(clamp(word.start + seconds, 0, word.end - MIN_WORD_LENGTH));
      } else {
        word.end = roundMs(Math.max(word.start + MIN_WORD_LENGTH, word.end + seconds));
      }
    }
    this.commit({ label: 'nudge', structure: false });
    return true;
  }

  clearTiming() {
    const selected = this.selectedWords();
    if (!selected.length) return false;
    for (const { word } of selected) {
      word.start = null;
      word.end = null;
    }
    this.commit({ structure: false });
    return true;
  }

  copySelection() {
    const groups = this.selectionGroups();
    if (!groups.length) return null;
    const text = groups.map((group) => wordsToText(group.words)).join('\n');
    this.clipboard = { text, groups: groups.map((group) => ({ ...group, words: group.words.map(cloneWord) })) };
    return text;
  }

  cutSelection() {
    const text = this.copySelection();
    if (text !== null) this.removeSelected();
    return text;
  }

  paste(text) {
    const groups = this.clipboard && text === this.clipboard.text ? this.clipboard.groups : this.groupsFromText(text);
    return this.insertGroups(groups.map(freshGroup), this.cursor);
  }

  duplicateSelection() {
    const groups = this.selectionGroups();
    if (!groups.length) return 0;
    const last = this.selectedWords().at(-1);
    return this.insertGroups(groups.map(freshGroup), { line: last.line, index: last.index });
  }

  selectionGroups() {
    const groups = [];
    for (const { line, index, word } of this.selectedWords()) {
      let group = groups.at(-1);
      if (!group || group.line !== line) {
        group = { line, words: [], wholeLine: false, background: this.project.lines[line].background };
        groups.push(group);
      }
      group.words.push(word);
      group.wholeLine = group.words.length === this.project.lines[line].words.length;
    }
    return groups;
  }

  groupsFromText(text) {
    const lines = parseLines(text, this.project.style.defaultEffects);
    return lines.map((line) => ({ words: line.words, background: line.background, wholeLine: lines.length > 1 }));
  }

  replaceLines(lines) {
    this.markAsOwn();
    this.project.lines = lines;
    this.setSelection(lines.length ? [{ line: 0, index: 0 }] : []);
    this.commit();
  }

  insertGroups(groups, anchor) {
    if (!groups.length) return 0;
    const count = groups.reduce((sum, group) => sum + group.words.length, 0);

    if (groups.length === 1 && !groups[0].wholeLine && anchor) {
      this.insertWordsAfter(anchor.line, anchor.index, groups[0].words);
    } else {
      const at = anchor ? anchor.line + 1 : this.project.lines.length;
      const lines = groups.map((group) => ({ words: group.words, background: Boolean(group.background), align: '' }));
      this.insertLines(at, lines);
    }
    return count;
  }
}

function freshGroup(group) {
  const words = group.words.map((word) => {
    const copy = cloneWord(word);
    copy.start = null;
    copy.end = null;
    return copy;
  });
  return { ...group, words };
}

function pickLook(word) {
  const look = {};
  for (const field of LOOK_FIELDS) look[field] = structuredClone(word[field]);
  return look;
}

function applyLook(word, look) {
  for (const field of LOOK_FIELDS) {
    if (look[field] === undefined) delete word[field];
    else word[field] = structuredClone(look[field]);
  }
}

export const editor = new Editor();
