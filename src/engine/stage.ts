/** Fixed 1280×720 logical stage, letterboxed into whatever box the page gives us, DPR-aware. */
export const W = 1280;
export const H = 720;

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
