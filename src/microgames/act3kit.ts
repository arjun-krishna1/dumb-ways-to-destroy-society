/**
 * Small drawing helpers shared by the Act 3 microgames (sweetspot, sabotage, shipit, keyring,
 * balance). Not part of the public kit: figure/ground halos, colour-blind hatching, the
 * capability-sized Otto that enters from a frame edge, and reduced-motion-aware pulses.
 */
import { C, contactShadow, drawOtto, type G, type OttoOptions, type OttoRig } from '../kit';
import type { MicrogameContext } from './types';

/**
 * A soft paper-white glow behind an interactive prop so it lifts off any act wall (mint,
 * yellow or coral). Optionally with a contact shadow at `groundY`.
 */
export function halo(g: G, x: number, y: number, rx: number, ry = rx, alpha = 0.7, groundY?: number): void {
  if (groundY !== undefined) contactShadow(g, x, groundY, rx * 0.8, 0.9);
  g.save();
  g.translate(x, y);
  g.scale(1, ry / rx);
  const gr = g.createRadialGradient(0, 0, rx * 0.35, 0, 0, rx);
  gr.addColorStop(0, `rgba(255,252,240,${alpha})`);
  gr.addColorStop(0.7, `rgba(255,252,240,${alpha * 0.75})`);
  gr.addColorStop(1, 'rgba(255,252,240,0)');
  g.fillStyle = gr;
  g.beginPath();
  g.arc(0, 0, rx, 0, Math.PI * 2);
  g.fill();
  g.restore();
}

/** A flat rounded paper-white backing card (no outline) for a group of props. */
export function backing(g: G, x: number, y: number, w: number, h: number, alpha = 0.55, radius = 28): void {
  g.save();
  g.fillStyle = `rgba(255,250,236,${alpha})`;
  g.beginPath();
  g.roundRect(x - w / 2, y - h / 2, w, h, radius);
  g.fill();
  g.restore();
}

/**
 * Fill the current clip with diagonal hatching. Call between save()/clip() and restore().
 * `bounds` is the area to cover.
 */
export function hatchFill(g: G, bounds: { x: number; y: number; w: number; h: number }, colour: string, spacing = 16, width = 4, angle = 1): void {
  g.save();
  g.strokeStyle = colour;
  g.lineWidth = width;
  const d = Math.hypot(bounds.w, bounds.h);
  const cx = bounds.x + bounds.w / 2, cy = bounds.y + bounds.h / 2;
  g.translate(cx, cy);
  g.rotate(angle);
  g.beginPath();
  for (let i = -d; i <= d; i += spacing) {
    g.moveTo(i, -d);
    g.lineTo(i, d);
  }
  g.stroke();
  g.restore();
}

/** Dots pattern over the current clip. */
export function dotFill(g: G, bounds: { x: number; y: number; w: number; h: number }, colour: string, spacing = 18, r = 3): void {
  g.save();
  g.fillStyle = colour;
  for (let y = bounds.y; y <= bounds.y + bounds.h; y += spacing) {
    const off = Math.round((y - bounds.y) / spacing) % 2 ? spacing / 2 : 0;
    for (let x = bounds.x + off; x <= bounds.x + bounds.w; x += spacing) {
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
    }
  }
  g.restore();
}

/**
 * A pulse 0..1 for attention cues. Under reduced motion it holds steady at `still`, so nothing
 * flickers.
 */
export function pulseOf(ctx: MicrogameContext, t: number, hz: number, still = 1): number {
  if (ctx.reducedMotion) return still;
  return 0.5 + 0.5 * Math.sin(t * hz * Math.PI * 2);
}

export interface OttoPlace { x: number; y: number; r: number }

/**
 * Otto at capability size: v1 a desk toy, v2 person-sized, v3 too big for the frame (place it
 * so most of the body is off an edge and draw it BEFORE the gameplay props so they sit in front).
 */
export function placeFor(version: 1 | 2 | 3, places: readonly [OttoPlace, OttoPlace, OttoPlace]): OttoPlace {
  return places[version - 1];
}

export function capOtto(g: G, version: 1 | 2 | 3, places: readonly [OttoPlace, OttoPlace, OttoPlace], o: Omit<OttoOptions, 'x' | 'y' | 'radius' | 'version'> & { dx?: number; dy?: number; grow?: number }): OttoRig {
  const p = placeFor(version, places);
  return drawOtto(g, { ...o, x: p.x + (o.dx ?? 0), y: p.y + (o.dy ?? 0), radius: p.r * (o.grow ?? 1), version, ground: o.ground ?? null });
}

/** A small "sweat drop" (apologetic / nervous), falling over ~0.4 s cycles. */
export function sweatDrop(g: G, x: number, y: number, t: number, size = 1, still = false): void {
  const p = still ? 0.3 : (t * 2.5) % 1;
  g.save();
  g.globalAlpha = still ? 1 : 1 - p;
  g.fillStyle = C.cyan;
  g.strokeStyle = C.navy;
  g.lineWidth = 2.5 * size;
  const yy = y + p * 26 * size;
  g.beginPath();
  g.moveTo(x, yy - 14 * size);
  g.quadraticCurveTo(x + 9 * size, yy, x, yy + 7 * size);
  g.quadraticCurveTo(x - 9 * size, yy, x, yy - 14 * size);
  g.fill();
  g.stroke();
  g.restore();
}

/** A paper tick (✓) or cross mark centred on (x, y): a shape cue alongside colour. */
export function markIcon(g: G, x: number, y: number, kind: 'tick' | 'cross' | 'bang', r: number, fill: string): void {
  g.save();
  g.translate(x, y);
  g.fillStyle = fill;
  g.strokeStyle = C.navy;
  g.lineWidth = Math.max(3, r * 0.14);
  g.beginPath();
  g.arc(0, 0, r, 0, Math.PI * 2);
  g.fill();
  g.stroke();
  g.strokeStyle = C.white;
  g.fillStyle = C.white;
  g.lineWidth = Math.max(4, r * 0.24);
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.beginPath();
  if (kind === 'tick') {
    g.moveTo(-r * 0.45, 0);
    g.lineTo(-r * 0.1, r * 0.35);
    g.lineTo(r * 0.5, -r * 0.4);
    g.stroke();
  } else if (kind === 'cross') {
    g.moveTo(-r * 0.4, -r * 0.4);
    g.lineTo(r * 0.4, r * 0.4);
    g.moveTo(r * 0.4, -r * 0.4);
    g.lineTo(-r * 0.4, r * 0.4);
    g.stroke();
  } else {
    g.moveTo(0, -r * 0.5);
    g.lineTo(0, r * 0.12);
    g.stroke();
    g.beginPath();
    g.arc(0, r * 0.45, r * 0.13, 0, Math.PI * 2);
    g.fill();
  }
  g.restore();
}
