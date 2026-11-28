/**
 * drawTab — a resident of Tabletop: a square paper tag with a folded top-right corner,
 * dot eyes, a simple mouth and pencil-line legs (arms when needed).
 *
 * (x, y) is the ground point between the feet. Pass `t` (seconds) for idle bob and blinks,
 * and a per-character `seed` so a crowd doesn't blink in unison.
 */
import { sprites } from '../engine/assets';
import { hashNoise } from '../engine/rng';
import { C, TAB_COLOURS, type TabColour } from './palette';
import { contactShadow, limb, pencilLine, polyPoints, shadePaper, tracePaper, type G, type Pt } from './paper';

export type TabExpression =
  | 'happy' | 'neutral' | 'surprised' | 'worried' | 'sad' | 'laugh' | 'cheer' | 'sleepy' | 'taped' | 'determined' | 'smug';

export type ArmPose = 'none' | 'down' | 'up' | 'wave' | 'point' | 'hold' | 'hips' | 'shrug' | { l: number; r: number };

export type TabAccessory = 'clipboard' | 'crown' | 'partyHat' | 'mask' | 'glasses' | 'bow' | 'sash' | 'key';

export interface TabOptions {
  x: number;
  y: number;
  /** Body width in px (default 110). */
  size?: number;
  colour?: TabColour;
  expression?: TabExpression;
  /** World point the eyes look toward. */
  lookAt?: Pt | null;
  /** 1 = rest; >1 stretched tall, <1 squashed. Volume-preserving. */
  squash?: number;
  arms?: ArmPose;
  accessory?: TabAccessory | TabAccessory[];
  /** Seconds, drives idle bob and blinking. */
  t?: number;
  seed?: number;
  /** Height above the ground (jumping). Shadow shrinks as it rises. */
  lift?: number;
  /** Rotation in radians about the feet. */
  tilt?: number;
  /** Walk cycle phase in radians (undefined = standing). */
  walk?: number;
  /** Mirror horizontally (fold stays top-right in the art, so use sparingly). */
  flip?: boolean;
  alpha?: number;
  /** Draw as a locked silhouette (Town / Incident Log). */
  silhouette?: boolean;
  shadow?: boolean;
  /** Force eyes closed (overrides blink). */
  eyesClosed?: boolean;
  /** Optional text on the sash accessory. */
  sashText?: string;
}

export interface TabRig {
  /** Useful attachment points in world space. */
  head: Pt;
  handL: Pt;
  handR: Pt;
  mouth: Pt;
  top: Pt;
}

const ARM_ANGLES: Record<Exclude<ArmPose, object>, [number, number]> = {
  none: [0, 0], down: [0.28, 0.28], up: [2.5, 2.5], wave: [0.28, 2.5], point: [0.28, 1.5], hold: [1.1, 1.1],
  hips: [0.9, 0.9], shrug: [1.9, 1.9],
};

export function blinkAt(t: number, seed: number): boolean {
  // a blink lasts 0.12 s and happens every 2.2–4.6 s, phase-shifted by seed
  const period = 2.2 + hashNoise(seed, 3) * 2.4;
  const local = (t + hashNoise(seed, 9) * period) % period;
  return local < 0.12;
}

