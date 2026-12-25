import type { FamilyMember } from '@/types/domain';
import { formatIsoDate, initialsForName } from './format';
import { TREE_NODE_HEIGHT, TREE_NODE_WIDTH, type TreeLayout } from './tree';

const HEADER_HEIGHT = 68;
const FOOTER_HEIGHT = 38;
const MIN_EXPORT_WIDTH = 720;
const AVATAR_SIZE = 40;
const AVATAR_INSET = 10;
/** Draw at 3x the on-screen layout for crisp text, lines and photos in the PNG. */
const TARGET_EXPORT_SCALE = 3;
/** Keep the bitmap within browser canvas limits, especially on mobile. */
const MAX_EXPORT_DIMENSION = 8192;
const MAX_EXPORT_PIXELS = 16_000_000;

/**
 * Picks the highest safe pixel-density multiplier for a tree of this logical
 * size. Small and medium trees render at 3x; very large trees are capped so
 * the canvas stays within the dimension and total-pixel limits.
 */
export function treeExportScale(logicalWidth: number, logicalHeight: number): number {
  const width = Math.max(1, logicalWidth);
  const height = Math.max(1, logicalHeight);
  const dimensionLimit = MAX_EXPORT_DIMENSION / Math.max(width, height);
  const pixelLimit = Math.sqrt(MAX_EXPORT_PIXELS / (width * height));
  return Math.max(1, Math.min(TARGET_EXPORT_SCALE, dimensionLimit, pixelLimit));
}

/** Safe PNG download name derived from the family name. */
export function treeExportFileName(familyName: string): string {
  const slug = familyName
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug ? `${slug}-tree.png` : 'family-tree.png';
}

function cssColor(name: string, fallback: string): string {
  if (typeof window === 'undefined') return fallback;
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return value || fallback;
}

function roundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): void {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + width, y, x + width, y + height, r);
  ctx.arcTo(x + width, y + height, x, y + height, r);
  ctx.arcTo(x, y + height, x, y, r);
  ctx.arcTo(x, y, x + width, y, r);
  ctx.closePath();
}

function ellipsizeText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let result = text;
  while (result.length > 1 && ctx.measureText(`${result}…`).width > maxWidth) {
    result = result.slice(0, -1);
  }
  return `${result.trimEnd()}…`;
}

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return ['?'];

  const lines: string[] = [];
  let current = '';
  for (let index = 0; index < words.length; index += 1) {
    const word = words[index] ?? '';
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
      continue;
    }
    if (lines.length === maxLines - 1) {
      const remaining = [current, ...words.slice(index)].filter(Boolean).join(' ');
      lines.push(ellipsizeText(ctx, remaining, maxWidth));
      return lines;
    }
    if (current) lines.push(current);
    current = ctx.measureText(word).width > maxWidth ? ellipsizeText(ctx, word, maxWidth) : word;
  }
  if (current) lines.push(current);
  return lines.slice(0, maxLines);
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = src;
  });
}

function drawImageCover(
  ctx: CanvasRenderingContext2D,
  image: HTMLImageElement,
  x: number,
  y: number,
  size: number,
): void {
  const width = image.naturalWidth || image.width;
  const height = image.naturalHeight || image.height;
  if (!width || !height) return;
  const scale = Math.max(size / width, size / height);
  const drawWidth = width * scale;
  const drawHeight = height * scale;
  ctx.drawImage(image, x + (size - drawWidth) / 2, y + (size - drawHeight) / 2, drawWidth, drawHeight);
}

function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.rel = 'noopener';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export interface ExportFamilyTreeOptions {
  familyName: string;
  members: readonly FamilyMember[];
  layout: TreeLayout;
}

/**
 * Renders the family tree to a PNG in the browser (no server or storage
 * needed) and starts a download. Uses the current light/dark theme colours
 * and includes photos, names, Nakshatra/birthday details, connectors and a
 * legend.
 */
