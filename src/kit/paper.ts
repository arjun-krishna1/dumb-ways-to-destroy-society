/**
 * Cut-paper primitives: slightly wobbly hand-cut edges, matte grain, top-lit shading and soft
 * contact shadows. Everything else in the kit is built from these.
 */
import { hashNoise } from '../engine/rng';
import { C } from './palette';

export type G = CanvasRenderingContext2D;
export interface Pt { x: number; y: number }

// ---------------------------------------------------------------- grain

const grainCache = new WeakMap<G, CanvasPattern | null>();

function makeGrainCanvas(): HTMLCanvasElement | OffscreenCanvas | null {
  const size = 160;
  let cv: HTMLCanvasElement | OffscreenCanvas;
  if (typeof OffscreenCanvas !== 'undefined') cv = new OffscreenCanvas(size, size);
  else if (typeof document !== 'undefined') {
    cv = document.createElement('canvas');
    cv.width = cv.height = size;
  } else return null;
  const g = cv.getContext('2d') as CanvasRenderingContext2D | null;
  if (!g) return null;
  let s = 7;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 1400; i++) {
    const dark = rnd() < 0.5;
    g.fillStyle = dark ? `rgba(27,33,64,${0.025 + rnd() * 0.05})` : `rgba(255,255,255,${0.1 + rnd() * 0.16})`;
    const w = 1 + rnd() * 2.2;
    g.fillRect(rnd() * size, rnd() * size, w, w * (0.5 + rnd()));
  }
  // a few paper fibres
  g.lineWidth = 0.8;
  for (let i = 0; i < 60; i++) {
    g.strokeStyle = rnd() < 0.5 ? 'rgba(27,33,64,0.07)' : 'rgba(255,255,255,0.25)';
    const x = rnd() * size, y = rnd() * size, a = rnd() * Math.PI, l = 3 + rnd() * 8;
    g.beginPath();
    g.moveTo(x, y);
    g.quadraticCurveTo(x + Math.cos(a) * l * 0.5 + 1, y + Math.sin(a) * l * 0.5 - 1, x + Math.cos(a) * l, y + Math.sin(a) * l);
    g.stroke();
  }
  return cv;
}

let grainCanvas: HTMLCanvasElement | OffscreenCanvas | null | undefined;

export function grainPattern(g: G): CanvasPattern | null {
  if (grainCache.has(g)) return grainCache.get(g) ?? null;
  if (grainCanvas === undefined) grainCanvas = makeGrainCanvas();
  const p = grainCanvas ? g.createPattern(grainCanvas as CanvasImageSource, 'repeat') : null;
  grainCache.set(g, p);
  return p;
}

// ---------------------------------------------------------------- wobbly paths

/** Points around a rounded rectangle, roughly every `step` px. */
export function roundRectPoints(x: number, y: number, w: number, h: number, r: number, step = 26): Pt[] {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  const pts: Pt[] = [];
  const edge = (x0: number, y0: number, x1: number, y1: number) => {
    const n = Math.max(1, Math.round(Math.hypot(x1 - x0, y1 - y0) / step));
    for (let i = 0; i < n; i++) pts.push({ x: x0 + ((x1 - x0) * i) / n, y: y0 + ((y1 - y0) * i) / n });
  };
  const arc = (cx: number, cy: number, a0: number) => {
    if (r < 1) return;
    const n = Math.max(2, Math.round((r * Math.PI) / 2 / (step * 0.6)));
    for (let i = 0; i < n; i++) {
      const a = a0 + (i / n) * (Math.PI / 2);
      pts.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r });
    }
  };
  edge(x + r, y, x + w - r, y);
  arc(x + w - r, y + r, -Math.PI / 2);
  edge(x + w, y + r, x + w, y + h - r);
  arc(x + w - r, y + h - r, 0);
  edge(x + w - r, y + h, x + r, y + h);
  arc(x + r, y + h - r, Math.PI / 2);
  edge(x, y + h - r, x, y + r);
  arc(x + r, y + r, Math.PI);
  return pts;
}

