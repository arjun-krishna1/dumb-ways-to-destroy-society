/**
 * Act backdrops: the desk-town of Tabletop. A wall lit by the desk-lamp "sun", a skyline of
 * pencil-pot towers and book-stack blocks, drifting paper clouds and a desk surface with a
 * ruler road. Static layers are cached per theme at device resolution.
 */
import { sprites } from '../engine/assets';
import { hashNoise } from '../engine/rng';
import { H, W } from '../engine/stage';
import { C, THEMES, type ActTheme } from './palette';
import { grainPattern, paperShape, roundRectPoints, circlePoints, type G } from './paper';

export const GROUND_Y = 540;

export interface BackdropOptions {
  /** Seconds, for drifting clouds. */
  t?: number;
  /** Horizontal camera offset for parallax (px). */
  pan?: number;
  /** Hide the skyline for busy games (default false). */
  plain?: boolean;
  /** y of the desk edge (default 540). */
  ground?: number;
  /** Use this backdrop sprite id instead of the theme's (e.g. 'bg-title'). */
  sprite?: string;
  /** 0..1 paper wash over the backdrop so gameplay reads on top of busy art. */
  dim?: number;
}

/** Backdrop sprite ids from public/assets/manifest.json, per theme. */
export const BACKDROP_SPRITES: Record<ActTheme, string[]> = {
  mint: ['bg-act1', 'backdrop-mint'],
  yellow: ['bg-act2', 'backdrop-yellow'],
  coral: ['bg-act3', 'backdrop-coral'],
  sky: ['bg-ending-good', 'backdrop-sky'],
  night: ['bg-ending-bad', 'backdrop-night'],
  paper: ['backdrop-paper'],
};

type Layer = HTMLCanvasElement | OffscreenCanvas;
const cache = new Map<string, Layer>();
let pixelScale = 1;

/** Called by the app on resize so cached layers stay sharp. */
export function setBackdropResolution(scale: number): void {
  const s = Math.max(0.5, Math.min(2, Math.round(scale * 4) / 4));
  if (s !== pixelScale) {
    pixelScale = s;
    cache.clear();
  }
}

function layer(key: string, paint: (g: G) => void): Layer | null {
  const k = `${key}@${pixelScale}`;
  const hit = cache.get(k);
  if (hit) return hit;
  let cv: Layer;
  const w = Math.round(W * pixelScale), h = Math.round(H * pixelScale);
  if (typeof OffscreenCanvas !== 'undefined') cv = new OffscreenCanvas(w, h);
  else {
    cv = document.createElement('canvas');
    cv.width = w;
    cv.height = h;
  }
  const g = cv.getContext('2d') as G | null;
  if (!g) return null;
  g.scale(pixelScale, pixelScale);
  paint(g);
  cache.set(k, cv);
  return cv;
}

export function drawBackdrop(g: G, theme: ActTheme, o: BackdropOptions = {}): void {
  const t = o.t ?? 0;
  const pan = o.pan ?? 0;
  const ground = o.ground ?? GROUND_Y;
  const sprite = o.sprite ? sprites.get(o.sprite) : sprites.first(...BACKDROP_SPRITES[theme]);
  if (sprite) {
    g.drawImage(sprite.img, 0, 0, W, H);
  } else {
    const wall = layer(`wall-${theme}-${ground}`, (c) => paintWall(c, theme, ground));
    if (wall) g.drawImage(wall as CanvasImageSource, 0, 0, W, H);
    if (!o.plain) {
      const sky = layer(`sky-${theme}-${ground}`, (c) => paintSkyline(c, theme, ground));
      if (sky) g.drawImage(sky as CanvasImageSource, -pan * 0.25 - 20, 0, W + 40, H);
    }
  }
  if (!sprite) {
    drawClouds(g, theme, t, pan, ground);
    const desk = layer(`desk-${theme}-${ground}`, (c) => paintDesk(c, theme, ground));
    if (desk) g.drawImage(desk as CanvasImageSource, 0, 0, W, H);
  }
  if (o.dim) {
    g.fillStyle = theme === 'night' ? `rgba(15,18,38,${o.dim})` : `rgba(255,250,235,${o.dim})`;
    g.fillRect(0, 0, W, H);
  }
}

