import { editor } from './editor.js';
import { player } from './player.js';
import { normalizeProject } from './model.js';
import { createDemoProject } from './demo.js';
import { ensureFont } from './fonts.js';
import { loadSavedProject, saveProject } from './storage.js';
import { debounce, $ } from './util.js';
import { applyText, t } from './text.js';
import { settings } from './settings.js';
import { initDialogs } from './dialogs.js';

import { initInspector } from './inspector.js';
import { highlightPlaying, initLyricsList } from './lyricsList.js';
import { initPreview, renderPreview, renderer } from './preview.js';
import { initTransport, updateTransport } from './transport.js';
import { initTimelinePanel, timeline } from './timelinePanel.js';
import { initSync, updateSync } from './sync.js';
import { initShortcuts } from './shortcuts.js';
import { initClipboardEvents } from './clipboard.js';
import { initFileHandlers, restoreStoredMedia, updateAudioInfo } from './files.js';
import { initLayout } from './layout.js';
import { isExporting, runExport } from './exporter.js';

const saveStatus = $('#saveStatus');

const autosave = debounce(() => {
  const saved = saveProject(editor.project);
  saveStatus.textContent = t(saved ? 'toasts.savedProject' : 'toasts.notSaved');
}, 500);

function onProjectChanged() {
  player.silentDuration = editor.project.silentLength;
  saveStatus.textContent = t('toasts.saving');
  autosave();
}

function loadStartingProject() {
  const saved = loadSavedProject();
  editor.loadProject(saved ? normalizeProject(saved) : createDemoProject());
}

function preloadFonts() {
  const { style, customFonts, lines } = editor.project;
  ensureFont(style.font);
  customFonts.forEach(ensureFont);
  for (const line of lines) for (const word of line.words) if (word.font) ensureFont(word.font);
}

let lastFrame = performance.now();

function frame(now) {
  requestAnimationFrame(frame);
  const delta = Math.min(0.1, (now - lastFrame) / 1000);
  lastFrame = now;
  if (isExporting()) return;

  player.tick();
  const time = player.time;
  updateSync(time);
  renderPreview(time, delta);
  timeline.draw(time, player.playing);
  updateTransport(time);
  highlightPlaying(time);
}

function applyHintSetting() {
  document.body.classList.toggle('no-hints', !settings.get('showHints'));
}

function start() {
  applyText();
  initDialogs();
  applyHintSetting();
  settings.onChange(applyHintSetting);
  initInspector();
  initLyricsList();
  initPreview();
  initTransport();
  initTimelinePanel();
  initSync();
  initShortcuts();
  initClipboardEvents();
  initFileHandlers();
  initLayout();
  $('#btnExport').addEventListener('click', runExport);
  $('#btnExport2').addEventListener('click', runExport);

  editor.on('edit', onProjectChanged);
  editor.on('project', ({ fresh }) => {
    if (fresh) renderer.reset();
    preloadFonts();
    updateAudioInfo();
    onProjectChanged();
  });

  loadStartingProject();
  requestAnimationFrame(frame);
  restoreStoredMedia();
}

start();
