/** Paper props: signs, cards, speech/thought bubbles, rubber stamps, tape and hint hands. */
import { hashNoise } from '../engine/rng';
import { C } from './palette';
import { circlePoints, hashSeed, paperRect, paperShape, tracePaper, type G, type PaperStyle, type Pt } from './paper';
import { font, paragraph, text, wrap } from './text';

export interface SignOptions {
  w?: number;
  h?: number;
  fill?: string;
  colour?: string;
  size?: number;
  rotate?: number;
  /** Draw a little post under the sign. */
  post?: boolean;
  family?: 'display' | 'body';
  alpha?: number;
  lift?: number;
}

/** A paper sign with one line of text, centred on (x, y). Returns its box. */
export function sign(g: G, x: number, y: number, label: string, o: SignOptions = {}) {
  const size = o.size ?? 30;
  g.save();
  g.font = font(size, 800, o.family ?? 'display');
  const w = o.w ?? Math.max(size * 3, g.measureText(label).width + size * 1.3);
  const h = o.h ?? size * 1.65;
  g.translate(x, y);
  if (o.rotate) g.rotate(o.rotate);
  if (o.alpha !== undefined) g.globalAlpha *= o.alpha;
  if (o.post) {
    paperRect(g, -6, h / 2 - 4, 12, h * 1.3, { fill: C.wood, lineWidth: 3, shadow: 0.6, radius: 3 });
  }
  paperRect(g, -w / 2, -h / 2, w, h, { fill: o.fill ?? C.white, radius: 10, lineWidth: 4, lift: o.lift ?? 6, seed: hashSeed(w, h, label.length) });
  text(g, label, 0, size * 0.06, { size, colour: o.colour ?? C.navy, family: o.family ?? 'display', maxWidth: w - size * 0.6 });
  g.restore();
  return { x: x - w / 2, y: y - h / 2, w, h };
}

export interface CardOptions extends PaperStyle {
  rotate?: number;
  radius?: number;
}

/** A plain paper card centred on (x, y). */
export function card(g: G, x: number, y: number, w: number, h: number, o: Partial<CardOptions> = {}): void {
  g.save();
  g.translate(x, y);
  if (o.rotate) g.rotate(o.rotate);
  paperRect(g, -w / 2, -h / 2, w, h, { fill: C.paper, radius: 12, lineWidth: 4, lift: 9, seed: hashSeed(w, h, 3), ...o });
  g.restore();
}

export interface BubbleOptions {
  /** Where the tail points (world). */
  tail?: Pt | null;
  thought?: boolean;
  fill?: string;
  /** 0..1 pop-in scale. */
  scale?: number;
  seed?: number;
}

/** Speech or thought bubble centred on (x, y). Draw your content inside afterwards. */
export function bubble(g: G, x: number, y: number, w: number, h: number, o: BubbleOptions = {}): void {
  const sc = o.scale ?? 1;
  if (sc <= 0.01) return;
  const fill = o.fill ?? C.white;
  const seed = o.seed ?? hashSeed(x, y, w);
  g.save();
  g.translate(x, y);
  g.scale(sc, sc);
  const tail = o.tail ? { x: (o.tail.x - x) / sc, y: (o.tail.y - y) / sc } : null;
  if (o.thought) {
    if (tail) {
      for (let i = 0; i < 3; i++) {
        const k = 0.55 + i * 0.17;
        const px = tail.x * k, py = tail.y * k;
        const rr = (h * 0.11) * (1 - i * 0.25);
        paperShape(g, circlePoints(px, py, rr, rr, 8), { fill, lineWidth: 3.5, lift: 3, seed: seed + i, wobble: 0.6 });
      }
    }
    // cloud = union of bumps: stroke every bump, then refill so inner strokes vanish
    const bumps: [number, number, number][] = [];
    const n = Math.max(7, Math.round((w + h) / 46));
    const br = (w + h) * 0.11;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const rr = br * (0.85 + hashNoise(seed, i) * 0.3);
      bumps.push([Math.cos(a) * (w * 0.5 - br * 0.55), Math.sin(a) * (h * 0.5 - br * 0.55), rr]);
    }
    bumps.push([0, 0, Math.min(w, h) * 0.45]);
    const all = (fn: () => void) => {
      for (const [bx, by, rr] of bumps) {
        g.beginPath();
        g.arc(bx, by, rr, 0, Math.PI * 2);
        fn();
      }
    };
    g.save();
    g.translate(3, 6);
    g.fillStyle = 'rgba(27,33,64,0.12)';
    all(() => g.fill());
    g.restore();
    g.strokeStyle = C.navy;
    g.lineWidth = 8;
    all(() => g.stroke());
    g.fillStyle = fill;
    all(() => g.fill());
  } else {
    const r = Math.min(h * 0.45, 30);
    const left = -w / 2, top = -h / 2;
    // body path with an integrated tail
    const pts: Pt[] = [];
    const steps = 6;
    const corner = (cx: number, cy: number, a0: number) => {
      for (let i = 0; i <= steps; i++) {
        const a = a0 + (i / steps) * (Math.PI / 2);
        pts.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r });
      }
    };
    corner(left + w - r, top + r, -Math.PI / 2);
    corner(left + w - r, top + h - r, 0);
    if (tail && tail.y > h / 2) {
      const bx = Math.max(left + r + 20, Math.min(left + w - r - 20, tail.x * 0.4));
      pts.push({ x: bx + 22, y: top + h }, { x: tail.x, y: tail.y }, { x: bx - 8, y: top + h });
    }
    corner(left + r, top + h - r, Math.PI / 2);
    if (tail && tail.x < left) pts.push({ x: left, y: 12 }, { x: tail.x, y: tail.y }, { x: left, y: -10 });
    corner(left + r, top + r, Math.PI);
    if (tail && tail.y < top) {
      const bx = Math.max(left + r + 20, Math.min(left + w - r - 20, tail.x * 0.4));
      pts.push({ x: bx - 14, y: top }, { x: tail.x, y: tail.y }, { x: bx + 14, y: top });
    }
    if (tail && tail.x > left + w && tail.y <= h / 2 && tail.y >= top) {
      // right-pointing tail: insert before the first corner by rebuilding
      pts.unshift({ x: left + w, y: -10 }, { x: tail.x, y: tail.y }, { x: left + w, y: 12 });
    }
    paperShape(g, pts, { fill, lineWidth: 4, lift: 6, seed, wobble: 0.8 });
  }
  g.restore();
}