function paintWall(g: G, theme: ActTheme, ground: number): void {
  const th = THEMES[theme];
  const gr = g.createLinearGradient(0, 0, 0, ground);
  gr.addColorStop(0, th.wall);
  gr.addColorStop(1, th.wallDeep);
  g.fillStyle = gr;
  g.fillRect(0, 0, W, ground + 4);
  // the desk lamp is the sun: a warm pool of light, top right
  const lx = 1080, ly = 40;
  const glow = g.createRadialGradient(lx, ly + 60, 20, lx, ly + 60, 620);
  glow.addColorStop(0, theme === 'night' ? 'rgba(255,213,102,0.10)' : 'rgba(255,247,219,0.55)');
  glow.addColorStop(1, 'rgba(255,247,219,0)');
  g.fillStyle = glow;
  g.fillRect(0, 0, W, ground);
  const p = grainPattern(g);
  if (p) {
    g.fillStyle = p;
    g.fillRect(0, 0, W, ground);
  }
  // lamp
  g.save();
  g.lineCap = 'round';
  g.strokeStyle = C.navy;
  g.lineWidth = 10;
  g.beginPath();
  g.moveTo(1300, -20);
  g.lineTo(1210, 28);
  g.lineTo(1130, -10);
  g.stroke();
  g.lineWidth = 5;
  g.strokeStyle = th.bar;
  g.stroke();
  paperShape(g, [{ x: 1060, y: 8 }, { x: 1150, y: -40 }, { x: 1180, y: 20 }, { x: 1110, y: 72 }], {
    fill: theme === 'night' ? C.grey : C.coralDeep, lineWidth: 4, seed: 5, lift: 4,
  });
  g.fillStyle = theme === 'night' ? 'rgba(255,213,102,0.4)' : C.yellow;
  g.beginPath();
  g.ellipse(1083, 42, 30, 14, -0.9, 0, Math.PI * 2);
  g.fill();
  g.restore();
}

function paintSkyline(g: G, theme: ActTheme, ground: number): void {
  const th = THEMES[theme];
  const tint = theme === 'night' ? 'rgba(255,255,255,0.06)' : 'rgba(255,255,255,0.35)';
  const base = ground + 2;
  g.save();
  g.globalAlpha = theme === 'night' ? 0.8 : 0.9;
  const items: [string, number, number, number][] = [
    // kind, x, width, height
    ['pot', 70, 110, 190], ['books', 210, 150, 120], ['pot', 380, 90, 240], ['glue', 500, 60, 170],
    ['books', 600, 180, 90], ['pot', 820, 120, 210], ['tape', 980, 150, 110], ['pot', 1150, 100, 260],
  ];
  for (const [kind, x, w, h] of items) {
    const top = base - h;
    const fill = mix(th.wallDeep, th.deskDeep, 0.35);
    if (kind === 'pot') {
      // pencils sticking out
      for (let i = 0; i < 4; i++) {
        const px = x + 16 + i * ((w - 32) / 3);
        const ph = 50 + hashNoise(x, i) * 70;
        const cols = [C.yellow, C.coral, C.lilac, C.cyan];
        paperShape(g, [{ x: px - 9, y: top }, { x: px - 9, y: top - ph }, { x: px, y: top - ph - 18 }, { x: px + 9, y: top - ph }, { x: px + 9, y: top }], {
          fill: mix(cols[i % 4], th.wallDeep, 0.45), lineWidth: 3, shadow: 0.4, seed: x + i, sheen: false, outline: 'rgba(27,33,64,0.55)',
        });
      }
      paperShape(g, roundRectPoints(x, top, w, h, 8, 30), { fill, lineWidth: 3.5, shadow: 0.5, seed: x, outline: 'rgba(27,33,64,0.6)' });
      windows(g, x, top, w, h, tint);
    } else if (kind === 'books') {
      const n = 3;
      for (let i = 0; i < n; i++) {
        const bh = h / n;
        const off = (hashNoise(x, i) - 0.5) * 24;
        const cols = [C.coral, C.lilac, C.yellow];
        paperShape(g, roundRectPoints(x + off, base - bh * (i + 1), w - Math.abs(off), bh, 4, 30), {
          fill: mix(cols[i], th.wallDeep, 0.5), lineWidth: 3.5, shadow: 0.4, seed: x + i * 7, outline: 'rgba(27,33,64,0.6)',
        });
        g.fillStyle = tint;
        g.fillRect(x + off + 12, base - bh * (i + 1) + bh * 0.35, w * 0.5, 6);
      }
    } else if (kind === 'glue') {
      paperShape(g, roundRectPoints(x, top + 30, w, h - 30, 10, 26), { fill, lineWidth: 3.5, shadow: 0.4, seed: x, outline: 'rgba(27,33,64,0.6)' });
      paperShape(g, roundRectPoints(x + 6, top, w - 12, 36, 12, 20), { fill: mix(C.cyan, th.wallDeep, 0.5), lineWidth: 3.5, shadow: 0.4, seed: x + 1, outline: 'rgba(27,33,64,0.6)' });
      windows(g, x, top + 30, w, h - 30, tint);
    } else if (kind === 'tape') {
      paperShape(g, circlePoints(x + w / 2, base - h / 2, w / 2, h / 2, 20), { fill, lineWidth: 3.5, shadow: 0.4, seed: x, outline: 'rgba(27,33,64,0.6)' });
      paperShape(g, circlePoints(x + w / 2, base - h / 2, w / 5, h / 5, 12), { fill: th.wall, lineWidth: 3, shadow: 0, seed: x + 3, outline: 'rgba(27,33,64,0.6)' });
    }
  }
  g.restore();
}

