import type { Rng } from './rng';
import { C } from '../kit/palette';

type Kind = 'confetti' | 'puff' | 'spark' | 'star' | 'scrap';

interface Particle {
  kind: Kind;
  x: number; y: number;
  vx: number; vy: number;
  rot: number; vr: number;
  life: number; max: number;
  size: number;
  colour: string;
  gravity: number;
  drag: number;
  phase: number;
}

const CONFETTI = [C.yellow, C.coral, C.lilac, C.mint, C.cyan, C.pink, C.white];
const MAX = 500;

export interface BurstOptions { count?: number; power?: number; spread?: number; angle?: number; colours?: readonly string[]; size?: number }

/** Paper confetti, puffs, sparks and stars. Owned by the run harness; microgames reach it via ctx.fx. */
export class Particles {
  private list: Particle[] = [];
  /**
   * `reduced` (optional): under reduced motion every burst is thinned out and calmed down here,
   * centrally — confetti/scraps/sparks/stars to about a third, launch power ×0.6 — so games get
   * "no floods" for free. Puffs (small, slow) are left alone.
   */
  constructor(private rng: Rng, private reduced: () => boolean = () => false) {}

  private calm(n: number, power: number, k = 0.35): [number, number] {
    if (!this.reduced()) return [n, power];
    return [n > 0 ? Math.max(1, Math.round(n * k)) : 0, power * 0.6];
  }

  get count(): number {
    return this.list.length;
  }

  clear(): void {
    this.list.length = 0;
  }

  private add(p: Particle): void {
    if (this.list.length >= MAX) this.list.shift();
    this.list.push(p);
  }

  /** Fluttering paper rectangles. `angle` is the launch direction in radians (default straight up). */
  confetti(x: number, y: number, o: BurstOptions = {}): void {
    const r = this.rng;
    const [n, power] = this.calm(o.count ?? 40, o.power ?? 620);
    const spread = o.spread ?? 1.1, angle = o.angle ?? -Math.PI / 2;
    const cols = o.colours ?? CONFETTI;
    for (let i = 0; i < n; i++) {
      const a = angle + r.range(-spread, spread);
      const sp = power * r.range(0.45, 1);
      this.add({
        kind: 'confetti', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        rot: r.range(0, Math.PI * 2), vr: r.range(-12, 12), life: 0, max: r.range(1.3, 2.2),
        size: (o.size ?? 14) * r.range(0.7, 1.2), colour: r.pick(cols), gravity: 900, drag: 2.6, phase: r.range(0, 6),
      });
    }
  }

  /** Soft round puffs of paper dust, e.g. on landing or a poof. */
  puff(x: number, y: number, o: BurstOptions = {}): void {
    const r = this.rng;
    const n = o.count ?? 8, power = o.power ?? 160;
    for (let i = 0; i < n; i++) {
      const a = (o.angle ?? 0) + (i / n) * Math.PI * 2 * (o.spread ?? 1) + r.range(-0.3, 0.3);
      const sp = power * r.range(0.5, 1);
      this.add({
        kind: 'puff', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp * 0.6 - 20,
        rot: 0, vr: 0, life: 0, max: r.range(0.45, 0.75), size: (o.size ?? 26) * r.range(0.7, 1.2),
        colour: o.colours ? r.pick(o.colours) : C.white, gravity: -40, drag: 5, phase: 0,
      });
    }
  }

  /** Little bright dashes, for clicks, snaps and fuses. */
  sparks(x: number, y: number, o: BurstOptions = {}): void {
    const r = this.rng;
    const [n, power] = this.calm(o.count ?? 10, o.power ?? 420, 0.5);
    for (let i = 0; i < n; i++) {
      const a = (o.angle ?? -Math.PI / 2) + r.range(-(o.spread ?? Math.PI), o.spread ?? Math.PI);
      const sp = power * r.range(0.4, 1);
      this.add({
        kind: 'spark', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, rot: a, vr: 0, life: 0,
        max: r.range(0.2, 0.4), size: o.size ?? 10, colour: o.colours ? r.pick(o.colours) : C.yellow,
        gravity: 600, drag: 3, phase: 0,
      });
    }
  }

  /** Paper stars that pop and spin — good for "ding" moments. */
  stars(x: number, y: number, o: BurstOptions = {}): void {
    const r = this.rng;
    const [n, power] = this.calm(o.count ?? 6, o.power ?? 300, 0.5);
    for (let i = 0; i < n; i++) {
      const a = -Math.PI / 2 + ((i / Math.max(1, n - 1)) - 0.5) * 2.4 + r.range(-0.15, 0.15);
      const sp = power * r.range(0.7, 1);
      this.add({
        kind: 'star', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, rot: r.range(0, 6), vr: r.range(-6, 6),
        life: 0, max: r.range(0.7, 1), size: (o.size ?? 18) * r.range(0.8, 1.2),
        colour: o.colours ? r.pick(o.colours) : C.yellow, gravity: 700, drag: 1.5, phase: 0,
      });
    }
  }

