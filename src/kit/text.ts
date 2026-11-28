import { C, FONT_BODY, FONT_DISPLAY } from './palette';
import type { G } from './paper';

export type Family = 'display' | 'body';

export function font(size: number, weight: number | string = 800, family: Family = 'display'): string {
  return `${weight} ${Math.round(size)}px ${family === 'display' ? FONT_DISPLAY : FONT_BODY}`;
}

export interface TextOptions {
  size?: number;
  weight?: number | string;
  family?: Family;
  colour?: string;
  align?: CanvasTextAlign;
  baseline?: CanvasTextBaseline;
  /** Paper-cut outline behind the glyphs (colour) */
  outline?: string;
  outlineWidth?: number;
  /** Shrink to fit this width. */
  maxWidth?: number;
  rotate?: number;
  alpha?: number;
  /** Drop shadow offset for display lettering. */
  shadow?: number;
  letterSpacing?: number;
}

/** Draw a single line of text. Returns the drawn width. */
export function text(g: G, str: string, x: number, y: number, o: TextOptions = {}): number {
  let size = o.size ?? 32;
  const family = o.family ?? 'display';
  const weight = o.weight ?? (family === 'display' ? 800 : 600);
  g.save();
  g.font = font(size, weight, family);
  if (o.letterSpacing !== undefined && 'letterSpacing' in g) (g as unknown as { letterSpacing: string }).letterSpacing = `${o.letterSpacing}px`;
  if (o.maxWidth) {
    const w = g.measureText(str).width;
    if (w > o.maxWidth) {
      size = Math.max(8, size * (o.maxWidth / w));
      g.font = font(size, weight, family);
    }
  }
  g.textAlign = o.align ?? 'center';
  g.textBaseline = o.baseline ?? 'middle';
  if (o.alpha !== undefined) g.globalAlpha *= o.alpha;
  g.translate(x, y);
  if (o.rotate) g.rotate(o.rotate);
  if (o.shadow) {
    g.fillStyle = 'rgba(27,33,64,0.22)';
    g.fillText(str, o.shadow * 0.5, o.shadow);
  }
  if (o.outline) {
    g.strokeStyle = o.outline;
    g.lineWidth = o.outlineWidth ?? Math.max(4, size * 0.18);
    g.lineJoin = 'round';
    g.strokeText(str, 0, 0);
  }
  g.fillStyle = o.colour ?? C.navy;
  g.fillText(str, 0, 0);
  const w = g.measureText(str).width;
  g.restore();
  return w;
}

/** Word-wrap into lines no wider than maxWidth (font must be set or passed). */
export function wrap(g: G, str: string, maxWidth: number, f?: string): string[] {
  g.save();
  if (f) g.font = f;
  const words = str.split(/\s+/);
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    const test = line ? line + ' ' + w : w;
    if (g.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = w;
    } else line = test;
  }
  if (line) lines.push(line);
  g.restore();
  return lines;
}

/** Wrapped paragraph; returns total height used. */
export function paragraph(
  g: G, str: string, x: number, y: number, maxWidth: number,
  o: TextOptions & { lineHeight?: number } = {},
): number {
  const size = o.size ?? 24;
  const family = o.family ?? 'body';
  const weight = o.weight ?? (family === 'display' ? 800 : 600);
  const lines = wrap(g, str, maxWidth, font(size, weight, family));
  const lh = o.lineHeight ?? size * 1.3;
  lines.forEach((l, i) => text(g, l, x, y + i * lh, { ...o, size, family, weight, baseline: o.baseline ?? 'top' }));
  return lines.length * lh;
}
