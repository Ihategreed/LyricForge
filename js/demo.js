import { createProject, normalizeProject } from './model.js';
import { roundMs } from './util.js';

export const DEMO_SONG_URL = 'assets/demo-song.mp3';
export const DEMO_SONG_NAME = 'Demo song.mp3';

const FIRST_BEAT = 1.1924;
const BEAT = 0.57081;
const WORD_GAP = 0.04;

const LINES = [
  [[['Make', 0, 1, 'sweep'], ['every', 1, 1, 'sweep'], ['word', 2, 1, 'zoom sweep'], ['move', 3, 1, 'smash shake']]],
  [[['SOME', 4, 2, 'zoom sweep'], ['THING', 6, 2, 'smash shake', true]]],
  [[['Smooth', 8, 2, 'rise sweep'], ['then', 10, 1, 'sweep'], ['rough', 11, 1, 'shake smash']]],
  [[['Mix', 16, 1, 'jelly'], ['effects', 17, 1, 'glow zoom'], ['on', 18, 0.5, 'sweep'], ['one', 18.5, 0.5, 'stretch sweep'], ['word', 19, 1, 'flip glow']]],
  [[['I', 20, 3, 'smash sweep', false, 6], ["can't", 23, 1, 'sweep'], ['stop', 24, 2, 'zoom sweep']]],
  [[['ooh', 28, 2, 'blur sweep'], ['yeah', 30, 2, 'glow sweep']], true],
  [[['Now', 32, 1, 'slide sweep'], ['make', 33, 1, 'drop sweep'], ['it', 34, 1, 'sweep'], ['yours', 35, 3, 'smash glow zoom']]],
  [[['Feel', 40, 1, 'rise sweep'], ['the', 41, 1, 'sweep'], ['beat', 42, 1, 'smash sweep'], ['hit', 43, 1, 'smash shake']]],
  [[['Every', 44, 1, 'slide sweep'], ['word', 45, 1, 'zoom sweep'], ['lands', 46, 2, 'smash glow']]],
  [[['Right', 48, 1, 'drop sweep'], ['on', 49, 1, 'sweep'], ['time', 50, 2.5, 'zoom glow sweep']]],
];

export function createDemoProject() {
  const project = createProject();
  project.silentLength = 34;
  project.demo = true;

  for (const [words, background] of LINES) {
    const line = { words: [], background: Boolean(background), align: '' };
    for (const [text, startBeat, beats, effects, joined, repeat] of words) {
      const start = FIRST_BEAT + startBeat * BEAT;
      const end = FIRST_BEAT + (startBeat + beats) * BEAT - WORD_GAP;
      line.words.push({
        text,
        joined: Boolean(joined),
        start: roundMs(start),
        end: roundMs(end),
        effects: effects.split(' '),
        intensity: 1,
        attack: 0.28,
        ...(repeat > 1 && { repeat }),
      });
    }
    project.lines.push(line);
  }
  return normalizeProject(project);
}
