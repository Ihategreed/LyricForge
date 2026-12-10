import { editor } from './editor.js';
import { EFFECTS } from './effects.js';
import { isTimed, repeatCount } from './model.js';
import { settings } from './settings.js';
import { richText, t } from './text.js';
import { ensureFont, fontChoices, PRESET_FONTS } from './fonts.js';
import { importFontFile } from './files.js';
import { toast } from './dialogs.js';
import * as commands from './commands.js';
import { $, $$, fillRange, formatTime, getByPath, make, setByPath } from './util.js';

const SWATCHES = [
  '#000000', '#121212', '#1ed760', '#00ff00', '#0000ff', '#ffffff', '#e91429',
  '#ff6437', '#ffd84a', '#7c3aed', '#2563eb', '#db2777', '#0d7377', '#8d6e63',
];

let fontListKey = '';

export function initInspector() {
  buildEffectGrid($('#fxGrid'), (id) => commands.toggleEffect(id));
  buildEffectGrid($('#defaultFx'), toggleDefaultEffect);
  buildSwatches();

  bindProjectControls();
  bindWordControls();
  bindWordButtons();
  bindTextControls();

  editor.on('selection', refreshWordPane);
  editor.on('timing', refreshTimingFields);
  editor.on('edit', () => {
    refreshWordPane();
    refreshFontLists();
    refreshDefaultEffects();
  });
  editor.on('project', () => {
    syncProjectControls();
    refreshWordPane();
    refreshDefaultEffects();
  });
}

function buildEffectGrid(container, onToggle) {
  for (const effect of EFFECTS) {
    const button = make('button', 'fx');
    button.type = 'button';
    button.dataset.id = effect.id;
    button.title = t(`effects.${effect.id}`);

    const name = make('b', '', effect.name);
    name.append(make('i', '', effect.key));
    button.append(name, make('span', '', t(`effects.${effect.id}`)));
    button.addEventListener('click', () => onToggle(effect.id));
    container.append(button);
  }
}

function toggleDefaultEffect(id) {
  const list = editor.project.style.defaultEffects;
  const at = list.indexOf(id);
  if (at >= 0) list.splice(at, 1);
  else list.push(id);
  editor.commit({ label: 'default-effects', structure: false });
}

function refreshDefaultEffects() {
  const defaults = editor.project.style.defaultEffects;
  for (const button of $$('#defaultFx .fx')) button.classList.toggle('on', defaults.includes(button.dataset.id));
}

function refreshWordPane() {
  const selected = editor.selectedWords();
  const word = editor.cursorWord;
  describeSelection(selected, word);

  for (const button of $$('#fxGrid .fx')) {
    const count = selected.filter((entry) => entry.word.effects.includes(button.dataset.id)).length;
    button.classList.toggle('on', selected.length > 0 && count === selected.length);
    button.classList.toggle('mixed', count > 0 && count < selected.length);
  }

  setSlider('#fIntensity', '#oIntensity', word?.intensity ?? 1);
  setSlider('#fAttack', '#oAttack', word?.attack ?? 0.28);
  setSlider('#fScale', '#oScale', word?.scale ?? 1);
  setRepeatSlider(word ? repeatCount(word) : 1);
  $('#fColor').value = word?.color ?? editor.project.style.color;
  $('#fFont').value = word?.font ?? '';
  refreshTimingFields();

  const line = editor.cursor ? editor.project.lines[editor.cursor.line] : null;
  $('#chkBackgroundVocal').checked = Boolean(line?.background);
  for (const button of $$('#segLineAlign button')) button.classList.toggle('on', button.dataset.value === (line?.align ?? ''));
}

function describeSelection(selected, word) {
  const info = $('#selInfo');
  info.textContent = '';
  if (!selected.length || !word) {
    info.textContent = t('hints.selectNone');
  } else if (selected.length > 1) {
    richText(info, t('hints.selectMany', { count: selected.length }));
  } else {
    const timing = isTimed(word)
      ? t('hints.timingRange', { start: formatTime(word.start), end: formatTime(word.end) })
      : t('hints.timingNone');
    info.append(make('b', '', word.text), ` · ${t('hints.selectOne', { line: editor.cursor.line + 1, timing })}`);
  }
}

function setSlider(selector, outputSelector, value) {
  const slider = $(selector);
  slider.value = value;
  $(outputSelector).textContent = String(Math.round(value * 100) / 100);
  fillRange(slider);
}

function refreshTimingFields() {
  const word = editor.cursorWord;
  const timed = word && isTimed(word);
  if (document.activeElement !== $('#tStart')) $('#tStart').value = timed ? word.start.toFixed(2) : '';
  if (document.activeElement !== $('#tEnd')) $('#tEnd').value = timed ? word.end.toFixed(2) : '';
}

