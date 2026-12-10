import { editor, keyOf } from './editor.js';
import { player } from './player.js';
import { isTimed, repeatCount } from './model.js';
import { clamp, formatTime, roundMs } from './util.js';
import { effectTag } from './effects.js';

const RULER_HEIGHT = 24;
const WAVE_HEIGHT = 54;
const TOP_PADDING = 6;
const LANE_GAP = 3;
const MIN_PIXELS_PER_SECOND = 8;
const MAX_PIXELS_PER_SECOND = 900;
const MIN_WORD_LENGTH = 0.04;
const LONG_PRESS_MS = 520;
const FONT = 'Figtree, system-ui, sans-serif';

export class Timeline {
  constructor(canvas, handlers) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.handlers = handlers;

    this.pixelsPerSecond = 90;
    this.scrollTime = 0;
    this.scrollY = 0;
    this.follow = true;
    this.snap = true;

    this.blocks = [];
    this.laneCount = 1;
    this.width = 0;
    this.height = 0;
    this.pixelRatio = 1;

    this.drag = null;
    this.pan = null;
    this.pinch = null;
    this.scrubbing = false;
    this.longPress = null;
    this.pointers = new Map();

    this.coarsePointer = window.matchMedia('(pointer: coarse)').matches;
    this.laneHeight = this.coarsePointer ? 32 : 26;