export function circlePoints(cx: number, cy: number, rx: number, ry = rx, step = 22): Pt[] {
  const n = Math.max(10, Math.round((Math.PI * (rx + ry)) / step));
  const pts: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    pts.push({ x: cx + Math.cos(a) * rx, y: cy + Math.sin(a) * ry });
  }
  return pts;
}

/** Subdivide a polygon's straight edges so it can wobble. */
export function polyPoints(pts: Pt[], step = 26): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    const n = Math.max(1, Math.round(Math.hypot(b.x - a.x, b.y - a.y) / step));
    for (let k = 0; k < n; k++) out.push({ x: a.x + ((b.x - a.x) * k) / n, y: a.y + ((b.y - a.y) * k) / n });
  }
  return out;
}

/**
 * Trace a closed, smoothed path through `pts`, nudging each point by stable noise so the edge
 * looks hand-cut. `seed` keeps the wobble fixed for a given shape; `amp` is in px.
 */
export function tracePaper(g: G, pts: Pt[], seed: number, amp = 1.6): void {
  const n = pts.length;
  if (n < 3) return;
  const j = (i: number): Pt => {
    const p = pts[((i % n) + n) % n];
    const k = ((i % n) + n) % n;
    return { x: p.x + (hashNoise(seed, k * 2) - 0.5) * 2 * amp, y: p.y + (hashNoise(seed, k * 2 + 1) - 0.5) * 2 * amp };
  };
  g.beginPath();
  const p0 = j(0), p1 = j(1);
  g.moveTo((p0.x + p1.x) / 2, (p0.y + p1.y) / 2);
  for (let i = 1; i <= n; i++) {
    const a = j(i), b = j(i + 1);
    g.quadraticCurveTo(a.x, a.y, (a.x + b.x) / 2, (a.y + b.y) / 2);
  }
  g.closePath();
}

// ---------------------------------------------------------------- shading

export interface PaperStyle {
  fill: string;
  /** Outline colour (default navy) or null for none. */
  outline?: string | null;
  lineWidth?: number;
  /** Drop shadow strength 0..1 (default 1). The cut-paper "lifted off the desk" look. */
  shadow?: number;
  /** Shadow offset in px (default 6). Bigger = higher off the table. */
  lift?: number;
  grain?: boolean;
  /** Top-lit sheen (default true). */
  sheen?: boolean;
  seed?: number;
  wobble?: number;
  alpha?: number;
}

/** Fill the current path as matte paper (grain + sheen). Assumes the path is already traced. */
export function shadePaper(g: G, fill: string, bounds: { x: number; y: number; w: number; h: number }, grain = true, sheen = true): void {
  g.fillStyle = fill;
  g.fill();
  if (sheen) {
    const gr = g.createLinearGradient(bounds.x, bounds.y, bounds.x + bounds.w * 0.4, bounds.y + bounds.h);
    gr.addColorStop(0, 'rgba(255,255,255,0.22)');
    gr.addColorStop(0.45, 'rgba(255,255,255,0)');
    gr.addColorStop(1, 'rgba(27,33,64,0.08)');
    g.fillStyle = gr;
    g.fill();
  }
  if (grain) {
    const p = grainPattern(g);
    if (p) {
      g.fillStyle = p;
      g.fill();
    }
  }
}

