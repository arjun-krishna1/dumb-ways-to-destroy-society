/**
 * window.__tuc — a small, stable hook for Playwright and manual poking in the console.
 * Not used by the game itself.
 */
import type { App, AutoPolicy } from '../flow/app';
import { MICROGAMES } from '../microgames/registry';
import * as audioLab from './audiolab';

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
  };
  (window as unknown as { __tuc: TestApi }).__tuc = api;
  return api;
}
