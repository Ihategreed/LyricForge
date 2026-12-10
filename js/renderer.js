import { clamp, lerp } from './util.js';
import { animateWord } from './effects.js';
import { drawBackground, hexToRgb, rgba } from './background.js';
import { getFontVersion } from './fonts.js';
import { isTimed, repeatCount } from './model.js';

const supportsFilter = 'filter' in CanvasRenderingContext2D.prototype;

const projectIds = new WeakMap();
let nextProjectId = 1;
function projectId(project) {
  if (!projectIds.has(project)) projectIds.set(project, nextProjectId++);
  return projectIds.get(project);
}

function fontString(family, weight, pixels) {
  return `${weight} ${pixels.toFixed(2)}px "${family}", system-ui, sans-serif`;
}

export class LyricRenderer {
  constructor() {
    this.measureContext = document.createElement('canvas').getContext('2d');
    this.layoutKey = null;
    this.layout = [];
    this.scrollY = null;
    this.lineActivity = [];
    this.hits = [];
  }

  reset() {
    this.scrollY = null;
    this.lineActivity = [];
  }

  hitTest(x, y) {
    for (let i = this.hits.length - 1; i >= 0; i--) {
      const hit = this.hits[i];
      if (x >= hit.x && x <= hit.x + hit.width && y >= hit.y && y <= hit.y + hit.height) return hit;
    }
    return null;
  }

  render(ctx, project, width, height, time, deltaSeconds, snap, overlay = {}) {
    const style = project.style;
    const scale = Math.min(width, height) / 1080;
    drawBackground(ctx, project.background, width, height, time, scale);

    this.hits = [];
    if (!project.lines.length) return;

    this.measure(project, width, height);
    const items = this.buildItems(project, scale);
    if (!items.length) return;

    const activeItem = this.findActiveItem(items, time);
    const focus = Math.max(activeItem, 0);
    this.scrollToItem(items[focus], height, deltaSeconds, snap);
    this.easeActivity(items, activeItem, deltaSeconds, snap);

    const blurInactive = style.blurInactive && supportsFilter;
    items.forEach((item, index) => {
      const activity = this.lineActivity[index];
      const centerY = height * style.activeLinePosition + (item.centerY - this.scrollY);
      if (centerY + item.height / 2 < -height * 0.25 || centerY - item.height / 2 > height * 1.25) return;

      if (item.kind === 'gap') {
        this.drawInterlude(ctx, item, centerY, activity, time, scale, style, width);
        return;
      }
      const lineBlur = blurInactive
        ? Math.min(style.blurMax, style.blurStep * Math.abs(index - focus)) * scale * (1 - activity)
        : 0;
      this.drawLine(ctx, item, centerY, activity, lineBlur, time, scale, style, overlay);
    });
  }

  measure(project, width, height) {
    const key = this.computeLayoutKey(project, width, height);
    if (key === this.layoutKey) return;

    const style = project.style;
    const scale = Math.min(width, height) / 1080;
    const ctx = this.measureContext;
    const paddingX = Math.round(width * 0.07);
    const maxRowWidth = width - paddingX * 2;

    this.layout = project.lines.map((line) => {
      const basePixels = style.size * scale * (line.background ? 0.62 : 1);
      ctx.font = fontString(style.font, style.weight, basePixels);
      const spaceWidth = ctx.measureText(' ').width;

      const groups = [];
      let current = null;
      line.words.forEach((word, wordIndex) => {
        if (!current || !word.joined) {
          current = { cells: [], width: 0 };
          groups.push(current);
        }
        const pixels = basePixels * (word.scale || 1);
        const font = fontString(word.font || style.font, style.weight, pixels);
        ctx.font = font;
        const text = style.uppercase ? word.text.toUpperCase() : word.text;
        const cellWidth = ctx.measureText(text).width;

        const repeats = repeatCount(word);
        for (let repeatIndex = 0; repeatIndex < repeats; repeatIndex++) {
          current.cells.push({
            word, wordIndex, repeatIndex, repeats, text, font, pixels, width: cellWidth, x: 0,
            view: repeats > 1 ? Object.create(word) : null,
          });
          current.width += cellWidth;
        }
      });

      const rows = this.wrapGroups(groups, spaceWidth, maxRowWidth);
      const align = line.align || style.align;
      const anchorX = align === 'center' ? width / 2 : align === 'right' ? width - paddingX : paddingX;

      let y = 0;
      const placedRows = rows.map((row) => {
        let tallest = basePixels * 0.5;
        for (const group of row.groups) for (const cell of group.cells) tallest = Math.max(tallest, cell.pixels);
        const rowHeight = tallest * style.lineHeight;

        let x = align === 'center' ? (width - row.width) / 2 : align === 'right' ? width - paddingX - row.width : paddingX;
        const cells = [];
        row.groups.forEach((group, i) => {
          if (i > 0) x += spaceWidth;
          for (const cell of group.cells) {
            cell.x = x;
            x += cell.width;
            cells.push(cell);
          }
        });
        const placed = { cells, centerY: y + rowHeight / 2, height: rowHeight };
        y += rowHeight;
        return placed;
      });

      return { rows: placedRows, height: y || basePixels * style.lineHeight, anchorX };
    });

    this.layoutKey = key;
  }