export function drawTab(g: G, o: TabOptions): TabRig {
  const s = o.size ?? 110;
  const colour = TAB_COLOURS[o.colour ?? 'yellow'];
  const t = o.t ?? 0;
  const seed = o.seed ?? 1;
  const lw = Math.max(2.5, s * 0.045);
  const legLen = s * 0.34;
  const lift = o.lift ?? 0;
  const breathe = Math.sin(t * 2.3 + seed) * 0.018;
  const sq = (o.squash ?? 1) * (1 + breathe);
  const sx = 1 / Math.sqrt(sq), sy = sq;
  const accessories = o.accessory ? (Array.isArray(o.accessory) ? o.accessory : [o.accessory]) : [];
  const h = s / 2;

  if (o.shadow !== false && !o.silhouette) contactShadow(g, o.x, o.y + 2, s * 0.55 * (1 - Math.min(0.6, lift / 300)), 1 - Math.min(0.7, lift / 250));

  g.save();
  if (o.alpha !== undefined) g.globalAlpha *= o.alpha;
  g.translate(o.x, o.y - lift);
  if (o.tilt) g.rotate(o.tilt);
  g.scale(sx * (o.flip ? -1 : 1), sy);

  // -- legs (ground → hips)
  const walk = o.walk;
  for (const side of [-1, 1]) {
    const swing = walk === undefined ? 0 : Math.sin(walk + (side > 0 ? Math.PI : 0));
    const footLift = walk === undefined ? 0 : Math.max(0, -swing) * s * 0.07;
    const hip = { x: side * s * 0.19, y: -legLen };
    const foot = { x: side * s * 0.21 + swing * s * 0.09, y: -footLift };
    pencilLine(g, [hip, foot], lw, o.silhouette ? 'rgba(27,33,64,0.35)' : C.navy);
  }

  g.translate(0, -legLen);
  // body spans x ∈ [-h, h], y ∈ [-s, 0]
  const fold = s * 0.27;
  const bodyPts = polyPoints([
    { x: -h, y: -s }, { x: h - fold, y: -s }, { x: h, y: -s + fold }, { x: h, y: 0 }, { x: -h, y: 0 },
  ], s * 0.2);

  const look = lookOffset(o, s);
  const armPose = o.arms ?? 'none';
  const [aL, aR] = typeof armPose === 'object' ? [armPose.l, armPose.r] : ARM_ANGLES[armPose];
  const waveWiggle = armPose === 'wave' ? Math.sin(t * 13) * 0.35 : 0;
  const shoulderY = -s * 0.42;
  const armLen = s * 0.44;
  const handL = { x: -h - Math.sin(aL) * armLen, y: shoulderY + Math.cos(aL) * armLen };
  const handR = { x: h + Math.sin(aR + waveWiggle) * armLen, y: shoulderY + Math.cos(aR + waveWiggle) * armLen };
  if (armPose === 'hips') {
    handL.x = -h + s * 0.04; handL.y = -s * 0.2;
    handR.x = h - s * 0.04; handR.y = -s * 0.2;
  }

  const drawArms = () => {
    if (armPose === 'none') return;
    const col = o.silhouette ? 'rgba(27,33,64,0.35)' : C.navy;
    if (armPose === 'hips') {
      for (const side of [-1, 1]) {
        const sh = { x: side * h, y: shoulderY };
        const el = { x: side * (h + s * 0.2), y: shoulderY + s * 0.12 };
        pencilLine(g, [sh, el, side < 0 ? handL : handR], lw * 0.9, col);
      }
      return;
    }
    limb(g, { x: -h + lw * 0.3, y: shoulderY }, handL, -s * 0.05, lw * 0.9, col);
    limb(g, { x: h - lw * 0.3, y: shoulderY }, handR, s * 0.05, lw * 0.9, col);
    g.fillStyle = col;
    for (const p of [handL, handR]) {
      g.beginPath();
      g.arc(p.x, p.y, lw * 0.95, 0, Math.PI * 2);
      g.fill();
    }
  };

  // -- body
  const sprite = !o.silhouette ? sprites.first(`tab-${o.colour ?? 'yellow'}`, `tab_${o.colour ?? 'yellow'}`) : undefined;
  if (o.silhouette) {
    tracePaper(g, bodyPts, seed, s * 0.012);
    g.fillStyle = 'rgba(27,33,64,0.12)';
    g.fill();
    g.setLineDash([lw * 1.6, lw * 1.4]);
    g.strokeStyle = 'rgba(27,33,64,0.45)';
    g.lineWidth = lw * 0.8;
    g.stroke();
    g.setLineDash([]);
    drawArms();
    g.restore();
    return rig(o, s, legLen, sx, sy, handL, handR, look);
  }

  if (sprite) {
    // sprite = body + dog-ear + outline, 2px padding, bottom-centre anchored
    const kx = (s + lw) / (sprite.w - 4), ky = (s + lw) / (sprite.h - 4);
    const dw = sprite.w * kx, dh = sprite.h * ky;
    g.save();
    g.translate(s * 0.03, s * 0.05);
    tracePaper(g, bodyPts, seed, 0);
    g.fillStyle = 'rgba(27,33,64,0.13)';
    g.fill();
    g.restore();
    g.drawImage(sprite.img, -dw / 2, lw / 2 + 2 * ky - dh, dw, dh);
  } else {
    // lifted-paper shadow
    g.save();
    g.translate(s * 0.02, s * 0.045);
    tracePaper(g, bodyPts, seed, s * 0.012);
    g.fillStyle = 'rgba(27,33,64,0.13)';
    g.fill();
    g.restore();
    tracePaper(g, bodyPts, seed, s * 0.012);
    shadePaper(g, colour.body, { x: -h, y: -s, w: s, h: s });
    // darker bottom edge = top-lit thickness
    g.save();
    g.clip();
    g.fillStyle = colour.shade;
    g.globalAlpha = 0.45;
    g.fillRect(-h, -s * 0.07, s, s * 0.07);
    g.restore();
    g.strokeStyle = C.navy;
    g.lineWidth = lw;
    g.lineJoin = 'round';
    g.stroke();
    // fold: shadow under the flap, then the flap
    const fp: Pt[] = [{ x: h - fold, y: -s }, { x: h - fold, y: -s + fold }, { x: h, y: -s + fold }];
    g.beginPath();
    g.moveTo(fp[0].x + lw * 0.5, fp[0].y + lw);
    g.lineTo(fp[1].x + lw * 0.8, fp[1].y + lw * 0.9);
    g.lineTo(fp[2].x - lw * 0.3, fp[2].y + lw * 0.6);
    g.closePath();
    g.fillStyle = 'rgba(27,33,64,0.12)';
    g.fill();
    tracePaper(g, polyPoints(fp, s * 0.15), seed + 7, s * 0.008);
    shadePaper(g, colour.fold, { x: h - fold, y: -s, w: fold, h: fold }, true, false);
    g.strokeStyle = C.navy;
    g.lineWidth = lw * 0.85;
    g.stroke();
  }

  // -- accessories behind face
  if (accessories.includes('sash')) drawSash(g, s, lw, o.sashText);

  // -- face
  drawFace(g, o, s, lw, look, t, seed, accessories);

  // -- accessories on top
  for (const a of accessories) {
    if (a === 'crown') drawCrown(g, s, lw);
    else if (a === 'partyHat') drawPartyHat(g, s, lw, seed);
    else if (a === 'bow') drawBow(g, s, lw);
  }

  drawArms();
  if (accessories.includes('clipboard')) drawClipboard(g, handL, s, lw);
  if (accessories.includes('key')) drawKeyProp(g, handR, s, lw);

  g.restore();
  return rig(o, s, legLen, sx, sy, handL, handR, look);
}

