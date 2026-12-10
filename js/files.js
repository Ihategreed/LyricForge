import { editor } from './editor.js';
import { player } from './player.js';
import { assets } from './background.js';
import { createProject, normalizeProject } from './model.js';
import { createDemoProject, DEMO_SONG_NAME, DEMO_SONG_URL } from './demo.js';
import { registerFontFile } from './fonts.js';
import { loadFile, removeFile, saveFile } from './storage.js';
import { toast } from './dialogs.js';
import { $, formatTime } from './util.js';
import { t } from './text.js';

const AUDIO_KEY = 'audio';
const IMAGE_KEY = 'bgimage';

function blankProjectKeepingLook(project) {
  const blank = createProject();
  for (const key of ['aspect', 'exportHeight', 'style', 'background', 'customFonts']) blank[key] = structuredClone(project[key]);
  return blank;
}

export async function importAudioFile(file) {
  try {
    toast(t('toasts.songLoading'));
    await player.loadFile(file);
    saveFile(AUDIO_KEY, { blob: file, name: file.name });

    const wasExample = Boolean(editor.project.demo);
    if (wasExample) editor.loadProject(blankProjectKeepingLook(editor.project));
    updateAudioInfo();

    if (editor.project.title === 'Untitled lyrics') {
      editor.project.title = file.name.replace(/\.[^.]+$/, '').slice(0, 80);
      $('#title').value = editor.project.title;
      editor.commit({ structure: false });
    }
    toast(t(wasExample ? 'toasts.songLoadedFresh' : 'toasts.songLoaded'));
  } catch {
    toast(t('toasts.songFailed'));
  }
}

export async function loadDemoSong() {
  try {
    const response = await fetch(DEMO_SONG_URL);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const blob = await response.blob();
    if (!editor.project.demo) return;
    await player.loadFile(new File([blob], DEMO_SONG_NAME, { type: 'audio/mpeg' }));
    updateAudioInfo();
  } catch {
  }
}

export function removeAudio() {
  player.clearAudio();
  removeFile(AUDIO_KEY);
  updateAudioInfo();
}

export function updateAudioInfo() {
  $('#audioInfo').textContent = player.hasAudio
    ? t('hints.song', { name: player.audioName, length: formatTime(player.duration) })
    : t('hints.noSong');
  $('#seek').max = player.duration;
}

export function importBackgroundImage(file) {
  const image = new Image();
  image.onload = () => {
    assets.backgroundImage = image;
    editor.project.background.type = 'image';
    editor.project.background.imageName = file.name.slice(0, 120);
    saveFile(IMAGE_KEY, file);
    editor.commit({ structure: false });
    editor.emit('project', { fresh: false });
  };
  image.onerror = () => toast(t('toasts.imageFailed'));
  image.src = URL.createObjectURL(file);
}

export async function importFontFile(file) {
  try {
    const name = await registerFontFile(file);
    const project = editor.project;
    if (!project.customFonts.includes(name)) project.customFonts.push(name);
    project.style.font = name;
    editor.commit();
    toast(t('toasts.fontAdded', { name }));
  } catch {
    toast(t('toasts.fontFailed'));
  }
}

export function saveProjectFile() {
  const contents = JSON.stringify({ app: 'lyricforge', project: editor.project }, null, 1);
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([contents], { type: 'application/json' }));
  const name = (editor.project.title || 'lyrics').replace(/[^\w -]+/g, '').trim().slice(0, 60);
  link.download = `${name}.lyricforge.json`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 2000);
  toast(t('toasts.projectSaved'));
}

export async function openProjectFile(file) {
  try {
    const data = JSON.parse(await file.text());
    editor.loadProject(normalizeProject(data.project ?? data));
    toast(t('toasts.projectOpened'));
  } catch {
    toast(t('toasts.projectInvalid'));
  }
}

export function startNewProject() {
  if (!window.confirm(t('toasts.confirmNew'))) return;
  removeAudio();
  assets.backgroundImage = null;
  removeFile(IMAGE_KEY);
  editor.loadProject(createProject());
}

export function loadDemoProject() {
  removeAudio();
  editor.loadProject(createDemoProject());
  loadDemoSong();
  toast(t('toasts.demoLoaded'));
}

export function initFileHandlers() {
  const pick = (selector, handler) => {
    $(selector).addEventListener('change', (event) => {
      const file = event.target.files[0];
      event.target.value = '';
      if (file) handler(file);
    });
  };
  pick('#fileAudio', importAudioFile);
  pick('#fileProject', openProjectFile);
  pick('#fileImage', importBackgroundImage);

  const chooseSong = () => $('#fileAudio').click();
  $('#btnAudio').addEventListener('click', chooseSong);
  $('#btnAudio2').addEventListener('click', chooseSong);
  $('#btnRemoveAudio').addEventListener('click', removeAudio);
  $('#btnBgImage').addEventListener('click', () => $('#fileImage').click());
  $('#btnSave').addEventListener('click', saveProjectFile);
  $('#btnOpen').addEventListener('click', () => $('#fileProject').click());
  $('#btnDemo').addEventListener('click', loadDemoProject);
  $('#btnNew').addEventListener('click', startNewProject);

  window.addEventListener('dragover', (event) => {
    if ([...(event.dataTransfer?.types ?? [])].includes('Files')) event.preventDefault();
  });
  window.addEventListener('drop', (event) => {
    const file = event.dataTransfer?.files[0];
    if (!file) return;
    event.preventDefault();
    if (/^(audio|video)\//.test(file.type) || /\.(mp3|wav|m4a|ogg|flac|aac)$/i.test(file.name)) importAudioFile(file);
    else if (/\.json$/i.test(file.name)) openProjectFile(file);
    else if (file.type.startsWith('image/')) importBackgroundImage(file);
    else if (/\.(ttf|otf|woff2?)$/i.test(file.name)) importFontFile(file);
  });
}

export async function restoreStoredMedia() {
  const song = editor.project.demo ? null : await loadFile(AUDIO_KEY);
  if (editor.project.demo) await loadDemoSong();
  if (song?.blob) {
    try {
      await player.loadFile(new File([song.blob], song.name || 'song', { type: song.blob.type }));
      updateAudioInfo();
    } catch {
    }
  }
  const image = await loadFile(IMAGE_KEY);
  if (image) {
    const element = new Image();
    element.onload = () => (assets.backgroundImage = element);
    element.src = URL.createObjectURL(image);
  }
}