  wrapGroups(groups, spaceWidth, maxRowWidth) {
    const rows = [];
    let row = { groups: [], width: 0 };
    for (const group of groups) {
      const added = (row.groups.length ? spaceWidth : 0) + group.width;
      if (row.groups.length && row.width + added > maxRowWidth) {
        rows.push(row);
        row = { groups: [], width: 0 };
      }
      row.width += (row.groups.length ? spaceWidth : 0) + group.width;
      row.groups.push(group);
    }
    if (row.groups.length) rows.push(row);
    return rows;
  }

  computeLayoutKey(project, width, height) {
    const s = project.style;
    const parts = [projectId(project), width, height, getFontVersion(), s.font, s.weight, s.size, s.uppercase, s.align, s.lineGap, s.lineHeight];
    for (const line of project.lines) {
      parts.push(`#${line.background ? 1 : 0}${line.align || ''}`);
      for (const word of line.words) {
        const repeats = repeatCount(word);
        parts.push(
          `${word.joined ? '|' : ' '}${word.text}${word.font ? `@${word.font}` : ''}${word.scale && word.scale !== 1 ? `*${word.scale}` : ''}${repeats > 1 ? `x${repeats}` : ''}`,
        );
      }
    }
    return parts.join('|');
  }

  buildItems(project, scale) {
    const style = project.style;
    const gapHeight = style.size * scale * 0.9;
    const spacing = style.size * scale * style.lineGap;
    const items = [];
    let y = 0;
    let previousEnd = null;

    project.lines.forEach((line, lineIndex) => {
      const timed = line.words.filter(isTimed);
      const start = timed.length ? Math.min(...timed.map((w) => w.start)) : Infinity;
      const end = timed.length ? Math.max(...timed.map((w) => w.end)) : -Infinity;

      if (style.showInterludes && timed.length) {
        const gapStart = lineIndex === 0 ? 0 : previousEnd;
        if (gapStart != null && start - gapStart >= style.interludeMinGap) {
          items.push({ kind: 'gap', start: gapStart + 0.35, end: start, height: gapHeight, centerY: y + gapHeight / 2 });
          y += gapHeight + spacing;
        }
      }

      const layout = this.layout[lineIndex];
      items.push({ kind: 'line', lineIndex, start, end, height: layout.height, centerY: y + layout.height / 2, layout });
      y += layout.height + spacing;
      previousEnd = timed.length ? end : null;
    });
    return items;
  }

  findActiveItem(items, time) {
    let active = -1;
    const lookahead = time + 0.12;
    items.forEach((item, i) => {
      if (item.start <= lookahead) active = i;
    });
    return active;
  }

  scrollToItem(item, height, deltaSeconds, snap) {
    const target = item.centerY;
    if (this.scrollY == null || snap || Math.abs(target - this.scrollY) > height * 3) {
      this.scrollY = target;
    } else {
      this.scrollY += (target - this.scrollY) * (1 - Math.exp(-deltaSeconds * 5.5));
    }
  }

  easeActivity(items, activeItem, deltaSeconds, snap) {
    const easing = snap ? 1 : 1 - Math.exp(-deltaSeconds * 9);
    items.forEach((_, i) => {
      const target = i === activeItem ? 1 : 0;
      const current = this.lineActivity[i];
      this.lineActivity[i] = current == null || snap ? target : current + (target - current) * easing;
    });
  }

