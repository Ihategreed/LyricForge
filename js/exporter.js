import { editor } from './editor.js';
import { player } from './player.js';
import { LyricRenderer } from './renderer.js';
import { isTimed } from './model.js';
import { toast } from './dialogs.js';
import { $ } from './util.js';
import { t } from './text.js';

const FRAME_RATE = 30;
const TAIL_SECONDS = 2.5;
const MIME_TYPES = [
  'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
  'video/mp4;codecs=avc1,mp4a.40.2',
  'video/mp4',
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm',
];

let exporting = false;

export function isExporting() {
  return exporting;
}

export function runExport() {
  const project = editor.project;
  if (!window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) {
    toast(t('toasts.exportUnsupported'));
    return;
  }
  const lastWordEnd = lastTimedEnd(project);
  if (lastWordEnd === null) {
    toast(t('toasts.exportNeedsTiming'));
    return;
  }

  const { width, height } = exportSize(project);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  const renderer = new LyricRenderer();

  const stream = new MediaStream(canvas.captureStream(FRAME_RATE).getVideoTracks());
  if (player.hasAudio) player.getAudioStream()?.getAudioTracks().forEach((track) => stream.addTrack(track));

  const mimeType = MIME_TYPES.find((type) => MediaRecorder.isTypeSupported(type)) ?? '';
  const bitrate = project.exportHeight >= 1440 ? 16e6 : project.exportHeight >= 1080 ? 10e6 : 6e6;
  let recorder;
  try {
    recorder = new MediaRecorder(stream, { ...(mimeType && { mimeType }), videoBitsPerSecond: bitrate });
  } catch {
    toast(t('toasts.exportRecorderFailed'));
    return;
  }

  const extension = (recorder.mimeType || mimeType).includes('mp4') ? 'mp4' : 'webm';
  const chunks = [];
  recorder.ondataavailable = (event) => event.data?.size && chunks.push(event.data);

  const endTime = player.hasAudio ? player.duration : Math.min(player.duration, lastWordEnd + TAIL_SECONDS);
  const dialog = $('#dlgExport');
  const bar = $('#expBar');
  bar.style.width = '0%';
  $('#expMsg').textContent = t('hints.exportRecording', { sound: t(player.hasAudio ? 'hints.exportWithSound' : 'hints.exportNoSound') });

  player.pause();
  player.setRate(1);
  $('#rate').value = '1';
  player.seek(0);
  exporting = true;
  dialog.showModal();

  let cancelled = false;
  const finish = () => {
    exporting = false;
    player.pause();
    player.seek(0);
    recorder.onstop = () => {
      if (dialog.open) dialog.close();
      if (cancelled) {
        toast(t('toasts.exportCancelled'));
        return;
      }
      download(new Blob(chunks, { type: recorder.mimeType || `video/${extension}` }), project.title, extension);
      toast(t('toasts.exportSaved', { width, height, format: extension.toUpperCase() }));
    };
    try {
      recorder.stop();
    } catch {
      if (dialog.open) dialog.close();
    }
  };
  $('#expCancel').onclick = () => {
    cancelled = true;
    finish();
  };

  let lastFrame = performance.now();
  let firstFrame = true;
  const drawFrame = (now) => {
    if (!exporting) return;
    const delta = Math.min(0.1, (now - lastFrame) / 1000);
    lastFrame = now;

    player.tick();
    const time = player.time;
    renderer.render(ctx, project, width, height, time, delta, firstFrame);
    firstFrame = false;
    bar.style.width = `${Math.min(100, (time / endTime) * 100).toFixed(1)}%`;

    const done = time >= endTime - 0.03 || (!player.playing && time > 0.2);
    if (done) finish();
    else requestAnimationFrame(drawFrame);
  };

  recorder.start(250);
  player.play();
  requestAnimationFrame(drawFrame);
}

function lastTimedEnd(project) {
  let end = null;
  for (const line of project.lines) {
    for (const word of line.words) {
      if (isTimed(word) && (end === null || word.end > end)) end = word.end;
    }
  }
  return end;
}

function exportSize(project) {
  const [w, h] = project.aspect.split(':').map(Number);
  const short = project.exportHeight;
  const width = w >= h ? Math.round((short * w) / h) : short;
  const height = w >= h ? short : Math.round((short * h) / w);
  return { width: width - (width % 2), height: height - (height % 2) };
}

function download(blob, title, extension) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = `${(title || 'lyrics').replace(/[^\w -]+/g, '').trim().slice(0, 60)}.${extension}`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
}
