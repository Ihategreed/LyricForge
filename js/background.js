export const assets = { backgroundImage: null };

const supportsFilter = 'filter' in CanvasRenderingContext2D.prototype;

export function hexToRgb(hex) {
  const text = (hex || '#ffffff').trim();
  const value = parseInt(text.slice(1, 7), 16);
  if (text[0] !== '#' || Number.isNaN(value)) return [255, 255, 255];
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

export function rgba([r, g, b], alpha) {
  return `rgba(${r},${g},${b},${alpha})`;
}

export function drawBackground(ctx, background, width, height, time, scale) {
  ctx.save();
  ctx.globalAlpha = 1;
  ctx.fillStyle = background.color || '#000';
  ctx.fillRect(0, 0, width, height);

  if (background.type === 'gradient') drawGradient(ctx, background, width, height);
  else if (background.type === 'dynamic') drawBlobs(ctx, background, width, height, time);
  else if (background.type === 'image' && assets.backgroundImage) {
    drawImage(ctx, background, assets.backgroundImage, width, height, scale);
  }

  if (background.type !== 'solid' && background.dim > 0) {
    ctx.fillStyle = `rgba(0,0,0,${background.dim})`;
    ctx.fillRect(0, 0, width, height);
  }
  ctx.restore();
}

function drawGradient(ctx, background, width, height) {
  const angle = (background.angle * Math.PI) / 180;
  const centerX = width / 2;
  const centerY = height / 2;
  const length = Math.abs(width * Math.sin(angle)) + Math.abs(height * Math.cos(angle));
  const dx = (Math.sin(angle) * length) / 2;
  const dy = (-Math.cos(angle) * length) / 2;
  const gradient = ctx.createLinearGradient(centerX - dx, centerY - dy, centerX + dx, centerY + dy);
  gradient.addColorStop(0, background.color);
  gradient.addColorStop(1, background.color2);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);
}

function drawBlobs(ctx, background, width, height, time) {
  const speed = background.speed;
  const reach = Math.max(width, height);
  background.blobColors.forEach((hex, i) => {
    const x = width * (0.5 + 0.4 * Math.sin(time * 0.13 * speed + i * 1.9));
    const y = height * (0.5 + 0.4 * Math.cos(time * 0.11 * speed + i * 2.7));
    const radius = reach * (0.55 + 0.12 * Math.sin(time * 0.2 * speed + i));
    const color = hexToRgb(hex);
    const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
    gradient.addColorStop(0, rgba(color, 0.85));
    gradient.addColorStop(1, rgba(color, 0));
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, width, height);
  });
}

function drawImage(ctx, background, image, width, height, scale) {
  const imageWidth = image.naturalWidth || image.width;
  const imageHeight = image.naturalHeight || image.height;
  if (!imageWidth || !imageHeight) return;

  const blur = background.blur * scale;
  const margin = blur * 2;
  const cover = Math.max((width + margin * 2) / imageWidth, (height + margin * 2) / imageHeight);
  const drawWidth = imageWidth * cover;
  const drawHeight = imageHeight * cover;
  if (blur > 0.3 && supportsFilter) ctx.filter = `blur(${blur.toFixed(1)}px)`;
  ctx.drawImage(image, (width - drawWidth) / 2, (height - drawHeight) / 2, drawWidth, drawHeight);
  ctx.filter = 'none';
}
