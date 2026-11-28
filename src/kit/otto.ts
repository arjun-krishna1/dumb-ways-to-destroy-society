/**
 * drawOtto — the town's eager robot helper: a white paper sphere, a navy visor band, one
 * glowing cyan eye and a thin antenna with a red ball. Otto floats. Otto is never menacing:
 * eye shapes are dot (neutral), happy (arc), wide (focused), off, sad, and blink.
 *
 * (x, y) is the centre of the sphere. If sprites "otto-body" / "otto-visor" / "otto-ball"
 * exist they replace the paper body parts; the eye, arms and antenna stay code-drawn.
 */
import { sprites } from '../engine/assets';
import { hashNoise } from '../engine/rng';
import { C } from './palette';
import { blinkAt } from './tab';
import { contactShadow, grainPattern, limb, type G, type Pt } from './paper';

export type OttoEye = 'dot' | 'happy' | 'wide' | 'off' | 'sad' | 'closed' | 'squint';

export interface OttoArm {
  /** World point the hand reaches to. */
  to: Pt;
  /** 'mitten' (default), 'palm' (a big flat hand for blocking), 'point', 'hold'. */
  hand?: 'mitten' | 'palm' | 'point' | 'none';
  /** Hand radius in px (default scales with Otto). */
  size?: number;
  /** Bend of the arm in px (+/-). */
  bend?: number;
}

export interface OttoOptions {
  x: number;
  y: number;
  radius?: number;
  /** 1 desk toy, 2 person-sized, 3 does not fit. Adds small hardware details. */
  version?: 1 | 2 | 3;
  eye?: OttoEye;
  eyeColour?: string;
  /** Eye glow 0..1 (default 1). Fade to 0 when powering down. */
  glow?: number;
  lookAt?: Pt | null;
  /** Seconds — drives float bob, antenna sway and blink. */
  t?: number;
  seed?: number;
  /** Enable the idle float (default true). */
  bob?: boolean;
  /** 1 = rest; >1 tall; <1 squashed. Volume preserving. */
  squash?: number;
  tilt?: number;
  /** Extra antenna sway in radians (feed from a Spring for bounce). */
  antennaSway?: number;
  armL?: OttoArm | null;
  armR?: OttoArm | null;
  /** y of the floor for the contact shadow (default y + radius * 1.45). null = no shadow. */
  ground?: number | null;
  halo?: boolean;
  bodyColour?: string;
  ballColour?: string;
  alpha?: number;
  /** A little badge on the body (e.g. "OK" for authorised copies). */
  badge?: { text: string; colour?: string } | null;
  silhouette?: boolean;
}

export interface OttoRig {
  centre: Pt;
  eye: Pt;
  antennaTip: Pt;
  top: Pt;
  bottom: Pt;
  shoulderL: Pt;
  shoulderR: Pt;
}

export function ottoBob(t: number, r: number, seed = 0): number {
  return Math.sin(t * 2.4 + seed) * r * 0.07;
}