function bindWordControls() {
  const slider = (selector, outputSelector, apply, label) => {
    $(selector).addEventListener('input', (event) => {
      const value = Number(event.target.value);
      $(outputSelector).textContent = String(Math.round(value * 100) / 100);
      fillRange(event.target);
      editor.updateSelected((word) => apply(word, value), label);
    });
  };
  slider('#fIntensity', '#oIntensity', (word, value) => (word.intensity = value), 'intensity');
  slider('#fAttack', '#oAttack', (word, value) => (word.attack = value), 'attack');

  $('#fRepeat').addEventListener('input', (event) => {
    const value = Number(event.target.value);
    setRepeatSlider(value);
    editor.setRepeat(value);
  });
  slider('#fScale', '#oScale', (word, value) => {
    if (value === 1) delete word.scale;
    else word.scale = value;
  }, 'scale');

  $('#fColor').addEventListener('input', (event) => {
    editor.updateSelected((word) => (word.color = event.target.value), 'color');
  });
  $('#fColorReset').addEventListener('click', () => {
    editor.updateSelected((word) => delete word.color, 'color');
    refreshWordPane();
  });
  $('#fFont').addEventListener('change', (event) => {
    const font = event.target.value;
    if (font) ensureFont(font);
    editor.updateSelected((word) => {
      if (font) word.font = font;
      else delete word.font;
    }, 'font');
  });

  $('#tStart').addEventListener('change', (event) => editor.setTimeField('start', parseFloat(event.target.value)));
  $('#tEnd').addEventListener('change', (event) => editor.setTimeField('end', parseFloat(event.target.value)));

  $('#chkBackgroundVocal').addEventListener('change', (event) => {
    if (editor.cursor) editor.setLineOption(editor.cursor.line, 'background', event.target.checked);
  });
  for (const button of $$('#segLineAlign button')) {
    button.addEventListener('click', () => {
      if (editor.cursor) editor.setLineOption(editor.cursor.line, 'align', button.dataset.value);
    });
  }
}

function bindWordButtons() {
  const click = (selector, handler) => $(selector).addEventListener('click', handler);
  click('#btnStartHere', commands.setStartHere);
  click('#btnEndHere', commands.setEndHere);
  click('#btnClearTime', commands.clearTiming);
  click('#nudgeEarlier', () => commands.nudge('both', -settings.nudge));
  click('#nudgeLater', () => commands.nudge('both', settings.nudge));
  settings.onChange(refreshNudgeLabels);
  refreshNudgeLabels();
  click('#btnPreviewWord', () => commands.previewWord());

  click('#btnCopy', commands.copySelection);
  click('#btnCut', commands.cutSelection);
  click('#btnPaste', commands.pasteFromClipboard);
  click('#btnDuplicate', commands.duplicateSelection);
  click('#btnEditLine', () => commands.editLine());
  click('#btnAddWord', () => commands.addWord());
  click('#btnSplit', commands.splitWord);
  click('#btnMerge', commands.mergeWithNext);
  click('#btnDelWord', commands.removeSelection);

  click('#btnCopyLook', commands.copyLook);
  click('#btnPasteLook', commands.pasteLook);
  click('#btnLookLine', () => commands.applyLookTo('line'));
  click('#btnLookAll', () => commands.applyLookTo('all'));
}

function bindProjectControls() {
  for (const control of $$('[data-bind]')) {
    const path = control.dataset.bind;
    const isLive = control.type === 'range' || control.type === 'color';
    control.addEventListener(isLive ? 'input' : 'change', () => {
      const value = readControl(control);
      setByPath(editor.project, path, value);
      const output = $(`[data-out="${path}"]`);
      if (output) output.textContent = String(Math.round(value * 100) / 100);
      if (control.type === 'range') fillRange(control);
      editor.commit({ label: path, structure: false });
    });
  }

  for (const group of $$('[data-seg]')) {
    for (const button of $$('button', group)) {
      button.addEventListener('click', () => {
        const path = group.dataset.seg;
        setByPath(editor.project, path, button.dataset.value);
        editor.commit({ label: path, structure: false });
        syncProjectControls();
      });
    }
  }

  $('#title').addEventListener('input', (event) => {
    editor.project.title = event.target.value.slice(0, 80);
    editor.commit({ label: 'title', structure: false });
  });
  $('#selAspect').addEventListener('change', (event) => {
    editor.project.aspect = event.target.value;
    editor.commit({ structure: false });
    editor.emit('project', { fresh: false });
  });
  $('#selQuality').addEventListener('change', (event) => {
    editor.project.exportHeight = Number(event.target.value);
    editor.commit({ structure: false });
  });
  $('#silentLength').addEventListener('change', (event) => {
    editor.project.silentLength = Math.min(3600, Math.max(10, Number(event.target.value) || 180));
    event.target.value = editor.project.silentLength;
    editor.commit({ structure: false });
  });
}