  drawLine(ctx, item, centerY, activity, lineBlur, time, scale, style, overlay) {
    const lineScale = lerp(0.93, 1, activity);
    const lineOpacity = lerp(style.otherLinesOpacity, 1, activity);
    const { layout } = item;

    for (const row of layout.rows) {
      const rowY = centerY + (row.centerY - layout.height / 2) * lineScale;
      const spans = new Map();
      for (const cell of row.cells) {
        const centerX = layout.anchorX + (cell.x + cell.width / 2 - layout.anchorX) * lineScale;
        const mods = animateWord(this.wordForCell(cell), time, activity, cell.pixels, style);
        this.drawWord(ctx, cell, centerX, rowY, lineScale, lineOpacity, lineBlur, mods, style, scale);

        const left = centerX - (cell.width * lineScale) / 2;
        const right = left + cell.width * lineScale;
        const span = spans.get(cell.wordIndex);
        if (span) span.right = right;
        else spans.set(cell.wordIndex, { left, right });
      }

      for (const [wordIndex, span] of spans) {
        const box = {
          x: span.left - 4,
          y: rowY - (row.height * lineScale) / 2,
          width: span.right - span.left + 8,
          height: row.height * lineScale,
        };
        if (overlay.hits) this.hits.push({ ...box, line: item.lineIndex, index: wordIndex });
        const key = `${item.lineIndex}:${wordIndex}`;
        if (overlay.selected?.has(key)) this.outline(ctx, box, '#1ed760', 2, [8, 6]);
        if (overlay.cursor === key) this.outline(ctx, box, '#ffd84a', 3, []);
      }
    }
  }

  wordForCell(cell) {
    if (!cell.view) return cell.word;
    const { word, view, repeatIndex, repeats } = cell;
    if (!isTimed(word)) {
      view.start = null;
      view.end = null;
    } else {
      const slice = (word.end - word.start) / repeats;
      view.start = word.start + slice * repeatIndex;
      view.end = word.start + slice * (repeatIndex + 1);
    }
    return view;
  }

  drawWord(ctx, cell, x, y, lineScale, lineOpacity, lineBlur, mods, style, scale) {
    const color = hexToRgb(cell.word.color || style.color);
    const unsung = style.unsungBrightness;

    ctx.save();
    ctx.translate(x + mods.offsetX * lineScale, y + mods.offsetY * lineScale);
    if (mods.rotation) ctx.rotate(mods.rotation);
    ctx.scale(lineScale * mods.scaleX, lineScale * mods.scaleY);
    ctx.globalAlpha = clamp(lineOpacity * mods.alpha);

    const blur = lineBlur + (supportsFilter ? mods.blur * lineScale : 0);
    if (blur > 0.3 && supportsFilter) ctx.filter = `blur(${blur.toFixed(1)}px)`;

    ctx.font = cell.font;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';

    if (mods.sweep && mods.fill > 0 && mods.fill < 1) {
      const gradient = ctx.createLinearGradient(-cell.width / 2, 0, cell.width / 2, 0);
      const softness = 0.2;
      const edge = mods.fill * (1 + 2 * softness) - softness;
      gradient.addColorStop(clamp(edge - softness), rgba(color, 1));
      gradient.addColorStop(clamp(edge + softness), rgba(color, unsung));
      ctx.fillStyle = gradient;
    } else if (mods.sweep) {
      ctx.fillStyle = rgba(color, mods.fill >= 1 ? 1 : unsung);
    } else {
      ctx.fillStyle = rgba(color, lerp(unsung, 1, mods.fill));
    }

    if (mods.glow > 0.5) {
      ctx.shadowColor = rgba(color, 0.95);
      ctx.shadowBlur = mods.glow * scale;
    }
    ctx.fillText(cell.text, -cell.width / 2, 0);

    if (mods.flash > 0.02) {
      ctx.shadowBlur = 0;
      ctx.globalAlpha = clamp(lineOpacity * mods.flash);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(cell.text, -cell.width / 2, 0);
    }
    ctx.restore();
  }

  drawInterlude(ctx, item, centerY, activity, time, scale, style, width) {
    if (activity < 0.02) return;
    const progress = clamp((time - item.start) / Math.max(0.01, item.end - item.start));
    const radius = style.size * scale * 0.1;
    const spacing = radius * 3.3;
    const left =
      style.align === 'center' ? width / 2 - spacing : style.align === 'right' ? width - width * 0.07 - radius - spacing * 2 : width * 0.07 + radius;
    const leaving = clamp((item.end - time) / 0.45);
    const color = hexToRgb(style.color);

    for (let i = 0; i < 3; i++) {
      const fill = clamp(progress * 3 - i);
      const pulse = (1 + 0.28 * Math.sin(Math.PI * fill)) * (1 + 0.05 * Math.sin(time * 3 + i));
      ctx.save();
      ctx.globalAlpha = activity * lerp(0.2, 1, leaving);
      ctx.fillStyle = rgba(color, lerp(0.3, 1, fill));
      ctx.beginPath();
      ctx.arc(left + i * spacing, centerY, radius * pulse * lerp(0.2, 1, leaving), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  outline(ctx, box, color, lineWidth, dash) {
    ctx.save();
    ctx.setLineDash(dash);
    ctx.lineWidth = lineWidth;
    ctx.strokeStyle = color;
    ctx.strokeRect(box.x, box.y + box.height * 0.08, box.width, box.height * 0.84);
    ctx.restore();
  }
}