    this.bindEvents();
    this.resize();
  }

  resize() {
    const box = this.canvas.getBoundingClientRect();
    this.pixelRatio = window.devicePixelRatio || 1;
    this.width = box.width;
    this.height = box.height;
    this.canvas.width = Math.max(1, Math.round(box.width * this.pixelRatio));
    this.canvas.height = Math.max(1, Math.round(box.height * this.pixelRatio));
  }

  build() {
    const blocks = [];
    editor.project.lines.forEach((line, lineIndex) => {
      line.words.forEach((word, index) => {
        if (isTimed(word)) blocks.push({ line: lineIndex, index, word, lane: 0 });
      });
    });
    blocks.sort((a, b) => a.word.start - b.word.start || a.line - b.line);

    const laneEnds = [];
    for (const block of blocks) {
      let lane = laneEnds.findIndex((end) => end <= block.word.start + 0.0005);
      if (lane < 0) {
        lane = laneEnds.length;
        laneEnds.push(0);
      }
      laneEnds[lane] = block.word.end;
      block.lane = lane;
    }
    this.laneCount = Math.max(1, laneEnds.length);
    this.blocks = blocks;
  }

  timeToX(time) {
    return (time - this.scrollTime) * this.pixelsPerSecond;
  }

  xToTime(x) {
    return x / this.pixelsPerSecond + this.scrollTime;
  }

  laneTop(lane) {
    return RULER_HEIGHT + WAVE_HEIGHT + TOP_PADDING + lane * (this.laneHeight + LANE_GAP) - this.scrollY;
  }

  maxScrollY() {
    const content = RULER_HEIGHT + WAVE_HEIGHT + TOP_PADDING + this.laneCount * (this.laneHeight + LANE_GAP);
    return Math.max(0, content - this.height + 6);
  }

  clampScroll() {
    const visibleSeconds = this.width / this.pixelsPerSecond;
    const maxTime = Math.max(0, player.duration - visibleSeconds * 0.2);
    this.scrollTime = clamp(this.scrollTime, -0.5, maxTime);
    this.scrollY = clamp(this.scrollY, 0, this.maxScrollY());
  }

  setZoom(pixelsPerSecond, anchorX = this.width / 2) {
    const anchorTime = this.xToTime(anchorX);
    this.pixelsPerSecond = clamp(pixelsPerSecond, MIN_PIXELS_PER_SECOND, MAX_PIXELS_PER_SECOND);
    this.scrollTime = anchorTime - anchorX / this.pixelsPerSecond;
    this.clampScroll();
  }

  ensureVisible(time) {
    const x = this.timeToX(time);
    if (x < 20 || x > this.width - 20) {
      this.scrollTime = time - (this.width / this.pixelsPerSecond) * 0.25;
      this.clampScroll();
    }
  }

  draw(time, playing) {
    const ctx = this.ctx;
    this.followPlayhead(time, playing);

    ctx.setTransform(this.pixelRatio, 0, 0, this.pixelRatio, 0, 0);
    ctx.clearRect(0, 0, this.width, this.height);

    this.drawWaveform();
    this.drawOutsideSong();
    this.drawRuler();
    this.drawBlocks();
    this.drawPlayhead(time);
  }

  followPlayhead(time, playing) {
    if (!playing || !this.follow || this.drag || this.pan || this.pinch) return;
    const x = this.timeToX(time);
    if (x > this.width * 0.85 || x < 0) {
      this.scrollTime = time - (this.width / this.pixelsPerSecond) * 0.15;
      this.clampScroll();
    }
  }

  drawWaveform() {
    const ctx = this.ctx;
    const middle = RULER_HEIGHT + WAVE_HEIGHT / 2;
    ctx.fillStyle = 'rgba(255,255,255,.03)';
    ctx.fillRect(0, RULER_HEIGHT, this.width, WAVE_HEIGHT);

    const peaks = player.peaks;
    if (!peaks) {
      ctx.fillStyle = 'rgba(255,255,255,.18)';
      ctx.font = `12px ${FONT}`;
      ctx.textBaseline = 'middle';
      ctx.fillText(
        player.hasAudio ? 'Reading waveform…' : 'No song loaded. This is a silent timeline; import a song to see its waveform.',
        12,
        middle,
      );
      return;
    }

    ctx.fillStyle = 'rgba(30,215,96,.55)';
    for (let x = 0; x < this.width; x++) {
      const time = this.scrollTime + x / this.pixelsPerSecond;
      if (time < 0) continue;
      const first = Math.floor(time * 100);
      if (first >= peaks.length) break;
      const last = Math.min(peaks.length, Math.max(first + 1, Math.ceil((time + 1 / this.pixelsPerSecond) * 100)));
      let peak = 0;
      for (let i = first; i < last; i++) peak = Math.max(peak, peaks[i]);
      const barHeight = Math.max(1, peak * (WAVE_HEIGHT - 6));
      ctx.fillRect(x, middle - barHeight / 2, 1, barHeight);
    }
  }

  drawOutsideSong() {
    const endX = this.timeToX(player.duration);
    if (endX >= this.width) return;
    this.ctx.fillStyle = 'rgba(0,0,0,.45)';
    this.ctx.fillRect(Math.max(0, endX), RULER_HEIGHT, this.width, this.height - RULER_HEIGHT);
  }

  drawRuler() {
    const ctx = this.ctx;
    ctx.fillStyle = 'rgba(255,255,255,.05)';
    ctx.fillRect(0, 0, this.width, RULER_HEIGHT);

    const candidates = [0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 30, 60, 120];
    const step = candidates.find((seconds) => seconds * this.pixelsPerSecond >= 80) ?? 120;

    ctx.font = `11px ${FONT}`;
    ctx.textBaseline = 'middle';
    const firstTick = Math.floor(this.scrollTime / step) * step;
    const lastTime = this.scrollTime + this.width / this.pixelsPerSecond + step;

    for (let time = firstTick; time < lastTime; time += step) {
      const x = Math.round(this.timeToX(time)) + 0.5;
      ctx.strokeStyle = 'rgba(255,255,255,.22)';
      this.line(x, RULER_HEIGHT - 8, x, RULER_HEIGHT);
      ctx.fillStyle = 'rgba(255,255,255,.6)';
      ctx.fillText(formatTime(Math.max(0, time)), x + 4, 10);

      ctx.strokeStyle = 'rgba(255,255,255,.1)';
      for (let minor = 1; minor < 5; minor++) {
        const minorX = Math.round(this.timeToX(time + (step * minor) / 5)) + 0.5;
        this.line(minorX, RULER_HEIGHT - 4, minorX, RULER_HEIGHT);
      }
    }
  }

  drawBlocks() {
    const ctx = this.ctx;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, RULER_HEIGHT + WAVE_HEIGHT, this.width, this.height - RULER_HEIGHT - WAVE_HEIGHT);
    ctx.clip();
    ctx.font = `600 12px ${FONT}`;
    ctx.textBaseline = 'middle';

    const cursorKey = editor.cursor ? keyOf(editor.cursor.line, editor.cursor.index) : '';
    for (const block of this.blocks) {
      const { word } = block;
      const x = this.timeToX(word.start);
      const width = Math.max(5, (word.end - word.start) * this.pixelsPerSecond);
      const y = this.laneTop(block.lane);
      if (x + width < 0 || x > this.width) continue;

      const key = keyOf(block.line, block.index);
      const selected = editor.selected.has(key);
      this.drawBlock(word, x, y, width, selected, key === cursorKey);
    }
    ctx.restore();
  }

  drawBlock(word, x, y, width, selected, isCursor) {
    const ctx = this.ctx;
    const height = this.laneHeight;

    ctx.fillStyle = selected ? '#1ed760' : '#2b3a31';
    this.roundRect(x, y, width, height, 5);
    ctx.fill();
    if (!selected) {
      ctx.strokeStyle = 'rgba(30,215,96,.35)';
      ctx.lineWidth = 1;
      this.roundRect(x + 0.5, y + 0.5, width - 1, height - 1, 5);
      ctx.stroke();
    }
    if (isCursor) {
      ctx.strokeStyle = '#ffd84a';
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 3]);
      this.roundRect(x - 1, y - 1, width + 2, height + 2, 6);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    const repeats = repeatCount(word);
    if (repeats > 1 && width / repeats >= 4) {
      ctx.strokeStyle = selected ? 'rgba(0,0,0,.35)' : 'rgba(255,255,255,.22)';
      ctx.lineWidth = 1;
      for (let i = 1; i < repeats; i++) {
        const tickX = Math.round(x + (width * i) / repeats) + 0.5;
        this.line(tickX, y + 4, tickX, y + height - 4);
      }
    }

    if (width > 26) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(x + 2, y, width - 4, height);
      ctx.clip();
      ctx.fillStyle = selected ? '#04140a' : '#e8f5ec';
      ctx.fillText(repeats > 1 ? `${word.text} ×${repeats}` : word.text, x + 7, y + height / 2 + 0.5);
      if (width > 90 && word.effects.length) {
        ctx.font = `600 9px ${FONT}`;
        ctx.globalAlpha = 0.65;
        const tags = word.effects.map(effectTag).join(' ');
        ctx.fillText(tags, x + width - ctx.measureText(tags).width - 7, y + height / 2 + 0.5);
      }
      ctx.restore();
      ctx.font = `600 12px ${FONT}`;
    }

    if (selected && width > 14) {
      ctx.fillStyle = 'rgba(0,0,0,.35)';
      ctx.fillRect(x + 2, y + 7, 2, height - 14);
      ctx.fillRect(x + width - 4, y + 7, 2, height - 14);
    }
  }

  drawPlayhead(time) {
    const ctx = this.ctx;
    const x = this.timeToX(time);
    if (x < -2 || x > this.width + 2) return;
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 1.5;
    this.line(x, 0, x, this.height);
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.moveTo(x - 6, 0);
    ctx.lineTo(x + 6, 0);
    ctx.lineTo(x, 9);
    ctx.closePath();
    ctx.fill();
  }

  line(x1, y1, x2, y2) {
    this.ctx.beginPath();
    this.ctx.moveTo(x1, y1);
    this.ctx.lineTo(x2, y2);
    this.ctx.stroke();
  }

  roundRect(x, y, width, height, radius) {
    const ctx = this.ctx;
    const r = Math.min(radius, width / 2, height / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + width, y, x + width, y + height, r);
    ctx.arcTo(x + width, y + height, x, y + height, r);
    ctx.arcTo(x, y + height, x, y, r);
    ctx.arcTo(x, y, x + width, y, r);
    ctx.closePath();
  }

  localPoint(event) {
    const box = this.canvas.getBoundingClientRect();
    return { x: event.clientX - box.left, y: event.clientY - box.top };
  }

  blockAt(x, y) {
    for (let i = this.blocks.length - 1; i >= 0; i--) {
      const block = this.blocks[i];
      const left = this.timeToX(block.word.start);
      const width = Math.max(5, (block.word.end - block.word.start) * this.pixelsPerSecond);
      const top = this.laneTop(block.lane);
      if (x < left - 2 || x > left + width + 2 || y < top || y > top + this.laneHeight) continue;

      const edge = this.coarsePointer ? 16 : 7;
      let zone = 'middle';
      if (width > edge * 2.5) {
        if (x < left + edge) zone = 'left';
        else if (x > left + width - edge) zone = 'right';
      }
      return { block, zone };
    }
    return null;
  }

  snapOffset(time, ignoredKeys) {
    if (!this.snap) return 0;
    const threshold = 7 / this.pixelsPerSecond;
    let best = null;
    const consider = (candidate) => {
      const offset = candidate - time;
      if (Math.abs(offset) <= threshold && (best === null || Math.abs(offset) < Math.abs(best))) best = offset;
    };
    consider(player.time);
    for (const block of this.blocks) {
      if (ignoredKeys.has(keyOf(block.line, block.index))) continue;
      consider(block.word.start);
      consider(block.word.end);
    }
    return best ?? 0;
  }

  cancelLongPress() {
    if (this.longPress) clearTimeout(this.longPress);
    this.longPress = null;
  }

  bindEvents() {
    const canvas = this.canvas;
    canvas.style.touchAction = 'none';

    canvas.addEventListener('pointerdown', (event) => this.onPointerDown(event));
    canvas.addEventListener('pointermove', (event) => this.onPointerMove(event));
    canvas.addEventListener('pointerup', (event) => this.onPointerEnd(event));
    canvas.addEventListener('pointercancel', (event) => this.onPointerEnd(event));
    canvas.addEventListener('contextmenu', (event) => this.onContextMenu(event));
    canvas.addEventListener('wheel', (event) => this.onWheel(event), { passive: false });
  }

  onPointerDown(event) {
    this.canvas.setPointerCapture(event.pointerId);
    const point = this.localPoint(event);
    this.pointers.set(event.pointerId, point);

    if (this.pointers.size === 2) {
      this.startPinch();
      return;
    }
    if (event.button === 2) return;

    const hit = this.blockAt(point.x, point.y);
    if (hit) this.startBlockDrag(event, point, hit);
    else if (point.y < RULER_HEIGHT + WAVE_HEIGHT) {
      this.scrubbing = true;
      player.seek(Math.max(0, this.xToTime(point.x)));
    } else {
      this.pan = { x: point.x, y: point.y, scrollTime: this.scrollTime, scrollY: this.scrollY, moved: false };
    }
  }

  startPinch() {
    this.cancelLongPress();
    if (this.drag?.started) this.finishDrag();
    this.drag = null;
    this.pan = null;
    this.scrubbing = false;
    const [a, b] = [...this.pointers.values()];
    this.pinch = {
      distance: Math.hypot(a.x - b.x, a.y - b.y) || 1,
      pixelsPerSecond: this.pixelsPerSecond,
      anchorTime: this.xToTime((a.x + b.x) / 2),
    };
  }

  startBlockDrag(event, point, { block, zone }) {
    editor.select(block.line, block.index, { extend: event.shiftKey, toggle: event.ctrlKey || event.metaKey });

    const selectedKeys = new Set(editor.selected);
    const items = this.blocks
      .filter((b) => selectedKeys.has(keyOf(b.line, b.index)))
      .map((b) => ({ word: b.word, start: b.word.start, end: b.word.end }));
    this.drag = { zone, startX: point.x, items, lead: block.word, ignored: selectedKeys, moved: false, started: false };

    if (event.pointerType !== 'mouse') {
      this.longPress = setTimeout(() => {
        if (this.drag && !this.drag.moved) {
          this.drag = null;
          this.handlers.onContextMenu(block.line, block.index, event.clientX, event.clientY);
        }
        this.longPress = null;
      }, LONG_PRESS_MS);
    }
  }

  onPointerMove(event) {
    if (!this.pointers.has(event.pointerId)) {
      this.updateHoverCursor(event);
      return;
    }
    const point = this.localPoint(event);
    this.pointers.set(event.pointerId, point);

    if (this.pinch && this.pointers.size >= 2) this.movePinch();
    else if (this.drag) this.moveDrag(point);
    else if (this.scrubbing) player.seek(Math.max(0, this.xToTime(point.x)));
    else if (this.pan) this.movePan(point);
  }

  movePinch() {
    const [a, b] = [...this.pointers.values()];
    const distance = Math.hypot(a.x - b.x, a.y - b.y) || 1;
    const centerX = (a.x + b.x) / 2;
    this.pixelsPerSecond = clamp(
      this.pinch.pixelsPerSecond * (distance / this.pinch.distance),
      MIN_PIXELS_PER_SECOND,
      MAX_PIXELS_PER_SECOND,
    );
    this.scrollTime = this.pinch.anchorTime - centerX / this.pixelsPerSecond;
    this.clampScroll();
    this.handlers.onZoom();
  }

  moveDrag(point) {
    const drag = this.drag;
    if (!drag.moved && Math.abs(point.x - drag.startX) > 3) {
      drag.moved = true;
      this.cancelLongPress();
    }
    if (!drag.moved) return;
    drag.started = true;

    const lead = drag.items.find((item) => item.word === drag.lead) ?? drag.items[0];
    let delta = (point.x - drag.startX) / this.pixelsPerSecond;

    if (drag.zone === 'middle') {
      const snapStart = this.snapOffset(lead.start + delta, drag.ignored);
      const snapEnd = this.snapOffset(lead.end + delta, drag.ignored);
      delta += snapStart !== 0 && (snapEnd === 0 || Math.abs(snapStart) <= Math.abs(snapEnd)) ? snapStart : snapEnd;
      delta = Math.max(delta, -Math.min(...drag.items.map((item) => item.start)));
      for (const item of drag.items) {
        item.word.start = roundMs(item.start + delta);
        item.word.end = roundMs(item.end + delta);
      }
    } else if (drag.zone === 'left') {
      delta += this.snapOffset(lead.start + delta, drag.ignored);
      for (const item of drag.items) {
        item.word.start = roundMs(clamp(item.start + delta, 0, item.end - MIN_WORD_LENGTH));
      }
    } else {
      delta += this.snapOffset(lead.end + delta, drag.ignored);
      for (const item of drag.items) {
        item.word.end = roundMs(Math.max(item.start + MIN_WORD_LENGTH, item.end + delta));
      }
    }
    this.handlers.onDragMove();
  }

  movePan(point) {
    const pan = this.pan;
    if (!pan.moved && Math.hypot(point.x - pan.x, point.y - pan.y) > 4) pan.moved = true;
    if (!pan.moved) return;
    this.scrollTime = pan.scrollTime - (point.x - pan.x) / this.pixelsPerSecond;
    this.scrollY = pan.scrollY - (point.y - pan.y);
    this.clampScroll();
    this.follow = false;
    this.handlers.onPan();
  }

  onPointerEnd(event) {
    this.cancelLongPress();
    this.pointers.delete(event.pointerId);

    if (this.pinch) {
      if (this.pointers.size < 2) this.pinch = null;
      return;
    }
    if (this.drag) {
      const started = this.drag.started;
      this.drag = null;
      if (started) this.finishDrag();
    }
    if (this.pan) {
      if (!this.pan.moved) editor.clearSelection();
      this.pan = null;
    }
    this.scrubbing = false;
  }

  finishDrag() {
    this.drag = null;
    editor.commit({ label: 'drag', structure: false });
    this.build();
  }

  onContextMenu(event) {
    event.preventDefault();
    const point = this.localPoint(event);
    const hit = this.blockAt(point.x, point.y);
    if (hit) {
      const { line, index } = hit.block;
      if (!editor.isSelected(line, index)) editor.select(line, index);
      this.handlers.onContextMenu(line, index, event.clientX, event.clientY);
    } else {
      this.handlers.onContextMenu(null, null, event.clientX, event.clientY, this.xToTime(point.x));
    }
  }

  onWheel(event) {
    event.preventDefault();
    const point = this.localPoint(event);
    if (event.ctrlKey || event.metaKey) {
      this.setZoom(this.pixelsPerSecond * Math.exp(-event.deltaY * 0.01), point.x);
      this.handlers.onZoom();
      return;
    }
    const horizontal = event.shiftKey || Math.abs(event.deltaX) > Math.abs(event.deltaY);
    if (horizontal || point.y < RULER_HEIGHT + WAVE_HEIGHT || this.maxScrollY() === 0) {
      this.scrollTime += (event.deltaX + event.deltaY) / this.pixelsPerSecond;
      this.follow = false;
      this.handlers.onPan();
    } else {
      this.scrollY += event.deltaY;
    }
    this.clampScroll();
  }

  updateHoverCursor(event) {
    if (event.pointerType !== 'mouse') return;
    const point = this.localPoint(event);
    const hit = this.blockAt(point.x, point.y);
    if (hit) this.canvas.style.cursor = hit.zone === 'middle' ? 'grab' : 'ew-resize';
    else this.canvas.style.cursor = point.y < RULER_HEIGHT + WAVE_HEIGHT ? 'pointer' : 'default';
  }
}
