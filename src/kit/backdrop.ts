/**
 * Act backdrops: the desk-town of Tabletop. A wall lit by the desk-lamp "sun", a skyline of
 * pencil-pot towers and book-stack blocks, drifting paper clouds and a desk surface with a
 * ruler road. Static layers are cached per theme at device resolution.
 */
import { sprites } from '../engine/assets';
import { hashNoise } from '../engine/rng';
import { H, W, setBarPainter, type ScreenInfo } from '../engine/stage';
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

/**
 * Backdrop sprite ids from public/assets/manifest.json, per theme (first one found wins).
 * Swapping in new art: add the image to public/assets/backdrops/ and the manifest under one of
 * these ids (or put a new id first in the list). Nothing else changes: the composite cache, the
 * letterbox bar colours (sampled from the image edges) and the WebP build are all keyed by
 * sprite id. With no image the code-drawn town is used.
 */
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
/** Composited sprite backdrops (sprite + wash) are big, so keep only the most recent few. */
const MAX_SPRITE_LAYERS = 6;
let spriteCacheOn = true;

/**
 * Debug/perf switch: false draws sprite backdrops straight from the image every frame (the old
 * path) instead of from the cached, device-resolution composite. Used for the frame-cost check.
 */
export function setBackdropCache(on: boolean): void {
  spriteCacheOn = on;
}

/** Called by the app on resize so cached layers stay sharp. */
export function setBackdropResolution(scale: number): void {
  const s = Math.max(0.5, Math.min(2, Math.round(scale * 4) / 4));
  if (s !== pixelScale) {
    pixelScale = s;
    cache.clear();
  }
}

function makeCanvas(w: number, h: number): Layer | null {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
  if (typeof document === 'undefined') return null;
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  return cv;
}

function layer(key: string, paint: (g: G) => void, lru = false): Layer | null {
  const k = `${key}@${pixelScale}`;
  const hit = cache.get(k);
  if (hit) {
    if (lru) {
      cache.delete(k);
      cache.set(k, hit);
    }
    return hit;
  }
  const cv = makeCanvas(Math.round(W * pixelScale), Math.round(H * pixelScale));
  if (!cv) return null;
  const g = cv.getContext('2d') as G | null;
  if (!g) return null;
  g.scale(pixelScale, pixelScale);
  paint(g);
  cache.set(k, cv);
  if (lru) {
    const big = [...cache.keys()].filter((x) => x.startsWith('spr|'));
    for (let i = 0; i < big.length - MAX_SPRITE_LAYERS; i++) cache.delete(big[i]);
  }
  return cv;
}

function washFill(theme: ActTheme, a: number): string {
  return theme === 'night' ? `rgba(15,18,38,${a})` : `rgba(255,250,235,${a})`;
}

export function drawBackdrop(g: G, theme: ActTheme, o: BackdropOptions = {}): void {
  const t = o.t ?? 0;
  const pan = o.pan ?? 0;
  const ground = o.ground ?? GROUND_Y;
  const sprite = o.sprite ? sprites.get(o.sprite) : sprites.first(...BACKDROP_SPRITES[theme]);
  if (sprite) {
    // A painted backdrop is fully static: composite it with its wash once, at device
    // resolution, and blit that every frame (one 1:1 copy instead of a scaled 2560×1440 draw
    // plus a full-screen blend).
    const dim = o.dim ?? 0;
    const cached = spriteCacheOn
      ? layer(`spr|${sprite.id}|${theme}|${dim}`, (c) => {
        c.drawImage(sprite.img, 0, 0, W, H);
        if (dim) {
          c.fillStyle = washFill(theme, dim);
          c.fillRect(0, 0, W, H);
        }
      }, true)
      : null;
    if (cached) {
      g.drawImage(cached as CanvasImageSource, 0, 0, W, H);
      return;
    }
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
    g.fillStyle = washFill(theme, o.dim);
    g.fillRect(0, 0, W, H);
  }
}

// ---------------------------------------------------------------- figure/ground wash for play

/**
 * Extra paper wash the harness lays over the act backdrop during play (on top of the run
 * scene's light `dim`), so interactive props separate from the busy town. `base` is uniform;
 * `band` is added across the skyline band (y ≈ 110–520) where the town is busiest and most
 * props sit, fading out towards the HUD strip and the desk front. Tuned per act from
 * screenshots: the coral wall needs the most (coral props on coral), mint the least.
 */
export const PLAY_WASH: Record<ActTheme, { base: number; band: number }> = {
  mint: { base: 0.1, band: 0.16 },
  yellow: { base: 0.12, band: 0.2 },
  coral: { base: 0.14, band: 0.24 },
  sky: { base: 0.1, band: 0.14 },
  night: { base: 0.1, band: 0.14 },
  paper: { base: 0, band: 0.1 },
};