function lookOffset(o: TabOptions, s: number): Pt {
  if (!o.lookAt) return { x: 0, y: 0 };
  const cx = o.x, cy = o.y - s * 0.34 - s * 0.55;
  const dx = o.lookAt.x - cx, dy = o.lookAt.y - cy;
  const d = Math.hypot(dx, dy) || 1;
  const k = Math.min(1, d / 200);
  return { x: (dx / d) * s * 0.07 * k * (o.flip ? -1 : 1), y: (dy / d) * s * 0.045 * k };
}

function rig(o: TabOptions, s: number, legLen: number, sx: number, sy: number, hl: Pt, hr: Pt, look: Pt): TabRig {
  const lift = o.lift ?? 0;
  const f = o.flip ? -1 : 1;
  const tilt = o.tilt ?? 0;
  const toWorld = (p: Pt): Pt => {
    const lx = p.x * sx * f, ly = (p.y - legLen) * sy;
    const c = Math.cos(tilt), sn = Math.sin(tilt);
    return { x: o.x + lx * c - ly * sn, y: o.y - lift + lx * sn + ly * c };
  };
  return {
    head: toWorld({ x: look.x, y: -s * 0.55 }),
    mouth: toWorld({ x: look.x, y: -s * 0.3 }),
    top: toWorld({ x: 0, y: -s }),
    handL: toWorld(hl),
    handR: toWorld(hr),
  };
}

