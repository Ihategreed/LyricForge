import { editor } from './editor.js';
import { player } from './player.js';
import { Timeline } from './timeline.js';
import { openMenu } from './menus.js';
import { openWordMenu } from './contextMenus.js';
import { $, fillRange } from './util.js';
import { settings } from './settings.js';

export let timeline = null;

const MIN_ZOOM = 8;
const MAX_ZOOM = 900;

export function initTimelinePanel() {
  timeline = new Timeline($('#tlCanvas'), {
    onContextMenu(line, index, x, y, time) {
      if (line === null) openTimelineMenu(x, y, time);
      else openWordMenu(x, y);
    },
    onZoom: syncZoomSlider,
    onPan() {
      $('#chkFollow').checked = timeline.follow;
    },
    onDragMove() {
      editor.emit('timing');
    },
  });

  new ResizeObserver(() => timeline.resize()).observe($('#tlHost'));
  editor.on('project', () => timeline.build());
  editor.on('edit', () => timeline.build());

  const applyTimelineSettings = () => {
    timeline.follow = settings.get('follow');
    timeline.snap = settings.get('snap');
    $('#chkFollow').checked = timeline.follow;
    $('#chkSnap').checked = timeline.snap;
  };
  applyTimelineSettings();
  settings.onChange(applyTimelineSettings);

  $('#chkFollow').addEventListener('change', (event) => {
    timeline.follow = event.target.checked;
    settings.set('follow', event.target.checked);
  });
  $('#chkSnap').addEventListener('change', (event) => {
    timeline.snap = event.target.checked;
    settings.set('snap', event.target.checked);
  });
  $('#zoom').addEventListener('input', (event) => {
    const fraction = Number(event.target.value) / 100;
    timeline.setZoom(MIN_ZOOM * Math.pow(MAX_ZOOM / MIN_ZOOM, fraction));
    fillRange(event.target);
  });
  $('#zoomIn').addEventListener('click', () => zoomBy(1.4));
  $('#zoomOut').addEventListener('click', () => zoomBy(1 / 1.4));
  syncZoomSlider();
}

function zoomBy(factor) {
  timeline.setZoom(timeline.pixelsPerSecond * factor);
  syncZoomSlider();
}

function syncZoomSlider() {
  const slider = $('#zoom');
  slider.value = (100 * Math.log(timeline.pixelsPerSecond / MIN_ZOOM)) / Math.log(MAX_ZOOM / MIN_ZOOM);
  fillRange(slider);
}

export function zoomToFit() {
  timeline.setZoom(Math.max(MIN_ZOOM, (timeline.width - 20) / player.duration), 0);
  timeline.scrollTime = -0.2;
  syncZoomSlider();
}

function openTimelineMenu(x, y, time) {
  openMenu(
    () => [
      {
        label: 'Play from here',
        run: () => {
          player.seek(time);
          player.play();
        },
      },
      { label: 'Move playhead here', run: () => player.seek(time) },
      { label: 'Zoom to fit the whole song', run: zoomToFit },
    ],
    { x, y, title: 'Timeline' },
  );
}