/**
 * Retune the play wash (e.g. when calmer backdrop art lands, a lighter wash will do):
 *   tunePlayWash('coral', { base: 0.08, band: 0.1 });   tunePlayWash('all', { base: 0, band: 0 });
 * Cached wash layers are keyed by the values, so changes show on the next frame.
 */
export function tunePlayWash(theme: ActTheme | 'all', w: Partial<{ base: number; band: number }>): void {
  for (const k of theme === 'all' ? (Object.keys(PLAY_WASH) as ActTheme[]) : [theme]) PLAY_WASH[k] = { ...PLAY_WASH[k], ...w };
}

/** Draw the play wash for a theme (cached; one blit per frame). `strength` scales it (0 = off). */
export function drawPlayWash(g: G, theme: ActTheme, strength = 1): void {
  const w = PLAY_WASH[theme];
  if (!w || strength <= 0) return;
  const base = w.base * strength, band = w.band * strength;
  const lay = layer(`wash|${theme}|${strength}|${base}|${band}`, (c) => {
    const gr = c.createLinearGradient(0, 0, 0, H);
    const stops: [number, number][] = [[0, 0], [60, 0.15], [110, 0.85], [160, 1], [470, 1], [540, 0.6], [620, 0.2], [720, 0]];
    for (const [y, k] of stops) gr.addColorStop(y / H, washFill(theme, base + band * k));
    c.fillStyle = gr;
    c.fillRect(0, 0, W, H);
  });
  if (lay) g.drawImage(lay as CanvasImageSource, 0, 0, W, H);
}

// ---------------------------------------------------------------- letterbox bars

/** Resolve a scene's `bar` (a THEMES[...].bar colour, or a theme name) to a theme. */
export function themeForBar(style: string | null): ActTheme | null {
  if (!style) return null;
  if (style in THEMES) return style as ActTheme;
  const s = style.toLowerCase();
  for (const k of Object.keys(THEMES) as ActTheme[]) if (THEMES[k].bar.toLowerCase() === s) return k;
  return null;
}

interface EdgeColours { left: string[]; right: string[]; top: string; bottom: string }
const edgeCache = new Map<string, EdgeColours>();
const ROWS = 24;

function hex(r: number, g: number, b: number): string {
  return `#${((1 << 24) | (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(b)).toString(16).slice(1)}`;
}

/** Average colours along the backdrop's edges, so the bars continue the wall and the desk. */
function edgeColours(theme: ActTheme): EdgeColours {
  const sprite = sprites.first(...BACKDROP_SPRITES[theme]);
  const key = `${theme}|${sprite?.id ?? 'code'}`;
  const hit = edgeCache.get(key);
  if (hit) return hit;
  const th = THEMES[theme];
  const ground = GROUND_Y / H;
  const row = (k: number) => (k < ground ? mix(th.wall, th.wallDeep, k / ground) : mix(th.desk, th.deskDeep, (k - ground) / (1 - ground)));
  const left = Array.from({ length: ROWS }, (_, i) => row((i + 0.5) / ROWS));
  let out: EdgeColours = { left, right: left.slice(), top: th.wall, bottom: th.deskDeep };
  try {
    const cv = makeCanvas(32, ROWS);
    const c = cv?.getContext('2d') as G | null | undefined;
    if (cv && c && sprite) {
      c.drawImage(sprite.img, 0, 0, 32, ROWS);
      const d = c.getImageData(0, 0, 32, ROWS).data;
      const avg = (x0: number, x1: number, y0: number, y1: number) => {
        let r = 0, gg = 0, b = 0, n = 0;
        for (let y = y0; y < y1; y++)
          for (let x = x0; x < x1; x++) {
            const i = (y * 32 + x) * 4;
            r += d[i];
            gg += d[i + 1];
            b += d[i + 2];
            n++;
          }
        return hex(r / n, gg / n, b / n);
      };
      // smooth over a few rows and lean towards the palette, so a ruler or a roof touching the
      // edge doesn't turn into a stripe running across the whole bar
      const soft = (x0: number, x1: number) =>
        Array.from({ length: ROWS }, (_, y) => mix(avg(x0, x1, Math.max(0, y - 2), Math.min(ROWS, y + 3)), row((y + 0.5) / ROWS), 0.35));
      out = {
        left: soft(0, 4),
        right: soft(28, 32),
        top: avg(0, 32, 0, 1),
        bottom: avg(0, 32, ROWS - 1, ROWS),
      };
    }
  } catch {
    /* no readable canvas: keep the palette colours */
  }
  edgeCache.set(key, out);
  return out;
}

let barLayer: { key: string; cv: Layer } | null = null;