function boundsOf(pts: Pt[]) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of pts) {
    if (p.x < x0) x0 = p.x;
    if (p.y < y0) y0 = p.y;
    if (p.x > x1) x1 = p.x;
    if (p.y > y1) y1 = p.y;
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** Draw a paper shape from points: soft shadow, body, grain, sheen, wobbly navy outline. */
export function paperShape(g: G, pts: Pt[], s: PaperStyle): void {
  const seed = s.seed ?? 1;
  const amp = s.wobble ?? 1.4;
  const shadow = s.shadow ?? 1;
  const lift = s.lift ?? 6;
  g.save();
  if (s.alpha !== undefined) g.globalAlpha *= s.alpha;
  if (shadow > 0) {
    // two offset passes fake a soft contact shadow without an expensive blur
    g.save();
    g.translate(lift * 0.35, lift * 0.75);
    tracePaper(g, pts, seed, amp);
    g.fillStyle = `rgba(27,33,64,${0.1 * shadow})`;
    g.fill();
    g.translate(lift * 0.3, lift * 0.55);
    tracePaper(g, pts, seed, amp);
    g.fillStyle = `rgba(27,33,64,${0.07 * shadow})`;
    g.fill();
    g.restore();
  }
  tracePaper(g, pts, seed, amp);
  shadePaper(g, s.fill, boundsOf(pts), s.grain ?? true, s.sheen ?? true);
  if (s.outline !== null) {
    g.strokeStyle = s.outline ?? C.navy;
    g.lineWidth = s.lineWidth ?? 4;
    g.lineJoin = 'round';
    g.stroke();
  }
  g.restore();
}

export function paperRect(g: G, x: number, y: number, w: number, h: number, s: PaperStyle & { radius?: number }): void {
  paperShape(g, roundRectPoints(x, y, w, h, s.radius ?? 8), { seed: hashSeed(x, y, w), ...s });
}

export function paperCircle(g: G, cx: number, cy: number, r: number, s: PaperStyle): void {
  paperShape(g, circlePoints(cx, cy, r, r), { seed: hashSeed(cx, cy, r), wobble: Math.min(1.4, r * 0.05), ...s });
}

export function paperEllipse(g: G, cx: number, cy: number, rx: number, ry: number, s: PaperStyle): void {
  paperShape(g, circlePoints(cx, cy, rx, ry), { seed: hashSeed(cx, cy, rx), ...s });
}

export function paperPoly(g: G, pts: Pt[], s: PaperStyle): void {
  paperShape(g, polyPoints(pts), { seed: hashSeed(pts[0]?.x ?? 0, pts[0]?.y ?? 0, pts.length), ...s });
}

/** Stable seed from a shape's geometry, so wobble doesn't change frame to frame. */
export function hashSeed(a: number, b: number, c: number): number {
  return (Math.round(a) * 73856093) ^ (Math.round(b) * 19349663) ^ (Math.round(c) * 83492791);
}

/** Soft elliptical contact shadow on the table. */
export function contactShadow(g: G, x: number, y: number, rx: number, strength = 1): void {
  if (rx <= 0 || strength <= 0) return;
  const ry = rx * 0.22;
  g.save();
  g.translate(x, y);
  g.scale(1, ry / rx);
  const gr = g.createRadialGradient(0, 0, 0, 0, 0, rx);
  gr.addColorStop(0, `rgba(27,33,64,${0.26 * strength})`);
  gr.addColorStop(0.6, `rgba(27,33,64,${0.14 * strength})`);
  gr.addColorStop(1, 'rgba(27,33,64,0)');
  g.fillStyle = gr;
  g.beginPath();
  g.arc(0, 0, rx, 0, Math.PI * 2);
  g.fill();
  g.restore();
}

/** A pencil line (limbs, antennae): navy, round caps, with a tiny wobble. */
export function pencilLine(g: G, pts: Pt[], width = 4, colour: string = C.navy): void {
  if (pts.length < 2) return;
  g.save();
  g.strokeStyle = colour;
  g.lineWidth = width;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(pts[0].x, pts[0].y);
  if (pts.length === 2) g.lineTo(pts[1].x, pts[1].y);
  else {
    for (let i = 1; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      g.quadraticCurveTo(a.x, a.y, i === pts.length - 2 ? b.x : (a.x + b.x) / 2, i === pts.length - 2 ? b.y : (a.y + b.y) / 2);
    }
  }
  g.stroke();
  g.restore();
}

/** Curved limb from a to b, bending perpendicular by `bend` px. */
export function limb(g: G, a: Pt, b: Pt, bend: number, width = 4, colour: string = C.navy): void {
  const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
  const dx = b.x - a.x, dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const cx = mx + (-dy / len) * bend, cy = my + (dx / len) * bend;
  g.save();
  g.strokeStyle = colour;
  g.lineWidth = width;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(a.x, a.y);
  g.quadraticCurveTo(cx, cy, b.x, b.y);
  g.stroke();
  g.restore();
}