function readControl(control) {
  if (control.type === 'checkbox') return control.checked;
  if (control.type === 'range' || control.hasAttribute('data-number')) return Number(control.value);
  return control.value;
}

function syncProjectControls() {
  const project = editor.project;
  for (const control of $$('[data-bind]')) {
    const value = getByPath(project, control.dataset.bind);
    if (control.type === 'checkbox') control.checked = Boolean(value);
    else control.value = value;
    if (control.type === 'range') fillRange(control);
  }
  for (const output of $$('[data-out]')) {
    output.textContent = String(Math.round(getByPath(project, output.dataset.out) * 100) / 100);
  }
  for (const group of $$('[data-seg]')) {
    const current = String(getByPath(project, group.dataset.seg));
    for (const button of $$('button', group)) button.classList.toggle('on', button.dataset.value === current);
  }
  for (const element of $$('[data-show]')) element.classList.toggle('off', project.background.type !== element.dataset.show);
  for (const element of $$('[data-hide]')) element.classList.toggle('off', project.background.type === element.dataset.hide);

  $('#selAspect').value = project.aspect;
  $('#selQuality').value = String(project.exportHeight);
  $('#silentLength').value = project.silentLength;
  $('#title').value = project.title;
  $('#bgImgName').textContent = project.background.imageName;
  fontListKey = '';
  refreshFontLists();
}

function bindTextControls() {
  $('#sFont').addEventListener('change', (event) => {
    editor.project.style.font = event.target.value;
    ensureFont(event.target.value);
    editor.commit({ label: 'font', structure: false });
  });
  $('#gfAdd').addEventListener('click', addGoogleFont);
  $('#gfName').addEventListener('keydown', (event) => {
    if (event.key === 'Enter') addGoogleFont();
  });
  $('#btnFontFile').addEventListener('click', () => $('#fileFont').click());
  $('#fileFont').addEventListener('change', (event) => {
    const file = event.target.files[0];
    event.target.value = '';
    if (file) importFontFile(file);
  });
}

function addGoogleFont() {
  const name = $('#gfName').value.trim().replace(/\s+/g, ' ');
  if (!/^[A-Za-z0-9 _-]{1,40}$/.test(name)) return toast(t('toasts.fontNameNeeded'));

  ensureFont(name);
  const project = editor.project;
  if (!PRESET_FONTS.includes(name) && !project.customFonts.includes(name)) project.customFonts.push(name);
  project.style.font = name;
  editor.commit();
  $('#gfName').value = '';
  toast(t('toasts.fontLoading', { name }));
}

function refreshFontLists() {
  const fonts = fontChoices(editor.project);
  const key = fonts.join('|') + editor.project.style.font;
  if (key === fontListKey) return;
  fontListKey = key;

  const fill = (select, withDefault) => {
    select.textContent = '';
    if (withDefault) {
      const option = make('option', '', 'Default (project font)');
      option.value = '';
      select.append(option);
    }
    for (const font of fonts) {
      const option = make('option', '', font);
      option.value = font;
      select.append(option);
    }
  };
  fill($('#sFont'), false);
  fill($('#fFont'), true);
  $('#sFont').value = editor.project.style.font;
  $('#fFont').value = editor.cursorWord?.font ?? '';
}

function buildSwatches() {
  for (const color of SWATCHES) {
    const swatch = make('button', 'swatch');
    swatch.type = 'button';
    swatch.style.background = color;
    swatch.title = color;
    swatch.setAttribute('aria-label', `Solid ${color}`);
    swatch.addEventListener('click', () => {
      editor.project.background.type = 'solid';
      editor.project.background.color = color;
      editor.commit({ structure: false });
      syncProjectControls();
    });
    $('#swatches').append(swatch);
  }
}

function setRepeatSlider(count) {
  const slider = $('#fRepeat');
  slider.value = count;
  $('#oRepeat').textContent = count > 1 ? t('labels.repeatValue', { count }) : t('labels.repeatOff');
  fillRange(slider);
}

function refreshNudgeLabels() {
  const step = String(settings.nudge);
  $('#nudgeEarlier').textContent = t('labels.nudgeEarlier', { step });
  $('#nudgeLater').textContent = t('labels.nudgeLater', { step });
}
