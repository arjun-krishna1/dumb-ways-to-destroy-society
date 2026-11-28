/**
 * Fixed 1280×720 logical stage, letterboxed into whatever box the page gives us, DPR-aware.
 *
 * Screen-space API (additive; see docs/MICROGAME_API.md §13). Everything outside the stage
 * rect is "the bars". By default the bars are painted with the current scene's act wall/desk
 * colour and paper grain (kit/backdrop.ts registers the painter). To draw UI in the bars
 * (portrait HUD, rotate strip...) use, in CSS pixels relative to the canvas:
 *   stage.viewport        { width, height, dpr }
 *   stage.stageRect       { x, y, w, h, scale } where the 1280×720 stage sits
 *   stage.bars            [{ side: 'top'|'bottom'|'left'|'right', x, y, w, h }]
 *   stage.addScreenLayer(fn, order?) → remove()   fn(g, info) runs every frame after the stage
 *   stage.drawScreen(fn)  run fn(g, info) once, now (after stage.end())
 *   stage.stageToScreen(x, y) / stage.screenToStage(x, y)
 * The logical stage, its scale and input mapping are unchanged by any of this.
 */
export const W = 1280;
export const H = 720;

export interface ScreenRect { x: number; y: number; w: number; h: number }
export type BarSide = 'top' | 'bottom' | 'left' | 'right';
export interface BarRect extends ScreenRect { side: BarSide }
export interface ScreenInfo {
  /** Canvas size in CSS px, and the device pixel ratio used for the backing store. */
  width: number;
  height: number;
  dpr: number;
  /** Where the logical stage sits, in CSS px; `scale` = CSS px per logical px. */
  stage: ScreenRect & { scale: number };
  /** Letterbox bars around the stage (empty when the stage fills the canvas). */
  bars: BarRect[];
  /** Taller than wide. */
  portrait: boolean;
}
/** fn draws with a CSS-pixel transform (dpr already applied), unclipped. */
export type ScreenLayer = (g: CanvasRenderingContext2D, info: ScreenInfo) => void;
/** Paints the bars. `style` is the current scene's `bar` (a THEMES[...].bar colour or a theme name) or the stage's override. */
export type BarPainter = (g: CanvasRenderingContext2D, info: ScreenInfo, style: string | null) => void;

/** Written by SceneManager.draw each frame so the stage knows which scene's bars to paint. */
export const screenHints: { bar: string | null } = { bar: null };
let barPainter: BarPainter | null = null;
/** Registered by kit/backdrop.ts. Pass null to go back to flat bars. */
export function setBarPainter(p: BarPainter | null): void {
  barPainter = p;
}

export class Stage {
  readonly canvas: HTMLCanvasElement;
  readonly g: CanvasRenderingContext2D;
  /** CSS pixels per logical pixel. */
  scale = 1;
  /** Stage origin inside the canvas, in CSS pixels. */
  offsetX = 0;
  offsetY = 0;
  cssW = W;
  cssH = H;
  dpr = 1;
  private observer?: ResizeObserver;
  /** Override the bar style for every scene (a theme name like 'coral' or a colour); null = follow the scene. */
  barStyle: string | null = null;
  private layers: { fn: ScreenLayer; order: number }[] = [];

  constructor(private host: HTMLElement) {
    this.canvas = document.createElement('canvas');
    this.canvas.tabIndex = 0;
    this.canvas.setAttribute('aria-label', 'Totally Under Control game');
    this.canvas.setAttribute('role', 'application');
    host.appendChild(this.canvas);
    const g = this.canvas.getContext('2d', { alpha: false });
    if (!g) throw new Error('Canvas 2D unavailable');
    this.g = g;
    this.resize();
    if ('ResizeObserver' in window) {
      this.observer = new ResizeObserver(() => this.resize());
      this.observer.observe(host);
    }
    window.addEventListener('resize', () => this.resize());
    window.addEventListener('orientationchange', () => setTimeout(() => this.resize(), 120));
  }

  resize(): void {
    const r = this.host.getBoundingClientRect();
    const cssW = Math.max(1, r.width || window.innerWidth);
    const cssH = Math.max(1, r.height || window.innerHeight);
    // Cap DPR at 2: beyond that the fill-rate cost on phones outweighs the sharpness.
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.cssW = cssW;
    this.cssH = cssH;
    this.dpr = dpr;
    this.scale = Math.min(cssW / W, cssH / H);
    this.offsetX = (cssW - W * this.scale) / 2;
    this.offsetY = (cssH - H * this.scale) / 2;
    const bw = Math.round(cssW * dpr), bh = Math.round(cssH * dpr);
    if (this.canvas.width !== bw || this.canvas.height !== bh) {
      this.canvas.width = bw;
      this.canvas.height = bh;
    }
  }