function drawFace(g: G, o: TabOptions, s: number, lw: number, look: Pt, t: number, seed: number, acc: string[]): void {
  const ex = s * 0.2, ey = -s * 0.58 + look.y, er = Math.max(2.2, s * 0.052);
  const fx = look.x - s * 0.03;
  const expr = o.expression ?? 'neutral';
  const closed = o.eyesClosed || expr === 'sleepy' || (blinkAt(t, seed) && expr !== 'laugh');
  g.save();
  g.translate(fx, 0);
  g.fillStyle = C.navy;
  g.strokeStyle = C.navy;
  g.lineCap = 'round';
  g.lineJoin = 'round';

  if (acc.includes('mask')) {
    g.fillStyle = C.navy;
    roundedBand(g, -s * 0.44, ey - s * 0.11, s * 0.85, s * 0.22, s * 0.1);
    g.fill();
    g.fillStyle = C.white;
    for (const sx of [-ex, ex]) {
      g.beginPath();
      g.ellipse(sx, ey, er * 2, er * 1.6, 0, 0, Math.PI * 2);
      g.fill();
    }
    g.fillStyle = C.navy;
  }

  // eyes
  for (const side of [-1, 1]) {
    const x = side * ex;
    if (closed) {
      g.lineWidth = lw * 0.7;
      g.beginPath();
      g.moveTo(x - er * 1.3, ey);
      g.quadraticCurveTo(x, ey + er * 0.9, x + er * 1.3, ey);
      g.stroke();
    } else if (expr === 'laugh') {
      g.lineWidth = lw * 0.7;
      g.beginPath();
      g.moveTo(x - er * 1.4, ey + er * 0.6);
      g.lineTo(x, ey - er * 0.8);
      g.lineTo(x + er * 1.4, ey + er * 0.6);
      g.stroke();
    } else {
      const big = expr === 'surprised' ? 1.25 : 1;
      g.beginPath();
      g.arc(x, ey, er * big, 0, Math.PI * 2);
      g.fill();
    }
  }
  // brows for worried / determined / taped
  if (expr === 'worried' || expr === 'taped' || expr === 'sad') {
    g.lineWidth = lw * 0.6;
    for (const side of [-1, 1]) {
      g.beginPath();
      g.moveTo(side * (ex - er * 1.6), ey - er * 3.2);
      g.lineTo(side * (ex + er * 1.2), ey - er * 2.4);
      g.stroke();
    }
  } else if (expr === 'determined') {
    g.lineWidth = lw * 0.6;
    for (const side of [-1, 1]) {
      g.beginPath();
      g.moveTo(side * (ex - er * 1.4), ey - er * 2.2);
      g.lineTo(side * (ex + er * 1.4), ey - er * 3);
      g.stroke();
    }
  }
  if (acc.includes('glasses')) {
    g.lineWidth = lw * 0.55;
    for (const side of [-1, 1]) {
      g.beginPath();
      g.arc(side * ex, ey, er * 3, 0, Math.PI * 2);
      g.stroke();
    }
    g.beginPath();
    g.moveTo(-ex + er * 3, ey);
    g.lineTo(ex - er * 3, ey);
    g.stroke();
  }

  // mouth
  const my = -s * 0.34 + look.y * 0.6;
  const mw = s * 0.13;
  g.lineWidth = lw * 0.75;
  switch (expr) {
    case 'happy':
    case 'smug':
      g.beginPath();
      g.moveTo(-mw, my - s * 0.02);
      g.quadraticCurveTo(expr === 'smug' ? mw * 0.3 : 0, my + s * 0.12, mw, my - s * 0.02);
      g.stroke();
      break;
    case 'surprised':
      g.beginPath();
      g.arc(0, my + s * 0.02, s * 0.055, 0, Math.PI * 2);
      g.stroke();
      break;
    case 'worried':
      g.beginPath();
      g.moveTo(-mw, my + s * 0.02);
      for (let i = 1; i <= 4; i++) g.lineTo(-mw + (i * mw * 2) / 4, my + (i % 2 ? -1 : 1) * s * 0.022 + s * 0.02);
      g.stroke();
      break;
    case 'sad':
      g.beginPath();
      g.moveTo(-mw, my + s * 0.06);
      g.quadraticCurveTo(0, my - s * 0.06, mw, my + s * 0.06);
      g.stroke();
      break;
    case 'laugh':
    case 'cheer': {
      g.beginPath();
      g.moveTo(-mw * 1.15, my - s * 0.03);
      g.quadraticCurveTo(0, my + s * 0.19, mw * 1.15, my - s * 0.03);
      g.closePath();
      g.fillStyle = C.navy;
      g.fill();
      g.save();
      g.clip();
      g.fillStyle = C.coral;
      g.beginPath();
      g.ellipse(0, my + s * 0.09, mw * 0.6, s * 0.05, 0, 0, Math.PI * 2);
      g.fill();
      g.restore();
      break;
    }
    case 'sleepy':
      g.beginPath();
      g.ellipse(0, my + s * 0.02, s * 0.03, s * 0.04, 0, 0, Math.PI * 2);
      g.stroke();
      break;
    case 'taped': {
      // a strip of tape with a smile drawn on in red marker
      g.save();
      g.rotate(-0.08);
      g.fillStyle = 'rgba(243,233,184,0.95)';
      g.strokeStyle = C.navy;
      g.lineWidth = lw * 0.45;
      const tw = s * 0.62, th = s * 0.2;
      tapeStrip(g, -tw / 2, my - th / 2 + s * 0.02, tw, th);
      g.strokeStyle = C.red;
      g.lineWidth = lw * 0.9;
      g.beginPath();
      g.moveTo(-mw * 1.3, my - s * 0.005);
      g.quadraticCurveTo(0, my + s * 0.13, mw * 1.3, my - s * 0.005);
      g.stroke();
      g.restore();
      break;
    }
    case 'determined':
    case 'neutral':
    default:
      g.beginPath();
      g.moveTo(-mw * 0.8, my + s * 0.02);
      g.lineTo(mw * 0.8, my + s * 0.02);
      g.stroke();
  }
  g.restore();
}

