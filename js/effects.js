import { clamp, lerp } from './util.js';
import {
  easeOutBack,
  easeOutBounce,
  easeOutCubic,
  easeOutExpo,
  noise,
  spring,
} from './easing.js';

export const EFFECTS = [
  { id: 'sweep', name: 'Sweep fill', key: '1', tag: 'sw' },
  { id: 'zoom', name: 'Smooth zoom', key: '2', tag: 'zm' },
  { id: 'smash', name: 'Smash', key: '3', tag: 'sm' },
  { id: 'rise', name: 'Rise', key: '4', tag: 'ri' },
  { id: 'drop', name: 'Drop', key: '5', tag: 'dr' },
  { id: 'slide', name: 'Slide in', key: '6', tag: 'sl' },
  { id: 'blur', name: 'Blur in', key: '7', tag: 'bl' },
  { id: 'flip', name: 'Flip', key: '8', tag: 'fl' },
  { id: 'stretch', name: 'Stretch', key: '9', tag: 'st' },
  { id: 'jelly', name: 'Jelly', key: '0', tag: 'jl' },
  { id: 'glow', name: 'Glow', key: 'G', tag: 'gl' },
  { id: 'wobble', name: 'Wobble', key: 'W', tag: 'wo' },
  { id: 'shake', name: 'Rough shake', key: 'H', tag: 'sh' },
];

export const EFFECT_IDS = EFFECTS.map((effect) => effect.id);

export function effectTag(id) {
  return EFFECTS.find((effect) => effect.id === id)?.tag ?? '';
}

export function effectForKey(key) {
  return EFFECTS.find((effect) => effect.key === key);
}

const ANIMATORS = {
  sweep() {
  },

  zoom(mods, c) {
    const lowest = Math.max(0.1, 1 - 0.6 * c.intensity);
    const growth = clamp(c.elapsed / Math.max(c.attack, c.duration * 0.85));
    const factor = 1 + (lerp(lowest, 1, easeOutCubic(growth)) - 1) * c.weight;
    const swell = 1 + 0.07 * c.intensity * c.sustain;
    mods.scaleX *= factor * swell;
    mods.scaleY *= factor * swell;
    c.fadeIn(0.2, Math.max(c.attack, c.duration * 0.5));
  },

  smash(mods, c) {
    const startScale = 1 + 1.5 * c.intensity;
    const settleTime = 0.13;
    const scale = c.before ? 1 : lerp(startScale, 1, easeOutExpo(clamp(c.elapsed / settleTime)));
    mods.scaleX *= scale;
    mods.scaleY *= scale;
    if (!c.before) {
      const early = c.elapsed > settleTime * 0.5 ? 1 : 0.4;
      const amount = 0.055 * c.fontSize * c.intensity * Math.exp(-c.elapsed * 9) * early;
      const frame = Math.floor(c.elapsed * 60);
      mods.offsetX += noise(frame * 1.3) * amount;
      mods.offsetY += noise(frame * 2.1 + 7) * amount;
      mods.flash = Math.max(mods.flash, 0.75 * Math.exp(-c.elapsed * 14));
    }
    c.fadeIn(0, 0.03);
  },

  rise(mods, c) {
    const settled = c.before ? 0 : spring(c.elapsed / c.attack, 7, 0.75);
    mods.offsetY += (1 - settled) * 0.45 * c.fontSize * c.intensity * c.weight;
    c.fadeIn(0.3, c.attack * 0.6);
  },

  drop(mods, c) {
    const fall = 1 - easeOutBounce(clamp(c.elapsed / (c.attack * 1.6)));
    mods.offsetY -= fall * 1.3 * c.fontSize * c.intensity * c.weight;
    c.fadeIn(0, 0.05);
  },

  slide(mods, c) {
    mods.offsetX -= (1 - easeOutCubic(c.progress)) * 1.4 * c.fontSize * c.intensity * c.weight;
    c.fadeIn(0, c.attack * 0.5);
  },

  blur(mods, c) {
    const amount = (1 - easeOutCubic(c.progress)) * 0.3 * c.fontSize * c.intensity * c.weight;
    mods.blur = Math.max(mods.blur, amount);
    c.fadeIn(0.15, c.attack);
  },

  flip(mods, c) {
    const open = c.before ? 0 : Math.max(0.02, easeOutBack(c.progress, 1.2));
    mods.scaleY *= lerp(1, Math.max(0.02, open), c.before ? c.lineActivity : 1);
    c.fadeIn(0, 0.06);
  },

  stretch(mods, c) {
    mods.scaleX *= 1 + 0.4 * c.intensity * c.sustain;
    mods.scaleY *= 1 - 0.1 * c.intensity * c.sustain;
  },

  jelly(mods, c) {
    if (c.before) return;
    const wobble = Math.exp(-c.elapsed * 6.5) * Math.cos(c.elapsed * 26);
    mods.scaleX *= 1 + 0.35 * c.intensity * wobble;
    mods.scaleY *= 1 - 0.3 * c.intensity * wobble;
  },

  glow(mods, c) {
    let level = 0;
    if (!c.before) {
      if (c.elapsed < c.attack) level = c.elapsed / c.attack;
      else if (c.elapsed <= c.duration) level = 1;
      else level = Math.exp(-(c.elapsed - c.duration) * 2.5);
    }
    mods.glow = Math.max(mods.glow, 0.5 * c.fontSize * c.intensity * level);
  },

  wobble(mods, c) {
    const length = c.duration + 0.3;
    const sway = !c.before && c.elapsed < length ? Math.sin(Math.PI * clamp(c.elapsed / length)) : 0;
    mods.rotation += Math.sin(c.elapsed * 16) * 0.14 * c.intensity * sway;
  },

  shake(mods, c) {
    if (c.before || c.elapsed > c.duration) return;
    const frame = Math.floor(c.elapsed * 32);
    mods.offsetX += noise(frame * 1.7) * 0.035 * c.fontSize * c.intensity;
    mods.offsetY += noise(frame * 3.1 + 5) * 0.035 * c.fontSize * c.intensity;
  },
};

