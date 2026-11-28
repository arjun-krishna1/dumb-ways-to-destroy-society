/**
 * window.__tuc — a small, stable hook for Playwright and manual poking in the console.
 * Not used by the game itself.
 */
import type { App, AutoPolicy } from '../flow/app';
import { MICROGAMES } from '../microgames/registry';
import * as audioLab from './audiolab';
import { MicrogameRun, type RoundRecord } from '../microgames/harness';
import { setBackdropCache } from '../kit/backdrop';
import type { ScreenInfo } from '../engine/stage';

export interface TestApi {
  ready: boolean;
  scene(): string;
  state(): Record<string, unknown>;
  games(): { id: string; act: number | string; title: string; verb: string; timeoutOutcome: string }[];
  setAuto(p: AutoPolicy): void;
  setTimeScale(n: number): void;
  results(): { id: string; tier: number; outcome: string; cause: string }[];
  events(): string[];
  sfx(): string[];
  route(hash: string): void;
  sprites(): number;
  /** Stage → client coordinates (for driving clicks from Playwright). */
  toClient(x: number, y: number): { x: number; y: number };
  /** Offline renders of the jingle and stings (playtest/audio.mjs). */
  audioLab: typeof audioLab;
  /** Pacing record of recent rounds (id, pace, base fuse, effective fuse, gag real time). */
  rounds(): RoundRecord[];
  /** Perf check: draw sprite backdrops from the cached composite (true, default) or directly. */
  backdropCache(on: boolean): void;
  /** Screen info: canvas size, stage rect and letterbox bars (CSS px). */
  screen(): ScreenInfo;
  /** Mean / p95 main-thread ms per animation frame over `frames` frames. */
  frameCost(frames?: number): Promise<{ mean: number; p95: number; frames: number }>;
  /** Pixel stats of the visible canvas: distinct colours on a 24×14 grid, and a hash of them. */
  pixels(): { distinct: number; hash: number };
}

export function installTestApi(app: App): TestApi {
  const api: TestApi = {
    ready: true,
    scene: () => app.scenes.current?.name ?? '',
    state: () => ({ scene: app.scenes.current?.name ?? '', ...(app.scenes.current?.debug?.() ?? {}) }),
    games: () => MICROGAMES.map((g) => ({ id: g.meta.id, act: g.meta.act, title: g.meta.title, verb: g.meta.verb, timeoutOutcome: g.meta.timeoutOutcome })),
    setAuto: (p) => app.setAuto(p),
    setTimeScale: (n) => (app.loop.timeScale = n),
    results: () => app.results.slice(),
    events: () => app.events.slice(),
    sfx: () => app.audio.recent.slice(),
    route: (h) => app.route(h),
    sprites: () => app.spriteCount,
    toClient: (x, y) => app.stage.toClient(x, y),
    audioLab,
    rounds: () => MicrogameRun.history.slice(),
    backdropCache: (on) => setBackdropCache(on),
    screen: () => app.stage.screenInfo(),
    frameCost: (frames = 120) =>
      new Promise((resolve) => {
        // time each rAF callback: wrap the loop's own rAF for `frames` frames
        const times: number[] = [];
        const raf = window.requestAnimationFrame.bind(window);
        window.requestAnimationFrame = (cb: FrameRequestCallback) =>
          raf((t) => {
            const t0 = performance.now();
            cb(t);
            times.push(performance.now() - t0);
            if (times.length >= frames) {
              window.requestAnimationFrame = raf;
              const s = times.slice().sort((a, b) => a - b);
              resolve({ mean: times.reduce((a, b) => a + b, 0) / times.length, p95: s[Math.floor(s.length * 0.95)], frames: times.length });
            }
          });
      }),
    pixels: () => {
      const cv = app.stage.canvas;
      const d = app.stage.g.getImageData(0, 0, cv.width, cv.height).data;
      const seen = new Set<number>();
      let hash = 0;
      for (let j = 0; j < 14; j++)
        for (let i = 0; i < 24; i++) {
          const x = Math.floor(((i + 0.5) / 24) * cv.width), y = Math.floor(((j + 0.5) / 14) * cv.height);
          const k = (y * cv.width + x) * 4;
          const c = (d[k] << 16) | (d[k + 1] << 8) | d[k + 2];
          seen.add(c >> 3);
          hash = (Math.imul(hash, 31) + c) | 0;
        }
      return { distinct: seen.size, hash };
    },
  };
  (window as unknown as { __tuc: TestApi }).__tuc = api;
  return api;
}
