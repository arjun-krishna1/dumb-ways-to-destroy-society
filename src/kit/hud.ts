/**
 * HUD: the verb pill (top left), do-over tokens (top right) and the fuse timer that burns
 * along the bottom. Microgames don't draw the HUD; the run scene does. Keep gameplay out of
 * the top 96 px and bottom 64 px (see HUD_SAFE).
 */
import { hashNoise } from '../engine/rng';
import { H, W } from '../engine/stage';
import { C } from './palette';
import { paperRect, paperShape, circlePoints, type G } from './paper';
import { text, font } from './text';

export const HUD_SAFE = { top: 96, bottom: H - 64 } as const;

export function drawVerbPill(g: G, verb: string, o: { x?: number; y?: number; pop?: number } = {}): void {
  const x = o.x ?? 26, y = o.y ?? 22;
  const pop = o.pop ?? 1;
  if (pop <= 0) return;
  g.save();
  g.font = font(40, 800);
  const w = g.measureText(verb).width + 52;
  const h = 62;
  g.translate(x + w / 2, y + h / 2);
  g.rotate(-0.025);
  g.scale(pop, pop);
  paperRect(g, -w / 2, -h / 2, w, h, { fill: C.navy, radius: h / 2, outline: null, lift: 6, grain: true, sheen: false, seed: 41 });
  text(g, verb, 0, 3, { size: 40, colour: C.white });
  g.restore();
}

export type TokenState = 'full' | 'spent' | 'removed';

/** Do-over tokens, right-aligned. `removing` (0..1 per token) animates the Act 3 removal. */
export function drawTokens(g: G, states: TokenState[], o: { right?: number; y?: number; t?: number; removing?: number[]; label?: string; dash?: string } = {}): void {
  const right = o.right ?? W - 32;
  const y = o.y ?? 53;
  const r = 22, gap = 58;
  const n = states.length;
  for (let i = 0; i < n; i++) {
    const cx = right - r - (n - 1 - i) * gap;
    const st = states[i];
    const rm = o.removing?.[i] ?? 0;
    g.save();
    g.translate(cx, y);
    if (st === 'removed' || rm >= 1) {
      g.setLineDash([6, 6]);
      g.strokeStyle = o.dash ?? 'rgba(27,33,64,0.55)';
      g.lineWidth = 3;
      g.beginPath();
      g.arc(0, 0, r, 0, Math.PI * 2);
      g.stroke();
      g.restore();
      continue;
    }
    if (rm > 0) {
      const k = 1 - rm;
      g.scale(k * (1 + Math.sin(rm * Math.PI) * 0.3), k * (1 + Math.sin(rm * Math.PI) * 0.3));
      g.rotate(rm * 2);
    }
    const full = st === 'full';
    paperShape(g, circlePoints(0, 0, r, r, 9), {
      fill: full ? C.yellow : C.offWhite, lineWidth: 3.5, lift: full ? 5 : 2, seed: 60 + i, alpha: full ? 1 : 0.6,
    });
    // little "do-over" arrow
    g.strokeStyle = full ? C.navy : 'rgba(27,33,64,0.35)';
    g.lineWidth = 3.2;
    g.lineCap = 'round';
    g.beginPath();
    g.arc(0, 1, r * 0.45, -Math.PI * 0.85, Math.PI * 0.6);
    g.stroke();
    const ax = Math.cos(-Math.PI * 0.85) * r * 0.45, ay = 1 + Math.sin(-Math.PI * 0.85) * r * 0.45;
    g.beginPath();
    g.moveTo(ax - 1, ay - 7);
    g.lineTo(ax, ay);
    g.lineTo(ax + 7, ay - 1);
    g.stroke();
    g.restore();
  }
  if (o.label) {
    const lx = right - r * 2 - (n - 1) * gap - 22;
    text(g, o.label, lx, y + 3, { size: 34, align: 'right', colour: C.navy });
  }
}

/**
 * The fuse: a braided rope burning right-to-left. `remaining` is 1 at the start and 0 when time
 * is up. While `burning`, a spark sputters at the end; in the last quarter it flares red.
 */
