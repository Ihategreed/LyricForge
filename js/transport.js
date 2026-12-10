import { editor } from './editor.js';
import { player } from './player.js';
import { toggleFullscreen } from './preview.js';
import { $, fillRange, formatTime } from './util.js';
import { isTimed } from './model.js';
import { undo, redo } from './commands.js';
import { showHelp, showSettings } from './dialogs.js';

const seekBar = $('#seek');
let scrubbing = false;
let wasPlaying = null;

export function initTransport() {
  $('#btnPlay').addEventListener('click', () => player.toggle());
  $('#btnPrev').addEventListener('click', () => {
    const earlier = lineStartTimes().filter((time) => time < player.time - 0.6);
    player.seek(earlier.length ? earlier.at(-1) - 0.05 : 0);
  });
  $('#btnNext').addEventListener('click', () => {
    const later = lineStartTimes().filter((time) => time > player.time + 0.05);
    if (later.length) player.seek(later[0] - 0.05);
  });

  seekBar.addEventListener('pointerdown', () => (scrubbing = true));
  seekBar.addEventListener('pointerup', () => (scrubbing = false));
  seekBar.addEventListener('pointercancel', () => (scrubbing = false));
  seekBar.addEventListener('input', () => {
    player.seek(Number(seekBar.value));
    fillRange(seekBar);
  });

  $('#rate').addEventListener('change', (event) => player.setRate(Number(event.target.value)));
  $('#vol').addEventListener('input', (event) => {
    player.setVolume(Number(event.target.value));
    fillRange(event.target);
  });
  $('#btnFull').addEventListener('click', () => toggleFullscreen(true));
  $('#pfsClose').addEventListener('click', () => toggleFullscreen(false));

  $('#btnUndo').addEventListener('click', undo);
  $('#btnRedo').addEventListener('click', redo);
  $('#btnHelp').addEventListener('click', showHelp);
  $('#btnSettings').addEventListener('click', showSettings);
  editor.on('history', updateHistoryButtons);
  updateHistoryButtons();
}

function updateHistoryButtons() {
  $('#btnUndo').disabled = !editor.canUndo;
  $('#btnRedo').disabled = !editor.canRedo;
}

function lineStartTimes() {
  const starts = [];
  for (const line of editor.project.lines) {
    const timed = line.words.filter(isTimed);
    if (timed.length) starts.push(Math.min(...timed.map((word) => word.start)));
  }
  return starts.sort((a, b) => a - b);
}

export function updateTransport(time) {
  if (!scrubbing) {
    if (Number(seekBar.max) !== player.duration) seekBar.max = player.duration;
    seekBar.value = time;
    fillRange(seekBar);
  }
  $('#tCur').textContent = formatTime(time);
  $('#tDur').textContent = formatTime(player.duration);

  if (wasPlaying !== player.playing) {
    wasPlaying = player.playing;
    const icon = player.playing ? 'pause' : 'play';
    $('#btnPlay img').src = `assets/icons/${icon}.png`;
    $('#btnPlay').setAttribute('aria-label', player.playing ? 'Pause' : 'Play');
  }
}
