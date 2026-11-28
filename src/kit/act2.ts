/**
 * Small drawing helpers shared by the Act 2 microgames (testday, alarmlock, swisscheese,
 * rubberstamp, copypaste). Not exported from the kit index so the other kit files stay untouched:
 *
 *   import { backing, propHalo, ottoRadius } from '../kit/act2';
 *
 * Figure/ground rules from the visual review: interactive props get a soft paper-white halo or
 * backing and a contact shadow so they separate from the act wall in all three act colours
 * (mint, yellow, coral), and anything the player must read is at least MIN_TEXT logical px.
 */
import { C } from './palette';
import type { G } from './paper';

/** Smallest text a player must read, in logical px (≈ 12 px on a landscape phone). */
export const MIN_TEXT = 22;
/** Smallest hit area in logical px (smaller dimension). */
export const MIN_TARGET = 84;

/**
 * A soft paper-white panel with a feathered edge, behind a play area. It calms the busy act
 * backdrop and lifts props off a wall of the same colour.
 */
export function backing(g: G, x: number, y: number, w: number, h: number, o: { alpha?: number; radius?: number; feather?: number; colour?: string } = {}): void {
  const a = o.alpha ?? 0.55;
  const r = o.radius ?? 36;
  const f = o.feather ?? 26;
  const col = o.colour ?? '255,250,236';
  g.save();
  // feather: a few widening, fainter rounded rects
  const steps = 4;
  for (let i = steps; i >= 1; i--) {
    const e = (f * i) / steps;
    g.fillStyle = `rgba(${col},${(a * 0.22).toFixed(3)})`;
    g.beginPath();
    g.roundRect(x - e, y - e, w + e * 2, h + e * 2, r + e);
    g.fill();
  }
  g.fillStyle = `rgba(${col},${(a * 0.6).toFixed(3)})`;
  g.beginPath();
  g.roundRect(x, y, w, h, r);
  g.fill();
  g.restore();
}

/** A soft paper-white glow behind one prop (elliptical, radial falloff). */
export function propHalo(g: G, x: number, y: number, rx: number, ry = rx, alpha = 0.8): void {
  g.save();
  g.translate(x, y);
  g.scale(1, ry / rx);
  const gr = g.createRadialGradient(0, 0, rx * 0.2, 0, 0, rx);
  gr.addColorStop(0, `rgba(255,252,240,${alpha})`);
  gr.addColorStop(0.62, `rgba(255,252,240,${alpha * 0.75})`);
  gr.addColorStop(1, 'rgba(255,252,240,0)');
  g.fillStyle = gr;
  g.beginPath();
  g.arc(0, 0, rx, 0, Math.PI * 2);
  g.fill();
  g.restore();
}

/** Otto's radius for the capability meter: v1 desk toy, v2 person-sized, v3 does not fit. */
export function ottoRadius(version: 1 | 2 | 3, sizes: readonly [number, number, number]): number {
  return sizes[version - 1];
}

/** A big tick in a solid disc ("blocked", "OK"): a shape cue, never colour alone. */
export function tickBadge(g: G, x: number, y: number, r: number, fill: string = C.green): void {
  g.save();
  g.fillStyle = fill;
  g.strokeStyle = C.navy;
  g.lineWidth = Math.max(3, r * 0.16);
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fill();
  g.stroke();
  g.strokeStyle = C.white;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.lineWidth = Math.max(4, r * 0.26);
  g.beginPath();
  g.moveTo(x - r * 0.45, y + r * 0.02);
  g.lineTo(x - r * 0.1, y + r * 0.36);
  g.lineTo(x + r * 0.48, y - r * 0.34);
  g.stroke();
  g.restore();
}

/** A bold cross in a disc ("no", "wrong"): the partner of tickBadge. */
export function crossBadge(g: G, x: number, y: number, r: number, fill: string = C.red): void {
  g.save();
  g.fillStyle = fill;
  g.strokeStyle = C.navy;
  g.lineWidth = Math.max(3, r * 0.16);
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fill();
  g.stroke();
  g.strokeStyle = C.white;
  g.lineCap = 'round';
  g.lineWidth = Math.max(4, r * 0.26);
  const k = r * 0.38;
  g.beginPath();
  g.moveTo(x - k, y - k);
  g.lineTo(x + k, y + k);
  g.moveTo(x + k, y - k);
  g.lineTo(x - k, y + k);
  g.stroke();
  g.restore();
}

/** A pressing finger for hints. `press` 0 = hovering, 1 = pressed down. */
export function finger(g: G, x: number, y: number, press: number, alpha = 0.95): void {
  g.save();
  g.globalAlpha *= alpha;
  g.translate(x, y);
  if (press > 0.5) {
    g.strokeStyle = 'rgba(255,255,255,0.95)';
    g.lineWidth = 5;
    g.beginPath();
    g.arc(0, 0, 24 + press * 8, 0, Math.PI * 2);
    g.stroke();
    g.strokeStyle = 'rgba(27,33,64,0.5)';
    g.lineWidth = 2;
    g.stroke();
  }
  g.translate(10, 14 - press * 12);
  g.rotate(-0.35);
  g.fillStyle = C.white;
  g.strokeStyle = C.navy;
  g.lineWidth = 4;
  g.lineJoin = 'round';
  g.beginPath();
  g.roundRect(-10, -8, 20, 46, 10);
  g.fill();
  g.stroke();
  g.beginPath();
  g.roundRect(-18, 24, 44, 44, 15);
  g.fill();
  g.stroke();
  g.restore();
}