export function drawFuse(g: G, remaining: number, o: { t?: number; burning?: boolean; y?: number; alpha?: number } = {}): void {
  const t = o.t ?? 0;
  const y = o.y ?? H - 30;
  const x0 = 54, x1 = W - 54;
  const rem = Math.max(0, Math.min(1, remaining));
  const bx = x0 + (x1 - x0) * rem;
  const urgent = rem < 0.25 && o.burning !== false;
  g.save();
  if (o.alpha !== undefined) g.globalAlpha *= o.alpha;
  // ash where it has burnt
  g.strokeStyle = 'rgba(27,33,64,0.25)';
  g.lineWidth = 4;
  g.setLineDash([6, 10]);
  g.beginPath();
  g.moveTo(bx + 10, y + 3);
  g.lineTo(x1, y + 3);
  g.stroke();
  g.setLineDash([]);
  // knot / anchor at the left
  paperShape(g, circlePoints(x0 - 10, y, 13, 13, 8), { fill: C.cardboard, lineWidth: 3.5, lift: 4, seed: 77 });
  if (bx > x0) {
    const pulse = urgent ? 0.5 + 0.5 * Math.sin(t * 22) : 0;
    g.lineCap = 'round';
    g.strokeStyle = C.navy;
    g.lineWidth = 17;
    g.beginPath();
    g.moveTo(x0, y);
    g.lineTo(bx, y);
    g.stroke();
    g.strokeStyle = urgent ? mixRed(pulse) : '#EAD6A6';
    g.lineWidth = 11;
    g.stroke();
    // braid
    g.save();
    g.beginPath();
    g.rect(x0, y - 6, bx - x0, 12);
    g.clip();
    g.strokeStyle = 'rgba(27,33,64,0.28)';
    g.lineWidth = 2;
    for (let x = x0 - 10; x < bx + 10; x += 11) {
      g.beginPath();
      g.moveTo(x, y + 6);
      g.lineTo(x + 7, y - 6);
      g.stroke();
    }
    g.restore();
    // charred tip
    g.fillStyle = '#4A3A30';
    g.beginPath();
    g.arc(bx, y, 6, 0, Math.PI * 2);
    g.fill();
  }
  if (o.burning !== false && rem > 0) drawSpark(g, bx, y, t, urgent);
  g.restore();
}

function mixRed(k: number): string {
  const a = [234, 214, 166], b = [247, 156, 140];
  return `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * k)).join(',')})`;
}

function drawSpark(g: G, x: number, y: number, t: number, urgent: boolean): void {
  const s = urgent ? 1.5 : 1;
  const frame = Math.floor(t * 30);
  const glow = g.createRadialGradient(x, y, 2, x, y, 40 * s);
  glow.addColorStop(0, 'rgba(255,213,102,0.9)');
  glow.addColorStop(0.4, urgent ? 'rgba(216,64,47,0.35)' : 'rgba(242,185,59,0.35)');
  glow.addColorStop(1, 'rgba(255,213,102,0)');
  g.fillStyle = glow;
  g.beginPath();
  g.arc(x, y, 40 * s, 0, Math.PI * 2);
  g.fill();
  g.lineCap = 'round';
  for (let i = 0; i < 7; i++) {
    const a = hashNoise(frame, i) * Math.PI * 2;
    const l = (8 + hashNoise(frame, i + 20) * 18) * s;
    g.strokeStyle = i % 2 ? C.yellow : urgent ? C.red : C.yellowDeep;
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(x + Math.cos(a) * 6, y + Math.sin(a) * 6);
    g.lineTo(x + Math.cos(a) * (6 + l), y + Math.sin(a) * (6 + l));
    g.stroke();
  }
  g.fillStyle = C.white;
  g.beginPath();
  g.arc(x, y, 5 * s, 0, Math.PI * 2);
  g.fill();
}

export interface HudState {
  verb: string;
  verbPop?: number;
  tokens: TokenState[];
  removing?: number[];
  remaining: number;
  burning: boolean;
  t: number;
  label?: string;
  fuseAlpha?: number;
}

export function drawHud(g: G, s: HudState): void {
  drawVerbPill(g, s.verb, { pop: s.verbPop });
  drawTokens(g, s.tokens, { t: s.t, removing: s.removing, label: s.label });
  drawFuse(g, s.remaining, { t: s.t, burning: s.burning, alpha: s.fuseAlpha });
}