/**
 * Paint the letterbox bars: the act's wall and desk carried on past the stage edge, with
 * paper grain, a gentle darkening away from the stage and a soft contact shadow where the
 * stage "sheet" sits on them. Cached per canvas size and theme; each frame is a few blits.
 * Scenes whose `bar` is not a theme colour get that colour flat (the old behaviour).
 */
export function paintBars(g: G, info: ScreenInfo, style: string | null): void {
  const theme = themeForBar(style);
  if (!theme) {
    g.fillStyle = style ?? C.navy;
    for (const b of info.bars) g.fillRect(b.x, b.y, b.w, b.h);
    return;
  }
  const { width, height, dpr, stage } = info;
  const key = `${theme}|${width}x${height}@${dpr}|${stage.x},${stage.y},${stage.scale}|${sprites.first(...BACKDROP_SPRITES[theme])?.id ?? ''}`;
  if (!barLayer || barLayer.key !== key) {
    const cv = makeCanvas(Math.max(1, Math.round(width * dpr)), Math.max(1, Math.round(height * dpr)));
    const c = cv?.getContext('2d') as G | null | undefined;
    if (!cv || !c) return;
    c.scale(dpr, dpr);
    paintBarLayer(c, info, theme);
    barLayer = { key, cv };
  }
  const cv = barLayer.cv as CanvasImageSource;
  g.save();
  g.setTransform(1, 0, 0, 1, 0, 0);
  for (const b of info.bars) {
    const x = Math.round(b.x * dpr), y = Math.round(b.y * dpr), w = Math.round(b.w * dpr), h = Math.round(b.h * dpr);
    if (w > 0 && h > 0) g.drawImage(cv, x, y, w, h, x, y, w, h);
  }
  g.restore();
}

function paintBarLayer(c: G, info: ScreenInfo, theme: ActTheme): void {
  const { width, height, stage } = info;
  const e = edgeColours(theme);
  const sx0 = stage.x, sy0 = stage.y, sx1 = stage.x + stage.w, sy1 = stage.y + stage.h;
  // side bars carry each edge row outwards: wall above the desk line, desk below
  const vert = (cols: string[]) => {
    const gr = c.createLinearGradient(0, sy0, 0, sy1);
    cols.forEach((col, i) => gr.addColorStop((i + 0.5) / cols.length, col));
    return gr;
  };
  if (sx0 > 0) {
    c.fillStyle = vert(e.left);
    c.fillRect(0, sy0, sx0, sy1 - sy0);
  }
  if (sx1 < width) {
    c.fillStyle = vert(e.right);
    c.fillRect(sx1, sy0, width - sx1, sy1 - sy0);
  }
  // top / bottom bars (portrait phones, 4:3 tablets): the wall above, the desk below
  if (sy0 > 0) {
    c.fillStyle = e.top;
    c.fillRect(0, 0, width, sy0);
  }
  if (sy1 < height) {
    c.fillStyle = e.bottom;
    c.fillRect(0, sy1, width, height - sy1);
  }
  // paper grain at the stage's scale
  const p = grainPattern(c);
  if (p) {
    c.save();
    const k = Math.max(0.35, stage.scale);
    c.scale(k, k);
    c.globalAlpha = 0.45;
    c.fillStyle = p;
    c.fillRect(0, 0, width / k, height / k);
    c.restore();
  }
  // darken gently away from the stage, so the stage stays the brightest thing on screen
  const fade = (x0: number, y0: number, x1: number, y1: number, rx: number, ry: number, rw: number, rh: number) => {
    const gr = c.createLinearGradient(x0, y0, x1, y1);
    gr.addColorStop(0, 'rgba(27,33,64,0)');
    gr.addColorStop(1, 'rgba(27,33,64,0.2)');
    c.fillStyle = gr;
    c.fillRect(rx, ry, rw, rh);
  };
  if (sx0 > 0) fade(sx0, 0, 0, 0, 0, 0, sx0, height);
  if (sx1 < width) fade(sx1, 0, width, 0, sx1, 0, width - sx1, height);
  if (sy0 > 0) fade(0, sy0, 0, 0, 0, 0, width, sy0);
  if (sy1 < height) fade(0, sy1, 0, height, 0, sy1, width, height - sy1);
  // the stage sheet's soft contact shadow on the bars
  c.save();
  c.shadowColor = 'rgba(27,33,64,0.4)';
  c.shadowBlur = Math.max(6, 22 * stage.scale);
  c.shadowOffsetY = Math.max(2, 6 * stage.scale);
  c.fillStyle = 'rgba(27,33,64,0.5)';
  c.fillRect(sx0, sy0, sx1 - sx0, sy1 - sy0);
  c.restore();
  // only the bars are ever blitted from this layer, so the stage area can stay empty
  c.clearRect(sx0, sy0, sx1 - sx0, sy1 - sy0);
}

setBarPainter(paintBars);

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
