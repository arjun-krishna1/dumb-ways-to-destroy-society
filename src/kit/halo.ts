/**
 * Figure/ground helpers for interactive props (visual review P1-7). Draw these UNDER a prop so
 * it separates from the busy act backdrop, especially when the prop shares the wall colour
 * (coral on coral in Act 3, yellow on yellow in Act 2):
 *
 *   propHalo(g, x, y, w, h);              // (x, y) = top-left of the prop's box, like a rect
 *   drawSprite(g, 'prop-gauge', ...);
 *
 * The halo is a soft paper-white backing that fades out past the box edge, plus a contact
 * shadow on the ground under the box. It is cheap (two gradient fills) and static, so it
 * never competes with the prop for attention. Pass `{ ground: null }` for a floating prop.
 */
import { C } from './palette';
import type { G } from './paper';

export interface HaloOptions {
  /** 0..1 strength of the paper backing (default 0.55). */
  alpha?: number;
  /** How far the glow spreads past the box, in px (default 28). */
  spread?: number;
  /** y of the contact shadow; default the bottom of the box. null = no shadow. */
  ground?: number | null;
  /** Backing colour (default paper). */
  colour?: string;
  /** Contact shadow strength 0..1 (default 1). */
  shadow?: number;
}

/** Soft paper-white backing + contact shadow behind an interactive prop's box (x, y, w, h). */
export function propHalo(g: G, x: number, y: number, w: number, h: number, o: HaloOptions = {}): void {
  const alpha = o.alpha ?? 0.55;
  const spread = Math.max(1, o.spread ?? 28);
  const cx = x + w / 2, cy = y + h / 2;
  const rx = w / 2 + spread, ry = h / 2 + spread;
  g.save();
  // paper backing: an ellipse-ish radial glow stretched to the box
  if (alpha > 0) {
    g.translate(cx, cy);
    g.scale(rx / ry, 1);
    const inner = Math.max(0, Math.min(w, h) / 2 / Math.max(1, rx / ry) - spread * 0.2);
    const gr = g.createRadialGradient(0, 0, Math.min(inner, ry * 0.6), 0, 0, ry);
    const col = o.colour ?? C.paper;
    gr.addColorStop(0, withAlpha(col, alpha));
    gr.addColorStop(0.7, withAlpha(col, alpha * 0.75));
    gr.addColorStop(1, withAlpha(col, 0));
    g.fillStyle = gr;
    g.beginPath();
    g.arc(0, 0, ry, 0, Math.PI * 2);
    g.fill();
  }
  g.restore();
  const ground = o.ground === undefined ? y + h : o.ground;
  if (ground !== null) {
    const s = o.shadow ?? 1;
    g.save();
    g.translate(cx, ground);
    g.scale(1, 0.18);
    const r = w / 2 + spread * 0.4;
    const gr = g.createRadialGradient(0, 0, 0, 0, 0, r);
    gr.addColorStop(0, `rgba(27,33,64,${0.28 * s})`);
    gr.addColorStop(0.6, `rgba(27,33,64,${0.14 * s})`);
    gr.addColorStop(1, 'rgba(27,33,64,0)');
    g.fillStyle = gr;
    g.beginPath();
    g.arc(0, 0, r, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }
}

/** #rrggbb (or rgb[a]) colour with a new alpha. */
function withAlpha(col: string, a: number): string {
  if (col.startsWith('#') && col.length === 7) {
    const n = parseInt(col.slice(1), 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
  }
  return col;
}
