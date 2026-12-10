import { TEXT } from '../config/text.js';

const warned = new Set();

function lookup(path) {
  return path.split('.').reduce((node, key) => (node == null ? node : node[key]), TEXT);
}

export function t(path, vars) {
  const value = lookup(path);
  if (typeof value !== 'string') {
    if (!warned.has(path)) {
      warned.add(path);
      console.warn(`[config/text.js] Missing text for "${path}"`);
    }
    return '';
  }
  if (!vars) return value;
  return value.replace(/\{(\w+)\}/g, (whole, key) => (key in vars ? String(vars[key]) : whole));
}

export function tList(path) {
  const value = lookup(path);
  return Array.isArray(value) ? value : [];
}

export function richText(node, text) {
  node.textContent = '';
  const parts = String(text).split(/(`[^`]+`|\*\*[^*]+\*\*)/);
  for (const part of parts) {
    if (!part) continue;
    if (part.startsWith('`')) {
      const key = document.createElement('kbd');
      key.textContent = part.slice(1, -1);
      node.append(key);
    } else if (part.startsWith('**')) {
      const bold = document.createElement('b');
      bold.textContent = part.slice(2, -2);
      node.append(bold);
    } else {
      node.append(part);
    }
  }
  return node;
}

export function applyText(root = document) {
  for (const element of root.querySelectorAll('[data-text]')) richText(element, t(element.dataset.text));
  for (const element of root.querySelectorAll('[data-tip]')) element.title = t(element.dataset.tip);
  for (const element of root.querySelectorAll('[data-placeholder]')) element.placeholder = t(element.dataset.placeholder);
}