export function animateWord(word, time, lineActivity, fontSize, style) {
  const mods = {
    scaleX: 1,
    scaleY: 1,
    offsetX: 0,
    offsetY: 0,
    rotation: 0,
    alpha: 1,
    blur: 0,
    glow: 0,
    flash: 0,
    sweep: false,
    fill: 0,
  };
  if (word.start == null || word.end == null) return mods;

  const duration = Math.max(word.end, word.start + 0.04) - word.start;
  const elapsed = time - word.start;
  const before = elapsed < 0;
  const attack = Math.max(0.05, word.attack ?? 0.28);

  let visibility = 1;
  const context = {
    elapsed,
    duration,
    before,
    attack,
    fontSize,
    lineActivity,
    intensity: word.intensity ?? 1,
    weight: before ? lineActivity : 1,
    progress: clamp(elapsed / attack),
    sustain: Math.sin(Math.PI * clamp(elapsed / Math.max(duration, 0.12))),
    fadeIn(from, rampSeconds) {
      const level = before ? from : lerp(from, 1, clamp(elapsed / rampSeconds));
      visibility = Math.min(visibility, level);
    },
  };

  mods.sweep = word.effects.includes('sweep');
  mods.fill = mods.sweep ? clamp(elapsed / duration) : clamp(elapsed / 0.09);

  let envelope = 0;
  if (!before) envelope = elapsed <= duration ? Math.min(1, elapsed / 0.12) : Math.exp(-(elapsed - duration) * 3);
  if (style.lift) mods.offsetY -= style.lift * fontSize * envelope;
  if (style.glow) mods.glow = Math.max(mods.glow, style.glow * fontSize * 0.45 * envelope);

  for (const id of word.effects) ANIMATORS[id]?.(mods, context);

  mods.alpha = lerp(1, visibility, context.weight);
  return mods;
}
