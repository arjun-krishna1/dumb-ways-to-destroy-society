/**
 * Draw an art-pipeline sprite by id. Returns false when the sprite is missing so the caller
 * can draw its code fallback:
 *
 *   if (!drawSprite(g, 'prop-coffee-cup', x, y)) drawCupInCode(g, x, y);
 *
 * Nominal size is width/2 × height/2 stage units (the pipeline renders at 2x). The sprite's
 * manifest anchor is placed at (x, y) unless `anchor` overrides it.
 */
import { sprites } from '../engine/assets';
import type { G } from './paper';

export interface SpriteDraw {
  /** Multiplier on the nominal size (default 1). Ignored if w or h is given. */
  scale?: number;
  /** Target width in stage px (height follows aspect unless h is also given). */
  w?: number;
  h?: number;
  rotate?: number;
  alpha?: number;
  flipX?: boolean;
  anchor?: [number, number];
  /** Extra squash (1 = none, >1 taller), volume preserving, about the anchor. */
  squash?: number;
}

export function hasSprite(id: string): boolean {
  return !!sprites.get(id);
}

export function drawSprite(g: G, id: string, x: number, y: number, o: SpriteDraw = {}): boolean {
  const s = sprites.get(id);
  if (!s) return false;
  let w: number, h: number;
  if (o.w !== undefined && o.h !== undefined) { w = o.w; h = o.h; }
  else if (o.w !== undefined) { w = o.w; h = (o.w * s.h) / s.w; }
  else if (o.h !== undefined) { h = o.h; w = (o.h * s.w) / s.h; }
  else { w = (s.w / 2) * (o.scale ?? 1); h = (s.h / 2) * (o.scale ?? 1); }
  const [ax, ay] = o.anchor ?? [s.ax, s.ay];
  g.save();
  g.translate(x, y);
  if (o.rotate) g.rotate(o.rotate);
  if (o.squash && o.squash !== 1) g.scale(1 / Math.sqrt(o.squash), o.squash);
  if (o.flipX) g.scale(-1, 1);
  if (o.alpha !== undefined) g.globalAlpha *= o.alpha;
  g.drawImage(s.img, -w * ax, -h * ay, w, h);
  g.restore();
  return true;
}

/** Nominal stage size of a sprite (width/2 × height/2), or null when missing. */
export function spriteSize(id: string): { w: number; h: number } | null {
  const s = sprites.get(id);
  return s ? { w: s.w / 2, h: s.h / 2 } : null;
}
