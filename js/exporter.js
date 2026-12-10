import { editor } from './editor.js';
import { player } from './player.js';
import { LyricRenderer } from './renderer.js';
import { isTimed } from './model.js';
import { toast } from './dialogs.js';
import { $ } from './util.js';
import { t } from './text.js';

const MEDIABUNNY_URL = 'https://cdn.jsdelivr.net/npm/mediabunny@1.66.6/dist/bundles/mediabunny.min.mjs';
const FRAME_RATE = 30;
const TAIL_SECONDS = 2.5;
const SAMPLE_RATE = 48000;
const AUDIO_BITRATE = 192e3;
const WATERMARK_TEXT = 'Made with Lyricforge';
const WATERMARK_LOGO = 'assets/logo-192.png';

let exporting = false;

export function isExporting() {
  return exporting;
}

export async function runExport() {
  if (exporting) return;
  const project = editor.project;
  if (!window.VideoEncoder || (player.hasAudio && !window.AudioEncoder)) {
    toast(t('toasts.exportUnsupported'));
    return;
  }
  const lastWordEnd = lastTimedEnd(project);
  if (lastWordEnd === null) {
    toast(t('toasts.exportNeedsTiming'));
    return;
  }

  const { width, height } = exportSize(project);
  const dialog = $('#dlgExport');
  const bar = $('#expBar');
  bar.style.width = '0%';
  $('#expMsg').textContent = t('hints.exportRecording', { sound: t(player.hasAudio ? 'hints.exportWithSound' : 'hints.exportNoSound') });

  let cancelled = false;
  const cancel = (event) => {
    event.preventDefault();
    cancelled = true;
  };
  $('#expCancel').onclick = cancel;
  dialog.oncancel = cancel;

  player.pause();
  exporting = true;
  dialog.showModal();

  let output = null;
  try {
    const media = await import(MEDIABUNNY_URL);
    const sound = player.hasAudio ? await decodeSong(player.audio.src) : null;
    const logo = await loadLogo();
    await document.fonts.load('700 24px Figtree').catch(() => {});
    await document.fonts.ready;

    const bitrate = project.exportHeight >= 1440 ? 16e6 : project.exportHeight >= 1080 ? 10e6 : 6e6;
    const videoCodec = await media.getFirstEncodableVideoCodec(['avc', 'vp9', 'vp8'], { width, height, bitrate });
    if (!videoCodec) throw new Error('No usable video encoder');
    const extension = videoCodec === 'avc' ? 'mp4' : 'webm';

    output = new media.Output({
      format: extension === 'mp4' ? new media.Mp4OutputFormat({ fastStart: 'in-memory' }) : new media.WebMOutputFormat(),
      target: new media.BufferTarget(),
    });

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    const video = new media.CanvasSource(canvas, { codec: videoCodec, bitrate });
    output.addVideoTrack(video, { frameRate: FRAME_RATE });

    let audio = null;
    if (sound) {
      const codec = await media.getFirstEncodableAudioCodec(extension === 'mp4' ? ['aac', 'opus'] : ['opus'], {
        numberOfChannels: Math.min(2, sound.numberOfChannels),
        sampleRate: sound.sampleRate,
        bitrate: AUDIO_BITRATE,
      });
      if (!codec) throw new Error('No usable audio encoder');
      audio = new media.AudioBufferSource({ codec, bitrate: AUDIO_BITRATE });
      output.addAudioTrack(audio);
    }

    await output.start();

    const endTime = sound ? sound.duration : Math.min(player.duration, lastWordEnd + TAIL_SECONDS);
    const frames = Math.max(1, Math.ceil(endTime * FRAME_RATE));
    const renderer = new LyricRenderer();
    let samplesAdded = 0;

    for (let frame = 0; frame < frames && !cancelled; frame++) {
      const time = frame / FRAME_RATE;

      if (audio && samplesAdded < sound.length && samplesAdded / sound.sampleRate <= time) {
        const length = Math.min(sound.sampleRate, sound.length - samplesAdded);
        await audio.add(sliceSound(sound, samplesAdded, length));
        samplesAdded += length;
      }

      renderer.render(ctx, project, width, height, time, 1 / FRAME_RATE, frame === 0);
      drawWatermark(ctx, logo, width, height);
      await video.add(time, 1 / FRAME_RATE);

      if (frame % 5 === 0) {
        bar.style.width = `${((frame / frames) * 100).toFixed(1)}%`;
        await letPageBreathe();
      }
    }

    if (!cancelled) {
      bar.style.width = '100%';
      await output.finalize();
    }
    if (cancelled) {
      await output.cancel().catch(() => {});
      toast(t('toasts.exportCancelled'));
    } else {
      download(new Blob([output.target.buffer], { type: `video/${extension}` }), project.title, extension);
      toast(t('toasts.exportSaved', { width, height, format: extension.toUpperCase() }));
    }
  } catch (error) {
    console.error('Export failed', error);
    await output?.cancel().catch(() => {});
    toast(t('toasts.exportRecorderFailed'));
  } finally {
    exporting = false;
    if (dialog.open) dialog.close();
  }
}

async function decodeSong(url) {
  const data = await (await fetch(url)).arrayBuffer();
  const context = new OfflineAudioContext(2, 1, SAMPLE_RATE);
  return context.decodeAudioData(data);
}

function sliceSound(sound, from, length) {
  const channels = Math.min(2, sound.numberOfChannels);
  const slice = new AudioBuffer({ numberOfChannels: channels, length, sampleRate: sound.sampleRate });
  for (let c = 0; c < channels; c++) slice.copyToChannel(sound.getChannelData(c).subarray(from, from + length), c);
  return slice;
}

function letPageBreathe() {
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    channel.port1.onmessage = () => {
      channel.port1.close();
      resolve();
    };
    channel.port2.postMessage(null);
  });
}

async function loadLogo() {
  const image = new Image();
  image.src = WATERMARK_LOGO;
  try {
    await image.decode();
    return image;
  } catch {
    return null;
  }
}

function drawWatermark(ctx, logo, width, height) {
  const short = Math.min(width, height);
  const fontSize = Math.round(short * 0.022);
  const logoSize = logo ? Math.round(fontSize * 1.35) : 0;
  const gap = logo ? Math.round(fontSize * 0.4) : 0;

  ctx.save();
  ctx.font = `700 ${fontSize}px Figtree, system-ui, sans-serif`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  const left = Math.round((width - logoSize - gap - ctx.measureText(WATERMARK_TEXT).width) / 2);
  const centerY = Math.round(height - short * 0.022 - logoSize / 2);

  ctx.globalAlpha = 0.85;
  ctx.shadowColor = 'rgba(0,0,0,0.6)';
  ctx.shadowBlur = fontSize * 0.35;
  if (logo) ctx.drawImage(logo, left, centerY - logoSize / 2, logoSize, logoSize);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(WATERMARK_TEXT, left + logoSize + gap, centerY);
  ctx.restore();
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
  const name = (title || '').replace(/[^\w -]+/g, '').trim().slice(0, 60) || 'lyrics';
  link.download = `${name}.${extension}`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
}