function windows(g: G, x: number, top: number, w: number, h: number, tint: string): void {
  g.fillStyle = tint;
  const cols = Math.max(1, Math.floor((w - 20) / 30));
  const rows = Math.max(1, Math.floor((h - 40) / 42));
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      if (hashNoise(x + c, r) < 0.35) continue;
      g.fillRect(x + 14 + c * 30, top + 22 + r * 42, 14, 18);
    }
}

function paintDesk(g: G, theme: ActTheme, ground: number): void {
  const th = THEMES[theme];
  const gr = g.createLinearGradient(0, ground, 0, H);
  gr.addColorStop(0, th.desk);
  gr.addColorStop(1, th.deskDeep);
  g.fillStyle = gr;
  g.fillRect(0, ground, W, H - ground);
  const p = grainPattern(g);
  if (p) {
    g.fillStyle = p;
    g.fillRect(0, ground, W, H - ground);
  }
  // desk edge: light lip + shadow line where the wall meets the desk
  g.fillStyle = 'rgba(27,33,64,0.16)';
  g.fillRect(0, ground, W, 10);
  g.fillStyle = 'rgba(255,255,255,0.35)';
  g.fillRect(0, ground + 10, W, 3);
  // ruler road along the back of the desk
  const ry = ground + 16, rh = 30;
  g.fillStyle = theme === 'night' ? '#3A4066' : 'rgba(255,240,190,0.9)';
  g.fillRect(-10, ry, W + 20, rh);
  g.strokeStyle = 'rgba(27,33,64,0.55)';
  g.lineWidth = 2.5;
  g.strokeRect(-10, ry, W + 20, rh);
  g.lineWidth = 2;
  for (let x = 8, i = 0; x < W; x += 16, i++) {
    const len = i % 10 === 0 ? 16 : i % 5 === 0 ? 11 : 6;
    g.beginPath();
    g.moveTo(x, ry);
    g.lineTo(x, ry + len);
    g.stroke();
  }
  // a few pencil shavings and paper scraps for texture
  for (let i = 0; i < 7; i++) {
    const x = hashNoise(i, 4) * W, y = ground + 70 + hashNoise(i, 8) * (H - ground - 120);
    g.save();
    g.translate(x, y);
    g.rotate(hashNoise(i, 2) * 6);
    g.fillStyle = 'rgba(255,255,255,0.18)';
    g.beginPath();
    g.ellipse(0, 0, 10 + hashNoise(i, 1) * 12, 4, 0, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }
}

function drawClouds(g: G, theme: ActTheme, t: number, pan: number, ground: number): void {
  const fill = theme === 'night' ? 'rgba(255,255,255,0.08)' : 'rgba(255,255,255,0.75)';
  for (let i = 0; i < 3; i++) {
    const speed = 8 + i * 5;
    const span = W + 400;
    const x = ((hashNoise(i, 11) * span + t * speed - pan * (0.1 + i * 0.05)) % span) - 200;
    const y = 70 + i * 70 + hashNoise(i, 3) * 30;
    if (y > ground - 120) continue;
    const s = 0.7 + hashNoise(i, 5) * 0.5;
    g.save();
    g.translate(x, y);
    g.scale(s, s);
    g.fillStyle = 'rgba(27,33,64,0.06)';
    cloudPath(g, 4, 8);
    g.fill();
    g.fillStyle = fill;
    cloudPath(g, 0, 0);
    g.fill();
    g.strokeStyle = theme === 'night' ? 'rgba(255,255,255,0.15)' : 'rgba(27,33,64,0.3)';
    g.lineWidth = 3;
    g.stroke();
    g.restore();
  }
}

function cloudPath(g: G, dx: number, dy: number): void {
  g.beginPath();
  g.moveTo(-80 + dx, 20 + dy);
  g.bezierCurveTo(-100 + dx, -10 + dy, -60 + dx, -30 + dy, -40 + dx, -16 + dy);
  g.bezierCurveTo(-30 + dx, -50 + dy, 20 + dx, -50 + dy, 30 + dx, -20 + dy);
  g.bezierCurveTo(60 + dx, -36 + dy, 100 + dx, -6 + dy, 80 + dx, 20 + dy);
  g.closePath();
}

/** Mix two #rrggbb colours. */
export function mix(a: string, b: string, k: number): string {
  const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
  const ch = (n: number, s: number) => (n >> s) & 255;
  const m = (s: number) => Math.round(ch(pa, s) + (ch(pb, s) - ch(pa, s)) * k);
  return `#${((1 << 24) | (m(16) << 16) | (m(8) << 8) | m(0)).toString(16).slice(1)}`;
}
