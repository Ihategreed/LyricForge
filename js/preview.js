import { editor, keyOf } from './editor.js';
import { player } from './player.js';
import { LyricRenderer } from './renderer.js';
import { selectWord } from './commands.js';
import { openMenu } from './menus.js';
import { openWordMenu } from './contextMenus.js';
import { isSyncOn } from './sync.js';
import { $ } from './util.js';

const canvas = $('#preview');
const ctx = canvas.getContext('2d');
export const renderer = new LyricRenderer();

let lastTime = 0;
let controlsTimer = 0;

export function isFullscreen() {
  return document.body.classList.contains('pfs');
}

export function fitCanvas() {
  const wrap = $('#canvasWrap');
  if (!wrap.clientWidth) return;
  const padding = isFullscreen() ? 0 : 20;
  const availableWidth = Math.max(40, wrap.clientWidth - padding);
  const availableHeight = Math.max(40, wrap.clientHeight - padding);

  const [w, h] = editor.project.aspect.split(':').map(Number);
  const ratio = w / h;
  let width = availableWidth;
  let height = availableWidth / ratio;
  if (height > availableHeight) {
    height = availableHeight;
    width = availableHeight * ratio;
  }

  canvas.style.width = `${Math.floor(width)}px`;
  canvas.style.height = `${Math.floor(height)}px`;
  const density = Math.min(window.devicePixelRatio || 1, 2);
  const pixelWidth = Math.round(width * density);
  const pixelHeight = Math.round(height * density);
  if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
    canvas.width = pixelWidth;
    canvas.height = pixelHeight;
  }
}

export function renderPreview(time, deltaSeconds) {
  const jumped = time < lastTime - 0.05 || time - lastTime > 1.2;
  lastTime = time;

  const fullscreen = isFullscreen();
  const cursor = editor.cursor && !fullscreen ? keyOf(editor.cursor.line, editor.cursor.index) : null;
  renderer.render(ctx, editor.project, canvas.width, canvas.height, time, deltaSeconds, jumped, {
    hits: !fullscreen,
    selected: fullscreen ? null : editor.selected,
    cursor,
  });
}

export function toggleFullscreen(on = !isFullscreen()) {
  document.body.classList.toggle('pfs', on);
  if (on) {
    showControlsBriefly();
    $('#stage').requestFullscreen?.().catch(() => {});
  } else if (document.fullscreenElement) {
    document.exitFullscreen().catch(() => {});
  }
  setTimeout(fitCanvas, 60);
}

function showControlsBriefly() {
  document.body.classList.add('show-controls');
  clearTimeout(controlsTimer);
  controlsTimer = setTimeout(() => document.body.classList.remove('show-controls'), 2600);
}

function canvasPoint(event) {
  const box = canvas.getBoundingClientRect();
  return {
    x: ((event.clientX - box.left) * canvas.width) / box.width,
    y: ((event.clientY - box.top) * canvas.height) / box.height,
  };
}

export function initPreview() {
  new ResizeObserver(fitCanvas).observe($('#canvasWrap'));
  window.addEventListener('resize', fitCanvas);
  editor.on('project', fitCanvas);

  canvas.addEventListener('pointerdown', (event) => {
    if (event.button === 2) return;
    if (isFullscreen()) {
      player.toggle();
      showControlsBriefly();
      return;
    }
    const { x, y } = canvasPoint(event);
    const hit = renderer.hitTest(x, y);
    if (!hit) return;
    const options = { extend: event.shiftKey, toggle: event.ctrlKey || event.metaKey };
    if (isSyncOn()) editor.select(hit.line, hit.index, options);
    else selectWord(hit.line, hit.index, options);
  });

  canvas.addEventListener('contextmenu', (event) => {
    event.preventDefault();
    const { x, y } = canvasPoint(event);
    const hit = renderer.hitTest(x, y);
    if (hit) {
      if (!editor.isSelected(hit.line, hit.index)) editor.select(hit.line, hit.index);
      openWordMenu(event.clientX, event.clientY);
    } else {
      openPreviewMenu(event.clientX, event.clientY);
    }
  });

  $('#stage').addEventListener('pointermove', () => {
    if (isFullscreen()) showControlsBriefly();
  });
  document.addEventListener('fullscreenchange', () => {
    if (!document.fullscreenElement && isFullscreen()) toggleFullscreen(false);
  });
}

function openPreviewMenu(x, y) {
  const types = ['solid', 'gradient', 'dynamic', 'image'];
  openMenu(
    () => [
      { heading: 'Background' },
      ...types.map((type) => ({
        label: type[0].toUpperCase() + type.slice(1),
        checked: editor.project.background.type === type,
        run: () => {
          editor.project.background.type = type;
          editor.commit({ structure: false });
          if (type === 'image') $('#fileImage').click();
        },
      })),
      'separator',
      { label: 'Full-screen preview', hint: 'F', run: () => toggleFullscreen(true) },
    ],
    { x, y, title: 'Preview' },
  );
}