export async function exportFamilyTreePng({
  familyName,
  members,
  layout,
}: ExportFamilyTreeOptions): Promise<void> {
  if (layout.nodes.length === 0) {
    throw new Error('Add family profiles before exporting the tree.');
  }

  const width = Math.max(layout.width, MIN_EXPORT_WIDTH);
  const height = HEADER_HEIGHT + layout.height + FOOTER_HEIGHT;
  const scale = treeExportScale(width, height);
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(width * scale);
  canvas.height = Math.ceil(height * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Your browser could not prepare the family tree image.');
  ctx.scale(scale, scale);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  // Make sure the web font is ready before text is painted into the canvas.
  if (typeof document.fonts?.ready?.then === 'function') {
    await document.fonts.ready.catch(() => undefined);
  }

  const fontFamily = getComputedStyle(document.body).fontFamily || 'sans-serif';
  const colors = {
    canvas: cssColor('--canvas', '#fbf8f5'),
    surface: cssColor('--surface', '#ffffff'),
    ink: cssColor('--ink', '#231b16'),
    muted: cssColor('--muted', '#7d6d63'),
    line: cssColor('--line', '#eadfd5'),
    brand: cssColor('--brand', '#ea580c'),
    accent: cssColor('--accent', '#e11d48'),
  };
  const avatarPalette: Array<[string, string]> = [
    [cssColor('--brand-soft', '#ffedd5'), cssColor('--brand-strong', '#c2410c')],
    [cssColor('--accent-soft', '#ffe4e6'), cssColor('--accent', '#e11d48')],
    [cssColor('--success-soft', '#dcfce7'), cssColor('--success', '#15803d')],
  ];

  const memberById = new Map(members.map((member) => [member.id, member]));
  const photos = new Map<string, HTMLImageElement>();
  await Promise.all(
    members.map(async (member) => {
      if (!member.photoDataUrl) return;
      const image = await loadImage(member.photoDataUrl);
      if (image) photos.set(member.id, image);
    }),
  );

  ctx.fillStyle = colors.canvas;
  ctx.fillRect(0, 0, width, height);

  // Header
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = colors.ink;
  ctx.font = `800 20px ${fontFamily}`;
  ctx.fillText(ellipsizeText(ctx, familyName, width - 48), 24, 30);
  ctx.fillStyle = colors.muted;
  ctx.font = `600 11px ${fontFamily}`;
  ctx.fillText(
    `Family tree · ${members.length} ${members.length === 1 ? 'member' : 'members'}`,
    24,
    50,
  );

  const offsetX = (width - layout.width) / 2;
  ctx.save();
  ctx.translate(offsetX, HEADER_HEIGHT);

  // Connectors first so cards sit on top of them.
  ctx.lineCap = 'round';
  for (const link of layout.links) {
    if (link.kind === 'spouse') {
      ctx.save();
      ctx.globalAlpha = 0.7;
      ctx.strokeStyle = colors.accent;
      ctx.fillStyle = colors.accent;
      ctx.lineWidth = 2.5;
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.moveTo(link.x1, link.y1);
      ctx.lineTo(link.x2, link.y2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc((link.x1 + link.x2) / 2, (link.y1 + link.y2) / 2, 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      continue;
    }
    const midY = (link.y1 + link.y2) / 2;
    ctx.save();
    ctx.globalAlpha = 0.55;
    ctx.strokeStyle = colors.brand;
    ctx.lineWidth = 2;
    ctx.setLineDash(link.kind === 'grandparent' ? [5, 6] : []);
    ctx.beginPath();
    ctx.moveTo(link.x1, link.y1);
    ctx.bezierCurveTo(link.x1, midY, link.x2, midY, link.x2, link.y2);
    ctx.stroke();
    ctx.restore();
  }

  // Cards
  for (const node of layout.nodes) {
    const member = memberById.get(node.memberId);
    if (!member) continue;

    ctx.save();
    ctx.shadowColor = 'rgba(61, 36, 18, 0.16)';
    ctx.shadowBlur = 10;
    ctx.shadowOffsetY = 3;
    ctx.fillStyle = colors.surface;
    roundedRectPath(ctx, node.x, node.y, TREE_NODE_WIDTH, TREE_NODE_HEIGHT, 14);
    ctx.fill();
    ctx.restore();

    ctx.strokeStyle = colors.line;
    ctx.lineWidth = 1;
    roundedRectPath(ctx, node.x, node.y, TREE_NODE_WIDTH, TREE_NODE_HEIGHT, 14);
    ctx.stroke();

    const avatarX = node.x + AVATAR_INSET;
    const avatarY = node.y + (TREE_NODE_HEIGHT - AVATAR_SIZE) / 2;
    const photo = photos.get(member.id);
    if (photo) {
      ctx.save();
      roundedRectPath(ctx, avatarX, avatarY, AVATAR_SIZE, AVATAR_SIZE, 12);
      ctx.clip();
      drawImageCover(ctx, photo, avatarX, avatarY, AVATAR_SIZE);
      ctx.restore();
      ctx.strokeStyle = colors.line;
      ctx.lineWidth = 1;
      roundedRectPath(ctx, avatarX, avatarY, AVATAR_SIZE, AVATAR_SIZE, 12);
      ctx.stroke();
    } else {
      const palette = avatarPalette[node.depth % avatarPalette.length] ?? avatarPalette[0]!;
      ctx.fillStyle = palette[0];
      roundedRectPath(ctx, avatarX, avatarY, AVATAR_SIZE, AVATAR_SIZE, 12);
      ctx.fill();
      ctx.fillStyle = palette[1];
      ctx.font = `800 12px ${fontFamily}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(initialsForName(member.fullName), avatarX + AVATAR_SIZE / 2, avatarY + AVATAR_SIZE / 2 + 1);
    }

    const textX = node.x + 60;
    const textWidth = TREE_NODE_WIDTH - 60 - 10;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = colors.ink;
    ctx.font = `700 11px ${fontFamily}`;
    const lines = wrapLines(ctx, member.fullName, textWidth, 2);
    lines.forEach((line, index) => {
      ctx.fillText(line, textX, node.y + 28 + index * 13);
    });

    const detail = member.nakshatra
      ? member.nakshatra
      : member.dateOfBirth
        ? formatIsoDate(member.dateOfBirth, { day: 'numeric', month: 'short', year: 'numeric' })
        : 'Family member';
    ctx.fillStyle = colors.muted;
    ctx.font = `600 9.5px ${fontFamily}`;
    ctx.fillText(
      ellipsizeText(ctx, detail, textWidth),
      textX,
      node.y + 28 + lines.length * 13 + 1,
    );
  }
  ctx.restore();

  // Footer legend and export date
  const footerTop = height - FOOTER_HEIGHT;
  ctx.strokeStyle = colors.line;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(24, footerTop);
  ctx.lineTo(width - 24, footerTop);
  ctx.stroke();

  const legendY = footerTop + 23;
  ctx.font = `700 10px ${fontFamily}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  let legendX = 24;
  const drawLegend = (label: string, color: string, dashed: boolean, dot: boolean) => {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = 2;
    ctx.globalAlpha = 0.75;
    ctx.setLineDash(dashed ? [4, 4] : []);
    ctx.beginPath();
    ctx.moveTo(legendX, legendY);
    ctx.lineTo(legendX + 18, legendY);
    ctx.stroke();
    if (dot) {
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.arc(legendX + 9, legendY, 3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    ctx.fillStyle = colors.muted;
    ctx.fillText(label, legendX + 24, legendY + 0.5);
    legendX += 24 + ctx.measureText(label).width + 18;
  };
  drawLegend('Parent / child', colors.brand, false, false);
  drawLegend('Spouse', colors.accent, false, true);
  drawLegend('Grandparent', colors.brand, true, false);

  const exportedOn = new Intl.DateTimeFormat(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date());
  ctx.fillStyle = colors.muted;
  ctx.textAlign = 'right';
  ctx.fillText(`Exported ${exportedOn}`, width - 24, legendY + 0.5);

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('Your browser could not create the family tree image.');
  downloadBlob(blob, treeExportFileName(familyName));
}
