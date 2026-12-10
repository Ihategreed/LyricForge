import { clamp } from './util.js';
import { EFFECT_IDS } from './effects.js';

export const PROJECT_VERSION = 2;
export const ASPECT_RATIOS = ['16:9', '9:16', '1:1', '4:5', '4:3'];
export const EXPORT_HEIGHTS = [720, 1080, 1440];
export const FONT_NAME_PATTERN = /^[A-Za-z0-9 _-]{1,40}$/;
export const MAX_REPEAT = 32;

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;
const ALIGNMENTS = ['left', 'center', 'right'];
const BACKGROUND_TYPES = ['solid', 'gradient', 'dynamic', 'image'];
const DEFAULT_BLOB_COLORS = ['#1ed760', '#7c3aed', '#2563eb', '#db2777'];

export const DEFAULT_STYLE = {
  font: 'Figtree',
  weight: 800,
  size: 110,
  lineHeight: 1.15,
  lineGap: 0.35,
  uppercase: false,
  align: 'left',
  color: '#ffffff',
  unsungBrightness: 0.28,
  otherLinesOpacity: 0.45,
  blurInactive: true,
  blurStep: 1.2,
  blurMax: 6,
  activeLinePosition: 0.4,
  lift: 0.04,
  glow: 0.3,
  showInterludes: true,
  interludeMinGap: 4,
};

export const DEFAULT_BACKGROUND = {
  type: 'dynamic',
  color: '#121212',
  color2: '#1ed760',
  angle: 135,
  speed: 1,
  blur: 20,
  dim: 0.35,
  imageName: '',
};

const LIMITS = {
  weight: [100, 900],
  size: [20, 400],
  lineHeight: [0.5, 3],
  lineGap: [0, 3],
  unsungBrightness: [0, 1],
  otherLinesOpacity: [0, 1],
  blurStep: [0, 10],
  blurMax: [0, 30],
  activeLinePosition: [0.1, 0.9],
  lift: [0, 0.5],
  glow: [0, 3],
  interludeMinGap: [1, 60],
  angle: [0, 360],
  speed: [0, 4],
  blur: [0, 60],
  dim: [0, 0.95],
};

export function createProject() {
  return {
    version: PROJECT_VERSION,
    title: 'Untitled lyrics',
    aspect: '16:9',
    exportHeight: 1080,
    silentLength: 180,
    style: { ...DEFAULT_STYLE, defaultEffects: ['sweep'] },
    background: { ...DEFAULT_BACKGROUND, blobColors: [...DEFAULT_BLOB_COLORS] },
    customFonts: [],
    lines: [],
  };
}

export function createWord(text, joined, effects, repeat = 1) {
  const word = {
    text,
    joined: Boolean(joined),
    start: null,
    end: null,
    effects: [...effects],
    intensity: 1,
    attack: 0.28,
  };
  if (repeat > 1) word.repeat = clampRepeat(repeat);
  return word;
}

export function repeatCount(word) {
  return word.repeat > 1 ? clampRepeat(word.repeat) : 1;
}

export function clampRepeat(value) {
  return Math.min(MAX_REPEAT, Math.max(1, Math.round(Number(value) || 1)));
}

export function splitRepeatSuffix(piece) {
  const match = piece.match(/^(.+?)\*(\d{1,2})$/);
  if (!match) return { text: piece, repeat: 1 };
  return { text: match[1], repeat: clampRepeat(match[2]) };
}

export function isTimed(word) {
  return word.start != null && word.end != null;
}

export function cloneWord(word) {
  return structuredClone(word);
}

export function projectEndTime(project) {
  let end = 0;
  for (const line of project.lines) {
    for (const word of line.words) {
      if (isTimed(word) && word.end > end) end = word.end;
    }
  }
  return end;
}

export function parseLine(text, defaultEffects) {
  let content = String(text).trim();
  let background = false;
  const bracketed = content.match(/^\((.*)\)$/);
  if (bracketed) {
    background = true;
    content = bracketed[1].trim();
  }

  const words = [];
  for (const chunk of content.split(/\s+/).filter(Boolean).slice(0, 400)) {
    const pieces = chunk.split('|').filter((piece) => piece.length > 0);
    pieces.forEach((piece, i) => {
      const { text: pieceText, repeat } = splitRepeatSuffix(piece);
      words.push(createWord(pieceText.slice(0, 60), i > 0, defaultEffects, repeat));
    });
  }
  return { words, background, align: '' };
}

export function parseLines(text, defaultEffects) {
  return String(text)
    .split(/\r?\n/)
    .map((row) => row.trim())
    .filter(Boolean)
    .slice(0, 2000)
    .map((row) => parseLine(row, defaultEffects))
    .filter((line) => line.words.length > 0);
}

export function wordsToText(words) {
  return words.map((word, i) => (i === 0 || word.joined ? '' : ' ') + word.text).join('');
}

export function lineToEditableText(line) {
  const text = line.words
    .map((word, i) => (i === 0 ? '' : word.joined ? '|' : ' ') + word.text + (repeatCount(word) > 1 ? `*${repeatCount(word)}` : ''))
    .join('');
  return line.background ? `(${text})` : text;
}

