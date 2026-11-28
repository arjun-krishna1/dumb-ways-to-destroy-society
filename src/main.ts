import './page.css';
import { sprites } from './engine/assets';
import { loadFonts } from './engine/fonts';
import { App } from './flow/app';
import { installTestApi } from './dev/testapi';

polyfills();

function host(): HTMLElement {
  let el = document.getElementById('tuc');
  if (!el) {
    el = document.createElement('div');
    el.id = 'tuc';
    document.body.appendChild(el);
  }
  return el;
}

const timeout = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

async function boot(): Promise<void> {
  const app = new App(host());
  // Draw a plain loading frame immediately, then wait (bounded) for fonts and sprites.
  const g = app.stage.begin('#1B2140');
  g.fillStyle = '#BFE8D9';
  g.fillRect(0, 0, 1280, 720);
  app.stage.end();
  await Promise.race([Promise.all([loadFonts(), sprites.loadManifest()]), timeout(1600)]);
  installTestApi(app);
  app.start();
}

function polyfills(): void {
  const proto = CanvasRenderingContext2D.prototype as CanvasRenderingContext2D & { roundRect?: unknown };
  if (!proto.roundRect) {
    proto.roundRect = function (this: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r?: number | DOMPointInit | (number | DOMPointInit)[]) {
      const rr = Math.min(typeof r === 'number' ? r : 0, w / 2, h / 2);
      this.moveTo(x + rr, y);
      this.arcTo(x + w, y, x + w, y + h, rr);
      this.arcTo(x + w, y + h, x, y + h, rr);
      this.arcTo(x, y + h, x, y, rr);
      this.arcTo(x, y, x + w, y, rr);
      this.closePath();
    } as CanvasRenderingContext2D['roundRect'];
  }
}

void boot();
