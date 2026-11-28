/**
 * Small helpers shared by the Act 1 microgames (literal, numbergoup, offswitch, partyhats,
 * readroom). Not part of the public kit: only these five games import it.
 *
 * - pickVariant: never the same variant twice running (per game id), deterministic per seed.
 * - ottoRadius: Otto's size follows ottoVersion (desk toy → person-sized → too big for the frame).
 * - halo / backing: a soft paper-white glow + contact shadow so interactive props separate from
 *   the act wall in all three act colours (mint, yellow, coral).
 * - wallSafe: swap a prop tint that matches the current act wall.
 * - calm: rapid pulses collapse to a steady value under reduced motion.
 */
import type { Rng } from '../engine/rng';
import { C, contactShadow, type G } from '../kit';
import type { ActNumber, MicrogameContext } from './types';

const lastVariant = new Map<string, { fp: number; v: number }>();

/**
 * Pick one of `n` variants for game `id`, never repeating the previous round's variant.
 * Replaying the same seed straight away gives the same variant, so a seed stays deterministic.
 */
export function pickVariant(id: string, n: number, rng: Rng): number {
  const vr = rng.fork('variant:' + id);
  const fp = vr.seed;
  const prev = lastVariant.get(id);
  if (prev && prev.fp === fp) return prev.v;
  let v = vr.int(0, n - 1);
  if (prev && n > 1 && v === prev.v) v = (v + 1 + vr.int(0, n - 2)) % n;
  lastVariant.set(id, { fp, v });
  return v;
}

/** Otto's radius for this round: [desk toy, person-sized, huge]. */
export function ottoRadius(ctx: Pick<MicrogameContext, 'ottoVersion'>, sizes: readonly [number, number, number]): number {
  return sizes[ctx.ottoVersion - 1];
}

/** A soft paper-white glow behind a prop (ellipse), so it lifts off any act wall. */
export function halo(g: G, x: number, y: number, rx: number, ry: number, alpha = 0.6): void {
  if (rx <= 0 || ry <= 0) return;
  g.save();
  g.translate(x, y);
  g.scale(1, ry / rx);
  const gr = g.createRadialGradient(0, 0, rx * 0.2, 0, 0, rx);
  gr.addColorStop(0, `rgba(255,250,236,${alpha})`);
  gr.addColorStop(0.6, `rgba(255,250,236,${alpha * 0.7})`);
  gr.addColorStop(1, 'rgba(255,250,236,0)');
  g.fillStyle = gr;
  g.beginPath();
  g.arc(0, 0, rx, 0, Math.PI * 2);
  g.fill();
  g.restore();
}

/** Halo plus a contact shadow at the prop's feet. */
export function backing(g: G, x: number, groundY: number, w: number, h: number, alpha = 0.6): void {
  halo(g, x, groundY - h / 2, w * 0.68, h * 0.66, alpha);
  contactShadow(g, x, groundY, w * 0.48, 0.9);
}

/** A translucent paper panel behind busy play areas (e.g. literal's chip tray). */
export function paperWash(g: G, x: number, y: number, w: number, h: number, alpha = 0.5, r = 28): void {
  g.save();
  g.fillStyle = `rgba(255,250,236,${alpha})`;
  g.beginPath();
  g.roundRect(x, y, w, h, r);
  g.fill();
  g.restore();
}

/** The act wall family each prop fill must avoid. */
const WALL_FAMILY: Record<ActNumber, readonly string[]> = {
  1: [C.mint, C.mintDeep, C.green],
  2: [C.yellow, C.yellowDeep, C.cardboard],
  3: [C.coral, C.coralDeep, C.pink],
};

/** `fill`, unless it would vanish into this act's wall: then `alt`. */
export function wallSafe(act: ActNumber, fill: string, alt: string): string {
  return WALL_FAMILY[act].includes(fill) ? alt : fill;
}

/** sin-based pulse in 0..1 that holds still under reduced motion. */
export function calm(ctx: Pick<MicrogameContext, 'reducedMotion'>, t: number, speed: number, rest = 0.5): number {
  return ctx.reducedMotion ? rest : 0.5 + 0.5 * Math.sin(t * speed);
}

/** Particle counts shrink under reduced motion (no floods). */
export function fxCount(ctx: Pick<MicrogameContext, 'reducedMotion'>, n: number): number {
  return ctx.reducedMotion ? Math.max(3, Math.round(n * 0.25)) : n;
}
