import { FONT_NAME_PATTERN } from './model.js';
import { loadFile, saveFile } from './storage.js';

export const PRESET_FONTS = [
  'Figtree', 'Inter', 'Poppins', 'Montserrat', 'Space Grotesk', 'Bebas Neue', 'Anton', 'Oswald',
  'Archivo Black', 'Russo One', 'Bungee', 'Righteous', 'Playfair Display', 'DM Serif Display',
  'Pacifico', 'Lobster', 'Dancing Script', 'Caveat', 'Permanent Marker', 'Bangers',
];

const requested = new Set(['Figtree']);
let version = 0;

export function getFontVersion() {
  return version;
}

document.fonts?.addEventListener('loadingdone', () => {
  version += 1;
});

export function fontChoices(project) {
  return [...new Set([...PRESET_FONTS, ...project.customFonts])];
}

export async function ensureFont(name) {
  if (!name || !FONT_NAME_PATTERN.test(name) || requested.has(name)) return;
  requested.add(name);

  const stored = await loadFile(`font:${name}`);
  if (stored) {
    try {
      const face = new FontFace(name, await stored.arrayBuffer(), { weight: '100 900' });
      await face.load();
      document.fonts.add(face);
      return;
    } catch {
    }
  }
  loadFromGoogle(name);
}

function loadFromGoogle(name) {
  const family = encodeURIComponent(name).replace(/%20/g, '+');
  const base = `https://fonts.googleapis.com/css2?family=${family}`;

  const addStylesheet = (href, onError) => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = href;
    link.onload = () => {
      for (const weight of [300, 400, 700, 800, 900]) {
        document.fonts.load(`${weight} 40px "${name}"`).catch(() => {});
      }
    };
    if (onError) link.onerror = onError;
    document.head.appendChild(link);
    return link;
  };

  const full = addStylesheet(`${base}:wght@300;400;500;600;700;800;900&display=swap`, () => {
    full.remove();
    addStylesheet(`${base}&display=swap`);
  });
}

export async function registerFontFile(file) {
  const name =
    file.name
      .replace(/\.[^.]+$/, '')
      .replace(/[^A-Za-z0-9 ]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 40) || 'Custom font';

  const face = new FontFace(name, await file.arrayBuffer(), { weight: '100 900' });
  await face.load();
  document.fonts.add(face);
  requested.add(name);
  await saveFile(`font:${name}`, file);
  return name;
}