export function drawOtto(g: G, o: OttoOptions): OttoRig {
  const r = o.radius ?? 60;
  const t = o.t ?? 0;
  const seed = o.seed ?? 3;
  const bob = o.bob === false ? 0 : ottoBob(t, r, seed);
  const cx = o.x, cy = o.y + bob;
  const lw = Math.max(2.5, r * 0.065);
  const sq = o.squash ?? 1;
  const sx = 1 / Math.sqrt(sq), sy = sq;
  const version = o.version ?? 1;

  if (o.ground !== null && !o.silhouette) {
    const gy = o.ground ?? o.y + r * 1.45;
    const h = Math.max(0, gy - cy - r);
    contactShadow(g, cx, gy, r * 0.85 * Math.max(0.45, 1 - h / (r * 6)), Math.max(0.35, 1 - h / (r * 5)));
  }

  const shoulderL = { x: cx - r * 0.9 * sx, y: cy + r * 0.2 * sy };
  const shoulderR = { x: cx + r * 0.9 * sx, y: cy + r * 0.2 * sy };

  g.save();
  if (o.alpha !== undefined) g.globalAlpha *= o.alpha;

  // arms go behind the body so the shoulder joint is hidden
  for (const [arm, sh, side] of [[o.armL, shoulderL, -1], [o.armR, shoulderR, 1]] as const) {
    if (!arm) continue;
    const start = { x: sh.x - side * r * 0.25, y: sh.y };
    limb(g, start, arm.to, arm.bend ?? side * r * 0.12, lw * 1.05);
  }

  g.translate(cx, cy);
  if (o.tilt) g.rotate(o.tilt);
  g.scale(sx, sy);

  // antenna
  const sway = (o.antennaSway ?? 0) + Math.sin(t * 3.1 + seed) * 0.06;
  const aLen = r * 0.42;
  const tip = { x: Math.sin(sway) * aLen, y: -r - Math.cos(sway) * aLen };
  g.strokeStyle = o.silhouette ? 'rgba(27,33,64,0.35)' : C.navy;
  g.lineWidth = Math.max(2, lw * 0.75);
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(0, -r + lw);
  g.quadraticCurveTo(tip.x * 0.2, (-r + tip.y) / 2, tip.x, tip.y);
  g.stroke();
  const ballR = Math.max(4, r * 0.13);
  const ballSprite = o.silhouette || o.ballColour ? undefined : sprites.first('otto-ball', 'otto-antenna-ball', 'otto-antenna');
  if (ballSprite) g.drawImage(ballSprite.img, tip.x - ballR * 1.1, tip.y - ballR * 1.1, ballR * 2.2, ballR * 2.2);
  else if (!o.silhouette) {
    g.fillStyle = o.ballColour ?? C.red;
    g.beginPath();
    g.arc(tip.x, tip.y, ballR, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = 'rgba(255,255,255,0.45)';
    g.beginPath();
    g.arc(tip.x - ballR * 0.35, tip.y - ballR * 0.35, ballR * 0.32, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = C.navy;
    g.lineWidth = Math.max(1.8, lw * 0.6);
    g.beginPath();
    g.arc(tip.x, tip.y, ballR, 0, Math.PI * 2);
    g.stroke();
  }

  if (o.halo && !o.silhouette) drawHalo(g, r, t, lw, 'back');

  // body
  if (o.silhouette) {
    g.beginPath();
    g.arc(0, 0, r, 0, Math.PI * 2);
    g.fillStyle = 'rgba(27,33,64,0.12)';
    g.fill();
    g.setLineDash([lw * 1.6, lw * 1.4]);
    g.strokeStyle = 'rgba(27,33,64,0.45)';
    g.lineWidth = lw * 0.8;
    g.stroke();
    g.setLineDash([]);
    g.restore();
    return rigOf(cx, cy, r, tip, shoulderL, shoulderR);
  }

  const bodySprite = sprites.first('otto-body', 'otto_body');
  // lifted-paper shadow
  g.fillStyle = 'rgba(27,33,64,0.12)';
  g.beginPath();
  g.arc(r * 0.04, r * 0.07, r, 0, Math.PI * 2);
  g.fill();
  if (bodySprite) {
    const k = (2 * r + lw) / (Math.max(bodySprite.w, bodySprite.h) - 4);
    g.drawImage(bodySprite.img, -(bodySprite.w * k) / 2, -(bodySprite.h * k) / 2, bodySprite.w * k, bodySprite.h * k);
  } else {
    bodyPath(g, r, seed);
    const gr = g.createRadialGradient(-r * 0.35, -r * 0.45, r * 0.1, 0, 0, r * 1.05);
    gr.addColorStop(0, o.bodyColour ?? '#FFFFFF');
    gr.addColorStop(0.7, o.bodyColour ? o.bodyColour : '#F6F3EA');
    gr.addColorStop(1, '#E2DED2');
    g.fillStyle = gr;
    g.fill();
    const p = grainPattern(g);
    if (p) {
      g.fillStyle = p;
      g.fill();
    }
  }

  // hardware seams for later versions
  if (version >= 2) {
    g.save();
    g.strokeStyle = 'rgba(27,33,64,0.28)';
    g.lineWidth = Math.max(1.5, lw * 0.4);
    // a hatch seam across the crown (kept off the lower half so it never reads as a mouth)
    g.beginPath();
    g.arc(0, r * 0.25, r * 0.95, Math.PI * 1.28, Math.PI * 1.72);
    g.stroke();
    if (version >= 3) {
      g.fillStyle = 'rgba(27,33,64,0.3)';
      for (const a of [1.36, 1.5, 1.64]) {
        g.beginPath();
        g.arc(Math.cos(a * Math.PI) * r * 0.82, r * 0.25 + Math.sin(a * Math.PI) * r * 0.82, r * 0.03, 0, Math.PI * 2);
        g.fill();
      }
    }
    g.restore();
  }

  // visor
  const vy = -r * 0.08;
  const visorSprite = sprites.first('otto-visor', 'otto_visor');
  g.save();
  bodyPath(g, r * 0.995, seed);
  g.clip();
  if (visorSprite) {
    const vw = r * 2 * 0.97, vh = (vw * visorSprite.h) / visorSprite.w;
    g.drawImage(visorSprite.img, -vw / 2, vy - vh / 2, vw, vh);
  }
  else {
    g.beginPath();
    g.moveTo(-r * 1.02, vy);
    g.quadraticCurveTo(0, vy - r * 0.56, r * 1.02, vy);
    g.quadraticCurveTo(0, vy + r * 0.56, -r * 1.02, vy);
    g.closePath();
    g.fillStyle = C.navy;
    g.fill();
    g.fillStyle = 'rgba(255,255,255,0.07)';
    g.beginPath();
    g.ellipse(-r * 0.25, vy - r * 0.12, r * 0.5, r * 0.06, -0.05, 0, Math.PI * 2);
    g.fill();
  }
  g.restore();

  // eye
  const look = eyeLook(o, cx, cy, r);
  const ex = look.x, ey = vy + look.y;
  drawEye(g, o, r, ex, ey, t, seed, lw);

  // outline last so it sits over the visor tips
  if (!bodySprite) {
    bodyPath(g, r, seed);
    g.strokeStyle = C.navy;
    g.lineWidth = lw;
    g.stroke();
  }

  if (o.badge) {
    const bw = r * 0.62, bh = r * 0.3, by = r * 0.5;
    g.fillStyle = o.badge.colour ?? C.green;
    g.strokeStyle = C.navy;
    g.lineWidth = Math.max(1.5, lw * 0.6);
    g.beginPath();
    g.roundRect(-bw / 2, by - bh / 2, bw, bh, bh / 2);
    g.fill();
    g.stroke();
    g.fillStyle = C.navy;
    g.font = `800 ${Math.round(bh * 0.72)}px "Baloo 2", sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(o.badge.text, 0, by + bh * 0.06);
  }

  if (o.halo) drawHalo(g, r, t, lw, 'front');
  g.restore();

  // hands on top of everything
  for (const [arm, side] of [[o.armL, -1], [o.armR, 1]] as const) {
    if (!arm || arm.hand === 'none') continue;
    drawHand(g, arm, r, lw, side);
  }

  return rigOf(cx, cy, r, { x: cx + tip.x * sx, y: cy + tip.y * sy }, shoulderL, shoulderR, { x: cx + ex * sx, y: cy + ey * sy });
}

function rigOf(cx: number, cy: number, r: number, tip: Pt, sl: Pt, sr: Pt, eye?: Pt): OttoRig {
  return {
    centre: { x: cx, y: cy }, eye: eye ?? { x: cx, y: cy - r * 0.08 }, antennaTip: tip,
    top: { x: cx, y: cy - r }, bottom: { x: cx, y: cy + r }, shoulderL: sl, shoulderR: sr,
  };
}

function bodyPath(g: G, r: number, seed: number): void {
  const n = 28;
  g.beginPath();
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2;
    const rr = r * (1 + (hashNoise(seed, i % n) - 0.5) * 0.012);
    const x = Math.cos(a) * rr, y = Math.sin(a) * rr;
    if (i === 0) g.moveTo(x, y);
    else g.lineTo(x, y);
  }
  g.closePath();
}

function eyeLook(o: OttoOptions, cx: number, cy: number, r: number): Pt {
  if (!o.lookAt) return { x: 0, y: 0 };
  const dx = o.lookAt.x - cx, dy = o.lookAt.y - cy;
  const d = Math.hypot(dx, dy) || 1;
  const k = Math.min(1, d / (r * 3));
  return { x: (dx / d) * r * 0.5 * k, y: (dy / d) * r * 0.1 * k };
}

function drawEye(g: G, o: OttoOptions, r: number, ex: number, ey: number, t: number, seed: number, lw: number): void {
  const eyeKind = o.eye ?? 'dot';
  const colour = o.eyeColour ?? C.cyan;
  const glow = o.glow ?? 1;
  const er = r * (eyeKind === 'wide' ? 0.22 : 0.17);
  const blinking = (eyeKind === 'dot' || eyeKind === 'wide') && blinkAt(t, seed + 11);
  g.save();
  if (glow > 0 && eyeKind !== 'off') {
    const gr = g.createRadialGradient(ex, ey, er * 0.4, ex, ey, er * 2.4);
    gr.addColorStop(0, hexA(colour, 0.55 * glow));
    gr.addColorStop(1, hexA(colour, 0));
    g.fillStyle = gr;
    g.beginPath();
    g.arc(ex, ey, er * 2.4, 0, Math.PI * 2);
    g.fill();
  }
  g.fillStyle = colour;
  g.strokeStyle = colour;
  g.lineCap = 'round';
  switch (eyeKind) {
    case 'happy':
      g.lineWidth = Math.max(3, r * 0.1);
      g.beginPath();
      g.arc(ex, ey + er * 0.55, er * 1.05, Math.PI * 1.15, Math.PI * 1.85);
      g.stroke();
      break;
    case 'sad':
      g.lineWidth = Math.max(3, r * 0.1);
      g.beginPath();
      g.arc(ex, ey - er * 0.6, er * 1.0, Math.PI * 0.2, Math.PI * 0.8);
      g.stroke();
      break;
    case 'off':
    case 'closed':
      g.strokeStyle = eyeKind === 'off' ? 'rgba(57,198,232,0.35)' : colour;
      g.lineWidth = Math.max(3, r * 0.07);
      g.beginPath();
      g.moveTo(ex - er, ey);
      g.lineTo(ex + er, ey);
      g.stroke();
      break;
    case 'squint':
      g.beginPath();
      g.ellipse(ex, ey, er * 1.1, er * 0.45, 0, 0, Math.PI * 2);
      g.fill();
      break;
    case 'wide':
    case 'dot':
    default:
      g.beginPath();
      g.ellipse(ex, ey, er, blinking ? er * 0.15 : er, 0, 0, Math.PI * 2);
      g.fill();
      if (!blinking) {
        g.fillStyle = 'rgba(255,255,255,0.8)';
        g.beginPath();
        g.arc(ex - er * 0.35, ey - er * 0.35, er * 0.28, 0, Math.PI * 2);
        g.fill();
        if (eyeKind === 'wide') {
          g.strokeStyle = colour;
          g.lineWidth = Math.max(1.5, lw * 0.4);
          g.beginPath();
          g.arc(ex, ey, er * 1.45, 0, Math.PI * 2);
          g.stroke();
        }
      }
  }
  g.restore();
}

function drawHalo(g: G, r: number, t: number, lw: number, half: 'back' | 'front'): void {
  const y = -r * 1.62 + Math.sin(t * 3) * r * 0.03;
  g.save();
  g.lineWidth = Math.max(3, r * 0.09);
  g.strokeStyle = C.yellow;
  g.beginPath();
  if (half === 'back') g.ellipse(0, y, r * 0.55, r * 0.14, 0, Math.PI, Math.PI * 2);
  else g.ellipse(0, y, r * 0.55, r * 0.14, 0, 0, Math.PI);
  g.stroke();
  g.strokeStyle = C.navy;
  g.lineWidth = Math.max(1.2, lw * 0.35);
  g.stroke();
  g.restore();
}

function drawHand(g: G, arm: OttoArm, r: number, lw: number, side: number): void {
  const h = arm.hand ?? 'mitten';
  const p = arm.to;
  g.save();
  g.translate(p.x, p.y);
  g.strokeStyle = C.navy;
  g.lineWidth = Math.max(2, lw * 0.75);
  g.fillStyle = '#FBFAF6';
  if (h === 'palm') {
    const s = arm.size ?? Math.max(14, r * 0.34);
    g.beginPath();
    g.ellipse(0, 0, s, s * 0.78, 0, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    // three finger creases
    g.lineWidth = Math.max(1.5, lw * 0.4);
    for (let i = -1; i <= 1; i++) {
      g.beginPath();
      g.moveTo(i * s * 0.35, -s * 0.7);
      g.lineTo(i * s * 0.3, -s * 0.2);
      g.stroke();
    }
  } else {
    const s = arm.size ?? Math.max(7, r * 0.16);
    g.beginPath();
    g.arc(0, 0, s, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    if (h === 'point') {
      g.beginPath();
      g.moveTo(side * s * 0.6, -s * 0.2);
      g.lineTo(side * s * 1.8, -s * 0.5);
      g.lineWidth = Math.max(3, lw);
      g.stroke();
    }
  }
  g.restore();
}

function hexA(hex: string, a: number): string {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}
