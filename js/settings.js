import { clamp, make } from './util.js';
import { t } from './text.js';

const STORAGE_KEY = 'lyricforge.settings';

export const SCHEMA = [
  { group: 'sync', id: 'syncMode', type: 'choice', default: 'startStop', choices: ['startStop', 'hold', 'chain'], text: 'sync.modes' },
  { group: 'sync', id: 'syncUnit', type: 'choice', default: 'word', choices: ['word', 'line'], text: 'sync.units' },
  { group: 'sync', id: 'syncAutoPlay', type: 'toggle', default: true },
  { group: 'sync', id: 'syncLatency', type: 'range', default: 0, min: 0, max: 300, step: 5 },
  { group: 'sync', id: 'syncRewind', type: 'range', default: 1.5, min: 0, max: 5, step: 0.5 },
  { group: 'timeline', id: 'follow', type: 'toggle', default: true },
  { group: 'timeline', id: 'snap', type: 'toggle', default: true },
  { group: 'timeline', id: 'nudgeStep', type: 'range', default: 0.05, min: 0.01, max: 0.25, step: 0.01 },
  { group: 'timeline', id: 'previewLead', type: 'range', default: 0.7, min: 0, max: 3, step: 0.1 },
  { group: 'interface', id: 'showHints', type: 'toggle', default: true },
];

const byId = new Map(SCHEMA.map((entry) => [entry.id, entry]));

function cleanValue(entry, value) {
  if (entry.type === 'toggle') return typeof value === 'boolean' ? value : entry.default;
  if (entry.type === 'choice') return entry.choices.includes(value) ? value : entry.default;
  const number = Number(value);
  if (!Number.isFinite(number)) return entry.default;
  const stepped = Math.round(number / entry.step) * entry.step;
  return Number(clamp(stepped, entry.min, entry.max).toFixed(4));
}

class Settings {
  constructor() {
    this.values = {};
    this.listeners = [];
    for (const entry of SCHEMA) this.values[entry.id] = entry.default;
    this.load();
  }

  load() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}');
      for (const entry of SCHEMA) {
        if (saved && entry.id in saved) this.values[entry.id] = cleanValue(entry, saved[entry.id]);
      }
    } catch {
    }
  }

  save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.values));
    } catch {
    }
  }

  get(id) {
    return this.values[id];
  }

  set(id, value) {
    const entry = byId.get(id);
    if (!entry) return;
    const clean = cleanValue(entry, value);
    if (clean === this.values[id]) return;
    this.values[id] = clean;
    this.save();
    this.emit(id);
  }

  reset() {
    for (const entry of SCHEMA) this.values[entry.id] = entry.default;
    this.save();
    this.emit(null);
  }

  onChange(listener) {
    this.listeners.push(listener);
  }

  emit(id) {
    for (const listener of this.listeners) listener(id);
  }

  get nudge() {
    return this.values.nudgeStep;
  }

  get fineNudge() {
    return Math.max(0.005, Math.round((this.values.nudgeStep / 5) * 1000) / 1000);
  }
}

export const settings = new Settings();

const controls = new Map();

function formatValue(entry, value) {
  const unit = t(`settings.items.${entry.id}.unit`);
  if (entry.id === 'syncLatency') return `${Math.round(value)} ${unit}`;
  return `${Math.round(value * 100) / 100} ${unit}`.trim();
}

function buildControl(entry) {
  const wrap = make('div', 'setting-control');

  if (entry.type === 'toggle') {
    const input = make('input');
    input.type = 'checkbox';
    input.id = `set-${entry.id}`;
    input.addEventListener('change', () => settings.set(entry.id, input.checked));
    wrap.append(input);
    controls.set(entry.id, (value) => (input.checked = value));
  } else if (entry.type === 'choice') {
    const select = make('select');
    select.id = `set-${entry.id}`;
    for (const choice of entry.choices) {
      const option = make('option', '', t(`${entry.text}.${choice}`));
      option.value = choice;
      select.append(option);
    }
    select.addEventListener('change', () => settings.set(entry.id, select.value));
    wrap.append(select);
    controls.set(entry.id, (value) => (select.value = value));
  } else {
    const input = make('input');
    input.type = 'range';
    input.id = `set-${entry.id}`;
    input.min = entry.min;
    input.max = entry.max;
    input.step = entry.step;
    const output = make('output');
    input.addEventListener('input', () => {
      settings.set(entry.id, Number(input.value));
      output.textContent = formatValue(entry, settings.get(entry.id));
    });
    wrap.append(input, output);
    controls.set(entry.id, (value) => {
      input.value = value;
      output.textContent = formatValue(entry, value);
      input.style.setProperty('--fill', `${((value - entry.min) / (entry.max - entry.min)) * 100}%`);
    });
    input.addEventListener('input', () => {
      input.style.setProperty('--fill', `${((Number(input.value) - entry.min) / (entry.max - entry.min)) * 100}%`);
    });
  }
  return wrap;
}

export function buildSettingsDialog() {
  const body = document.querySelector('#settingsBody');
  body.textContent = '';
  controls.clear();

  const groups = [...new Set(SCHEMA.map((entry) => entry.group))];
  for (const group of groups) {
    const section = make('section', 'setting-group');
    section.append(make('h4', '', t(`settings.groups.${group}`)));
    for (const entry of SCHEMA.filter((item) => item.group === group)) {
      const row = make('div', 'setting');
      const text = make('label', 'setting-text');
      text.htmlFor = `set-${entry.id}`;
      text.append(make('b', '', t(`settings.items.${entry.id}.label`)), make('span', 'sub', t(`settings.items.${entry.id}.help`)));
      row.append(text, buildControl(entry));
      section.append(row);
    }
    body.append(section);
  }
  refreshSettingsDialog();

  settings.onChange(refreshSettingsDialog);
}

function refreshSettingsDialog() {
  for (const [id, write] of controls) write(settings.get(id));
}