/** Speech bubble with wrapped text. */
export function say(g: G, x: number, y: number, words: string, o: BubbleOptions & { maxWidth?: number; size?: number } = {}): void {
  const size = o.size ?? 30;
  const maxW = o.maxWidth ?? 360;
  const lines = wrap(g, words, maxW, font(size, 800));
  g.save();
  g.font = font(size, 800);
  const tw = Math.max(...lines.map((l) => g.measureText(l).width));
  g.restore();
  const w = tw + size * 1.4 + (o.thought ? size : 0);
  const h = lines.length * size * 1.1 + size * 0.9 + (o.thought ? size * 0.6 : 0);
  bubble(g, x, y, w, h, o);
  const sc = o.scale ?? 1;
  if (sc < 0.3) return;
  g.save();
  g.translate(x, y);
  g.scale(sc, sc);
  lines.forEach((l, i) => text(g, l, 0, (i - (lines.length - 1) / 2) * size * 1.1 + size * 0.05, { size }));
  g.restore();
}

export interface StampOptions {
  rotate?: number;
  colour?: string;
  /** 0..1 — scale-in progress for the slam animation (1 = landed). */
  slam?: number;
  size?: number;
  seed?: number;
  /** Second, smaller line under the main word. */
  sub?: string;
}

/** A rubber-stamp impression: inked double border, chunky letters, speckled gaps. */
export function stamp(g: G, x: number, y: number, label: string, o: StampOptions = {}): void {
  const size = o.size ?? 56;
  const colour = o.colour ?? C.red;
  const slam = o.slam ?? 1;
  if (slam <= 0) return;
  const k = slam < 1 ? 1 + (1 - slam) * 1.6 : 1;
  g.save();
  g.translate(x, y);
  g.rotate(o.rotate ?? -0.12);
  g.scale(k, k);
  g.globalAlpha *= Math.min(1, slam * 1.4);
  g.font = font(size, 800);
  const tw = g.measureText(label).width;
  let sw = 0;
  if (o.sub) {
    g.font = font(size * 0.36, 800);
    sw = g.measureText(o.sub).width;
  }
  const w = Math.max(tw, sw) + size * 0.9;
  const h = size * (o.sub ? 1.75 : 1.25);
  g.strokeStyle = colour;
  g.lineWidth = size * 0.09;
  g.beginPath();
  g.roundRect(-w / 2, -h / 2, w, h, size * 0.18);
  g.stroke();
  g.lineWidth = size * 0.035;
  g.beginPath();
  g.roundRect(-w / 2 + size * 0.13, -h / 2 + size * 0.13, w - size * 0.26, h - size * 0.26, size * 0.1);
  g.stroke();
  text(g, label, 0, o.sub ? -size * 0.2 : size * 0.04, { size, colour });
  if (o.sub) text(g, o.sub, 0, size * 0.48, { size: size * 0.36, colour, letterSpacing: 2 });
  // ink gaps: knock out small specks so it reads as a stamp, not a font
  g.globalCompositeOperation = 'destination-out';
  const seed = o.seed ?? label.length * 31;
  for (let i = 0; i < 70; i++) {
    const px = (hashNoise(seed, i) - 0.5) * w, py = (hashNoise(seed, i + 500) - 0.5) * h;
    const rr = 0.8 + hashNoise(seed, i + 900) * size * 0.045;
    g.globalAlpha = 0.5 + hashNoise(seed, i + 77) * 0.5;
    g.beginPath();
    g.arc(px, py, rr, 0, Math.PI * 2);
    g.fill();
  }
  g.restore();
}