export function normalizeProject(raw) {
  const project = createProject();
  if (!raw || typeof raw !== 'object') return project;

  project.title = cleanString(raw.title, project.title, 80);
  if (raw.demo === true) project.demo = true;
  project.aspect = ASPECT_RATIOS.includes(raw.aspect) ? raw.aspect : project.aspect;
  const height = Number(pick(raw, 'exportHeight', 'quality'));
  project.exportHeight = EXPORT_HEIGHTS.includes(height) ? height : 1080;
  project.silentLength = cleanNumber(pick(raw, 'silentLength', 'silentLen'), 180, 10, 3600);
  project.style = normalizeStyle(raw.style);
  project.background = normalizeBackground(pick(raw, 'background', 'bg'));

  const fonts = pick(raw, 'customFonts', 'fonts');
  if (Array.isArray(fonts)) {
    project.customFonts = fonts.filter(isFontName).slice(0, 30);
  }

  const lines = Array.isArray(raw.lines) ? raw.lines.slice(0, 2000) : [];
  for (const rawLine of lines) {
    const line = normalizeLine(rawLine);
    if (line) project.lines.push(line);
  }
  return project;
}

function normalizeStyle(raw = {}) {
  const style = { ...DEFAULT_STYLE, defaultEffects: ['sweep'] };
  const legacy = {
    unsungBrightness: 'dimAlpha',
    otherLinesOpacity: 'inactiveOpacity',
    activeLinePosition: 'anchor',
    uppercase: 'upper',
    blurInactive: 'blurOn',
    showInterludes: 'interludes',
    interludeMinGap: 'interludeMin',
    defaultEffects: 'defFx',
  };

  for (const [key, fallback] of Object.entries(DEFAULT_STYLE)) {
    const value = raw[key] ?? raw[legacy[key]];
    if (typeof fallback === 'number') {
      const [min, max] = LIMITS[key] ?? [-1e4, 1e4];
      style[key] = cleanNumber(value, fallback, min, max);
    } else if (typeof fallback === 'boolean') {
      style[key] = typeof value === 'boolean' ? value : fallback;
    }
  }
  style.font = isFontName(raw.font) ? raw.font : DEFAULT_STYLE.font;
  style.color = cleanColor(raw.color, DEFAULT_STYLE.color);
  style.align = ALIGNMENTS.includes(raw.align) ? raw.align : 'left';
  const effects = raw.defaultEffects ?? raw.defFx;
  style.defaultEffects = Array.isArray(effects) ? effects.filter(isEffectId) : ['sweep'];
  return style;
}

function normalizeBackground(raw = {}) {
  const background = { ...DEFAULT_BACKGROUND, blobColors: [...DEFAULT_BLOB_COLORS] };
  background.type = BACKGROUND_TYPES.includes(raw.type) ? raw.type : 'dynamic';
  background.color = cleanColor(raw.color, DEFAULT_BACKGROUND.color);
  background.color2 = cleanColor(raw.color2, DEFAULT_BACKGROUND.color2);
  for (const key of ['angle', 'speed', 'blur', 'dim']) {
    const [min, max] = LIMITS[key];
    background[key] = cleanNumber(raw[key], DEFAULT_BACKGROUND[key], min, max);
  }
  background.imageName = cleanString(raw.imageName, '', 120);
  const blobs = raw.blobColors ?? raw.colors;
  background.blobColors = DEFAULT_BLOB_COLORS.map((fallback, i) =>
    cleanColor(Array.isArray(blobs) ? blobs[i] : null, fallback),
  );
  return background;
}

function normalizeLine(raw) {
  const rawWords = raw && (raw.words ?? raw.units);
  if (!Array.isArray(rawWords)) return null;

  const words = [];
  for (const rawWord of rawWords.slice(0, 400)) {
    const word = normalizeWord(rawWord);
    if (word) words.push(word);
  }
  if (!words.length) return null;

  return {
    words,
    background: Boolean(raw.background ?? raw.bg),
    align: ALIGNMENTS.includes(raw.align) ? raw.align : '',
  };
}

function normalizeWord(raw) {
  if (!raw || typeof raw.text !== 'string' || !raw.text.trim()) return null;

  let start = raw.start == null ? null : Number(raw.start);
  let end = raw.end == null ? null : Number(raw.end);
  const hasTiming = Number.isFinite(start) && Number.isFinite(end) && start >= 0;
  if (!hasTiming) {
    start = null;
    end = null;
  } else if (end <= start) {
    end = start + 0.05;
  }

  const effects = raw.effects ?? raw.fx;
  const scale = raw.scale ?? raw.size;
  const word = {
    text: raw.text.slice(0, 60),
    joined: Boolean(raw.joined ?? raw.join),
    start,
    end,
    effects: Array.isArray(effects)
      ? effects.filter((id, i, all) => isEffectId(id) && all.indexOf(id) === i)
      : [],
    intensity: cleanNumber(raw.intensity ?? raw.amt, 1, 0.2, 2.5),
    attack: cleanNumber(raw.attack ?? raw.atk, 0.28, 0.05, 1.2),
  };
  if (scale != null) word.scale = cleanNumber(scale, 1, 0.4, 2.2);
  if (Number(raw.repeat) > 1) word.repeat = clampRepeat(raw.repeat);
  if (HEX_COLOR.test(raw.color)) word.color = raw.color;
  if (isFontName(raw.font)) word.font = raw.font;
  return word;
}

function pick(object, ...keys) {
  for (const key of keys) {
    if (object[key] !== undefined) return object[key];
  }
  return undefined;
}

function cleanString(value, fallback, maxLength) {
  return typeof value === 'string' ? value.slice(0, maxLength) : fallback;
}

function cleanNumber(value, fallback, min, max) {
  const number = Number(value);
  return Number.isFinite(number) ? clamp(number, min, max) : fallback;
}

function cleanColor(value, fallback) {
  return typeof value === 'string' && HEX_COLOR.test(value) ? value : fallback;
}

function isFontName(value) {
  return typeof value === 'string' && FONT_NAME_PATTERN.test(value);
}

function isEffectId(value) {
  return EFFECT_IDS.includes(value);
}
