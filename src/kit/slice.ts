/**
 * Horizontal 3-slice for sprites that need to stretch along x without distorting their ends
 * (e.g. `prop-conveyor`): left cap, a middle band repeated as many times as needed, right cap.
 * Not exported from the kit index (added alongside it so existing kit files stay untouched):
 *
 *   import { drawSpriteHSlice } from '../kit/slice';
 *   if (!drawSpriteHSlice(g, 'prop-conveyor', 100, 400, 1000, 90, [0.27, 0.5])) drawBeltInCode(...)
 */
import { sprites } from '../engine/assets';
import type { G } from './paper';

/**
 * Draw sprite `id` with its top-left at (x, y), `w` wide and `h` tall. `band` gives the
 * repeating middle band as fractions of the source width [from, to]. The caps are symmetric:
 * the left cap is source [0, from] and the right cap is source [1 - from, 1].
 * `offset` (px, stage space) scrolls the repeated band.
 * Returns false when the sprite is missing so the caller can draw a fallback.
 */
export function drawSpriteHSlice(g: G, id: string, x: number, y: number, w: number, h: number, band: [number, number], offset = 0): boolean {
  const s = sprites.get(id);
  if (!s) return false;
  const sw = s.img.naturalWidth || s.w, sh = s.img.naturalHeight || s.h;
  const k = h / sh; // stage px per source px
  const capL = band[0] * sw, bandW = (band[1] - band[0]) * sw, capR = band[0] * sw;
  const dCapL = capL * k, dCapR = capR * k, dBand = bandW * k;
  const inner = Math.max(0, w - dCapL - dCapR);
  g.save();
  // middle band, clipped so a partial repeat never pokes out
  g.save();
  g.beginPath();
  g.rect(x + dCapL - 1, y, inner + 2, h);
  g.clip();
  const off = ((offset % dBand) + dBand) % dBand;
  for (let bx = x + dCapL - dBand + off; bx < x + dCapL + inner; bx += dBand) {
    g.drawImage(s.img, band[0] * sw, 0, bandW, sh, bx, y, dBand + 0.5, h);
  }
  g.restore();
  g.drawImage(s.img, 0, 0, capL, sh, x, y, dCapL, h);
  g.drawImage(s.img, sw - capR, 0, capR, sh, x + w - dCapR, y, dCapR, h);
  g.restore();
  return true;
}