  /** Clear the whole canvas (bars included), then set the logical transform and clip to the stage. */
  begin(barColour: string): CanvasRenderingContext2D {
    const g = this.g;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = barColour;
    g.fillRect(0, 0, this.canvas.width, this.canvas.height);
    const s = this.scale * this.dpr;
    g.setTransform(s, 0, 0, s, this.offsetX * this.dpr, this.offsetY * this.dpr);
    g.save();
    g.beginPath();
    g.rect(0, 0, W, H);
    g.clip();
    return g;
  }

  end(): void {
    this.g.restore();
    const info = this.screenInfo();
    if (barPainter && info.bars.length) {
      const style = this.barStyle ?? screenHints.bar;
      this.drawScreen((g) => barPainter?.(g, info, style), info);
    }
    for (const l of this.layers) this.drawScreen(l.fn, info);
  }

  /** Canvas size in CSS px and the DPR. */
  get viewport(): { width: number; height: number; dpr: number } {
    return { width: this.cssW, height: this.cssH, dpr: this.dpr };
  }

  /** The stage's rectangle in CSS px (relative to the canvas) and its scale. */
  get stageRect(): ScreenRect & { scale: number } {
    return { x: this.offsetX, y: this.offsetY, w: W * this.scale, h: H * this.scale, scale: this.scale };
  }

  /** The letterbox bars in CSS px. Edges snap to device pixels so they never cover the stage. */
  get bars(): BarRect[] {
    const d = this.dpr, out: BarRect[] = [];
    const x0 = Math.floor(this.offsetX * d) / d, y0 = Math.floor(this.offsetY * d) / d;
    const x1 = Math.ceil((this.offsetX + W * this.scale) * d) / d, y1 = Math.ceil((this.offsetY + H * this.scale) * d) / d;
    if (y0 > 0) out.push({ side: 'top', x: 0, y: 0, w: this.cssW, h: y0 });
    if (y1 < this.cssH) out.push({ side: 'bottom', x: 0, y: y1, w: this.cssW, h: this.cssH - y1 });
    if (x0 > 0) out.push({ side: 'left', x: 0, y: y0, w: x0, h: y1 - y0 });
    if (x1 < this.cssW) out.push({ side: 'right', x: x1, y: y0, w: this.cssW - x1, h: y1 - y0 });
    return out;
  }

  screenInfo(): ScreenInfo {
    return { width: this.cssW, height: this.cssH, dpr: this.dpr, stage: this.stageRect, bars: this.bars, portrait: this.cssH > this.cssW };
  }

  /**
   * Draw in screen space (CSS px, unclipped) right now. Call it after `end()` (or from a
   * screen layer); it saves/restores the context and leaves the stage transform alone.
   */
  drawScreen(fn: ScreenLayer, info: ScreenInfo = this.screenInfo()): void {
    const g = this.g;
    g.save();
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    try {
      fn(g, info);
    } finally {
      g.restore();
    }
  }

  /** Draw `fn` every frame after the stage and the bars (lower `order` first). Returns a remover. */
  addScreenLayer(fn: ScreenLayer, order = 0): () => void {
    const entry = { fn, order };
    this.layers.push(entry);
    this.layers.sort((a, b) => a.order - b.order);
    return () => {
      this.layers = this.layers.filter((l) => l !== entry);
    };
  }

  /** Logical stage coordinates → CSS px relative to the canvas. */
  stageToScreen(x: number, y: number): { x: number; y: number } {
    return { x: this.offsetX + x * this.scale, y: this.offsetY + y * this.scale };
  }

  /** CSS px relative to the canvas → logical stage coordinates (may fall outside 0..1280 / 0..720 in the bars). */
  screenToStage(x: number, y: number): { x: number; y: number } {
    return { x: (x - this.offsetX) / this.scale, y: (y - this.offsetY) / this.scale };
  }

  /** Viewport client coordinates → logical stage coordinates. */
  toLogical(clientX: number, clientY: number): { x: number; y: number } {
    const r = this.canvas.getBoundingClientRect();
    return { x: (clientX - r.left - this.offsetX) / this.scale, y: (clientY - r.top - this.offsetY) / this.scale };
  }

  /** Logical stage coordinates → viewport client coordinates (used by bots). */
  toClient(x: number, y: number): { x: number; y: number } {
    const r = this.canvas.getBoundingClientRect();
    return { x: r.left + this.offsetX + x * this.scale, y: r.top + this.offsetY + y * this.scale };
  }

  /** True when the stage is letterboxed top/bottom by a meaningful amount (portrait phones). */
  get tallBars(): boolean {
    return this.offsetY > 40;
  }
}