  /** Torn paper scraps that tumble down (mess, explosions of hats...). */
  scraps(x: number, y: number, o: BurstOptions = {}): void {
    const r = this.rng;
    const [n, power] = this.calm(o.count ?? 12, o.power ?? 380);
    for (let i = 0; i < n; i++) {
      const a = (o.angle ?? -Math.PI / 2) + r.range(-(o.spread ?? 1.2), o.spread ?? 1.2);
      const sp = power * r.range(0.4, 1);
      this.add({
        kind: 'scrap', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, rot: r.range(0, 6), vr: r.range(-8, 8),
        life: 0, max: r.range(1, 1.6), size: (o.size ?? 20) * r.range(0.6, 1.2),
        colour: o.colours ? r.pick(o.colours) : C.paper, gravity: 1100, drag: 1.2, phase: r.range(0, 6),
      });
    }
  }

  update(dt: number): void {
    const l = this.list;
    for (let i = l.length - 1; i >= 0; i--) {
      const p = l[i];
      p.life += dt;
      if (p.life >= p.max) {
        l.splice(i, 1);
        continue;
      }
      const k = Math.exp(-p.drag * dt);
      p.vx *= k;
      p.vy = p.vy * k + p.gravity * dt;
      if (p.kind === 'confetti') p.vx += Math.sin(p.life * 7 + p.phase) * 260 * dt; // flutter
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vr * dt;
    }
  }

  draw(g: CanvasRenderingContext2D): void {
    for (const p of this.list) {
      const t = p.life / p.max;
      const fade = t > 0.75 ? 1 - (t - 0.75) / 0.25 : 1;
      g.save();
      g.globalAlpha = fade;
      g.translate(p.x, p.y);
      switch (p.kind) {
        case 'confetti': {
          g.rotate(p.rot);
          const flip = Math.cos(p.life * 9 + p.phase); // fake 3D tumble
          g.scale(1, Math.max(0.15, Math.abs(flip)));
          g.fillStyle = p.colour;
          g.fillRect(-p.size / 2, -p.size * 0.32, p.size, p.size * 0.64);
          g.strokeStyle = C.navy;
          g.globalAlpha = fade * 0.5;
          g.lineWidth = 1.5;
          g.strokeRect(-p.size / 2, -p.size * 0.32, p.size, p.size * 0.64);
          break;
        }
        case 'puff': {
          const s = p.size * (0.6 + t * 0.9);
          g.globalAlpha = fade * 0.85 * (1 - t * 0.6);
          g.fillStyle = p.colour;
          g.beginPath();
          g.arc(0, 0, s, 0, Math.PI * 2);
          g.fill();
          g.strokeStyle = C.navy;
          g.globalAlpha *= 0.35;
          g.lineWidth = 2;
          g.stroke();
          break;
        }
        case 'spark': {
          g.rotate(Math.atan2(p.vy, p.vx));
          g.strokeStyle = p.colour;
          g.lineCap = 'round';
          g.lineWidth = 4 * (1 - t);
          g.beginPath();
          g.moveTo(-p.size, 0);
          g.lineTo(p.size * 0.4, 0);
          g.stroke();
          break;
        }
        case 'star': {
          g.rotate(p.rot);
          const s = p.size * (t < 0.15 ? t / 0.15 : 1);
          starPath(g, 0, 0, s, s * 0.45, 5);
          g.fillStyle = p.colour;
          g.fill();
          g.strokeStyle = C.navy;
          g.lineWidth = 2.5;
          g.lineJoin = 'round';
          g.stroke();
          break;
        }
        case 'scrap': {
          g.rotate(p.rot);
          const s = p.size;
          g.beginPath();
          g.moveTo(-s * 0.5, -s * 0.3);
          g.lineTo(s * 0.45, -s * 0.45);
          g.lineTo(s * 0.5, s * 0.25);
          g.lineTo(-s * 0.2, s * 0.45);
          g.closePath();
          g.fillStyle = p.colour;
          g.fill();
          g.strokeStyle = C.navy;
          g.lineWidth = 2;
          g.stroke();
          break;
        }
      }
      g.restore();
    }
  }
}

export function starPath(g: CanvasRenderingContext2D, x: number, y: number, outer: number, inner: number, points: number): void {
  g.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = -Math.PI / 2 + (i * Math.PI) / points;
    const px = x + Math.cos(a) * r, py = y + Math.sin(a) * r;
    if (i === 0) g.moveTo(px, py);
    else g.lineTo(px, py);
  }
  g.closePath();
}