/** A strip of translucent sticky tape. */
export function tape(g: G, x: number, y: number, w: number, h: number, rotate = 0): void {
  g.save();
  g.translate(x, y);
  g.rotate(rotate);
  g.fillStyle = 'rgba(243,233,184,0.82)';
  g.strokeStyle = 'rgba(27,33,64,0.5)';
  g.lineWidth = 2;
  const z = h / 4;
  g.beginPath();
  g.moveTo(-w / 2, -h / 2);
  g.lineTo(w / 2, -h / 2);
  for (let i = 0; i < 4; i++) g.lineTo(w / 2 + (i % 2 ? 0 : z * 0.5), -h / 2 + z * (i + 1));
  g.lineTo(-w / 2, h / 2);
  for (let i = 3; i >= 0; i--) g.lineTo(-w / 2 + (i % 2 ? 0 : -z * 0.5), -h / 2 + z * i);
  g.closePath();
  g.fill();
  g.stroke();
  g.fillStyle = 'rgba(255,255,255,0.35)';
  g.fillRect(-w / 2 + 4, -h / 2 + 3, w - 8, h * 0.22);
  g.restore();
}

/**
 * A pointing paper hand that demonstrates the gesture: 'tap' bounces, 'drag' slides from
 * (x,y) to `to`, 'hold' presses and stays. Use sparingly — the verb should usually suffice.
 */
export function handHint(g: G, x: number, y: number, t: number, mode: 'tap' | 'drag' | 'hold' = 'tap', to?: Pt): void {
  let px = x, py = y, press = 0;
  const cycle = mode === 'drag' ? 1.4 : 0.9;
  const p = (t % cycle) / cycle;
  if (mode === 'tap') press = p < 0.5 ? Math.sin(p * 2 * Math.PI) : 0;
  else if (mode === 'hold') press = Math.min(1, p * 3);
  else if (mode === 'drag' && to) {
    const k = p < 0.15 ? 0 : p > 0.85 ? 1 : (p - 0.15) / 0.7;
    const e = k * k * (3 - 2 * k);
    px = x + (to.x - x) * e;
    py = y + (to.y - y) * e;
    press = p > 0.1 && p < 0.9 ? 1 : 0;
  }
  g.save();
  g.translate(px, py);
  if (press > 0.5) {
    g.strokeStyle = 'rgba(255,255,255,0.8)';
    g.lineWidth = 4;
    g.beginPath();
    g.arc(0, 0, 22 + press * 8, 0, Math.PI * 2);
    g.stroke();
  }
  g.translate(10, 14 - press * 10);
  g.rotate(-0.35);
  // finger + palm
  g.fillStyle = C.white;
  g.strokeStyle = C.navy;
  g.lineWidth = 4;
  g.lineJoin = 'round';
  g.beginPath();
  g.roundRect(-9, -8, 18, 42, 9);
  g.fill();
  g.stroke();
  g.beginPath();
  g.roundRect(-16, 22, 40, 40, 14);
  g.fill();
  g.stroke();
  g.restore();
}

/** A small paper "!" or "?" pop above something (alerts, confusion). */
export function exclaim(g: G, x: number, y: number, mark: '!' | '?', pop = 1): void {
  if (pop <= 0) return;
  g.save();
  g.translate(x, y);
  g.scale(pop, pop);
  g.rotate(0.1);
  paperShape(g, circlePoints(0, 0, 26, 26, 10), { fill: mark === '!' ? C.yellow : C.white, lineWidth: 4, lift: 4, seed: 99 });
  text(g, mark, 0, 2, { size: 40 });
  g.restore();
}

/** Lined note-paper card with a title — used by log entries, prompt and lesson cards. */
export function noteCard(g: G, x: number, y: number, w: number, h: number, o: { rotate?: number; fill?: string; lines?: boolean } = {}): void {
  g.save();
  g.translate(x, y);
  if (o.rotate) g.rotate(o.rotate);
  paperRect(g, -w / 2, -h / 2, w, h, { fill: o.fill ?? C.paper, radius: 10, lineWidth: 4, lift: 10, seed: hashSeed(w, h, 17) });
  if (o.lines !== false) {
    g.save();
    tracePaper(g, [{ x: -w / 2 + 6, y: -h / 2 + 6 }, { x: w / 2 - 6, y: -h / 2 + 6 }, { x: w / 2 - 6, y: h / 2 - 6 }, { x: -w / 2 + 6, y: h / 2 - 6 }], 3, 0);
    g.clip();
    g.strokeStyle = 'rgba(57,198,232,0.18)';
    g.lineWidth = 2;
    for (let ly = -h / 2 + 70; ly < h / 2 - 10; ly += 34) {
      g.beginPath();
      g.moveTo(-w / 2, ly);
      g.lineTo(w / 2, ly);
      g.stroke();
    }
    g.strokeStyle = 'rgba(216,64,47,0.22)';
    g.beginPath();
    g.moveTo(-w / 2 + 48, -h / 2);
    g.lineTo(-w / 2 + 48, h / 2);
    g.stroke();
    g.restore();
  }
  g.restore();
}

export { paragraph };