export function tapeStrip(g: G, x: number, y: number, w: number, h: number): void {
  const z = h / 4;
  g.beginPath();
  g.moveTo(x, y);
  g.lineTo(x + w, y);
  for (let i = 0; i < 4; i++) g.lineTo(x + w + (i % 2 ? 0 : z * 0.6), y + z * (i + 1));
  g.lineTo(x, y + h);
  for (let i = 3; i >= 0; i--) g.lineTo(x + (i % 2 ? 0 : -z * 0.6), y + z * i);
  g.closePath();
  g.fill();
  g.stroke();
}

function roundedBand(g: G, x: number, y: number, w: number, h: number, r: number): void {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
}

function drawCrown(g: G, s: number, lw: number): void {
  g.save();
  g.translate(-s * 0.12, -s - s * 0.02);
  g.rotate(-0.12);
  const w = s * 0.5, hgt = s * 0.26;
  g.beginPath();
  g.moveTo(-w / 2, 0);
  g.lineTo(-w / 2, -hgt);
  g.lineTo(-w / 4, -hgt * 0.45);
  g.lineTo(0, -hgt * 1.1);
  g.lineTo(w / 4, -hgt * 0.45);
  g.lineTo(w / 2, -hgt);
  g.lineTo(w / 2, 0);
  g.closePath();
  shadePaper(g, C.yellowDeep, { x: -w / 2, y: -hgt, w, h: hgt });
  g.strokeStyle = C.navy;
  g.lineWidth = lw * 0.8;
  g.lineJoin = 'round';
  g.stroke();
  g.fillStyle = C.red;
  g.beginPath();
  g.arc(0, -hgt * 0.35, s * 0.03, 0, Math.PI * 2);
  g.fill();
  g.restore();
}

function drawPartyHat(g: G, s: number, lw: number, seed: number): void {
  g.save();
  g.translate(-s * 0.1, -s + s * 0.02);
  g.rotate(-0.22);
  const w = s * 0.34, hgt = s * 0.42;
  g.beginPath();
  g.moveTo(-w / 2, 0);
  g.lineTo(0, -hgt);
  g.lineTo(w / 2, 0);
  g.closePath();
  const cols = [C.pink, C.cyan, C.lilac, C.yellow];
  shadePaper(g, cols[seed % cols.length] ?? C.pink, { x: -w / 2, y: -hgt, w, h: hgt });
  g.save();
  g.clip();
  g.strokeStyle = C.white;
  g.lineWidth = s * 0.04;
  for (let i = 1; i < 4; i++) {
    g.beginPath();
    g.moveTo(-w, -hgt * (i / 4) + s * 0.05);
    g.lineTo(w, -hgt * (i / 4) - s * 0.05);
    g.stroke();
  }
  g.restore();
  g.strokeStyle = C.navy;
  g.lineWidth = lw * 0.8;
  g.lineJoin = 'round';
  g.stroke();
  g.fillStyle = C.yellow;
  g.beginPath();
  g.arc(0, -hgt, s * 0.05, 0, Math.PI * 2);
  g.fill();
  g.stroke();
  g.restore();
}

function drawBow(g: G, s: number, lw: number): void {
  g.save();
  g.translate(-s * 0.32, -s + s * 0.04);
  g.fillStyle = C.pink;
  g.strokeStyle = C.navy;
  g.lineWidth = lw * 0.7;
  for (const side of [-1, 1]) {
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(side * s * 0.14, -s * 0.08);
    g.lineTo(side * s * 0.14, s * 0.08);
    g.closePath();
    g.fill();
    g.stroke();
  }
  g.beginPath();
  g.arc(0, 0, s * 0.035, 0, Math.PI * 2);
  g.fill();
  g.stroke();
  g.restore();
}

function drawSash(g: G, s: number, lw: number, label?: string): void {
  g.save();
  g.beginPath();
  g.rect(-s / 2, -s, s, s);
  g.clip();
  g.translate(0, -s * 0.5);
  g.rotate(-0.75);
  g.fillStyle = C.red;
  g.fillRect(-s, s * 0.05, s * 2, s * 0.16);
  g.strokeStyle = C.navy;
  g.lineWidth = lw * 0.5;
  g.strokeRect(-s, s * 0.05, s * 2, s * 0.16);
  if (label) {
    g.fillStyle = C.white;
    g.font = `800 ${Math.round(s * 0.1)}px "Baloo 2", sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(label, s * 0.12, s * 0.135);
  }
  g.restore();
}

function drawClipboard(g: G, hand: Pt, s: number, lw: number): void {
  g.save();
  g.translate(hand.x - s * 0.06, hand.y - s * 0.12);
  g.rotate(-0.12);
  const w = s * 0.34, hgt = s * 0.44;
  g.fillStyle = C.wood;
  g.strokeStyle = C.navy;
  g.lineWidth = lw * 0.7;
  g.beginPath();
  g.roundRect(-w / 2, -hgt / 2, w, hgt, s * 0.03);
  g.fill();
  g.stroke();
  g.fillStyle = C.white;
  g.fillRect(-w * 0.38, -hgt * 0.36, w * 0.76, hgt * 0.78);
  g.strokeStyle = C.grey;
  g.lineWidth = Math.max(1.5, s * 0.015);
  for (let i = 0; i < 4; i++) {
    g.beginPath();
    g.moveTo(-w * 0.28, -hgt * 0.2 + i * hgt * 0.15);
    g.lineTo(w * (i === 3 ? 0.05 : 0.28), -hgt * 0.2 + i * hgt * 0.15);
    g.stroke();
  }
  g.fillStyle = C.grey;
  g.strokeStyle = C.navy;
  g.lineWidth = lw * 0.6;
  g.beginPath();
  g.roundRect(-w * 0.2, -hgt / 2 - s * 0.03, w * 0.4, s * 0.07, s * 0.02);
  g.fill();
  g.stroke();
  g.restore();
}

function drawKeyProp(g: G, hand: Pt, s: number, lw: number): void {
  g.save();
  g.translate(hand.x, hand.y);
  g.rotate(0.6);
  g.fillStyle = C.yellowDeep;
  g.strokeStyle = C.navy;
  g.lineWidth = lw * 0.6;
  g.beginPath();
  g.arc(0, -s * 0.07, s * 0.07, 0, Math.PI * 2);
  g.fill();
  g.stroke();
  g.beginPath();
  g.rect(-s * 0.02, 0, s * 0.04, s * 0.18);
  g.fill();
  g.stroke();
  g.restore();
}
