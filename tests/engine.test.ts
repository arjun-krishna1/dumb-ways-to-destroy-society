import { describe, expect, it } from 'vitest';
import { SceneManager, type Scene } from '../src/engine/scene';
import { Particles } from '../src/engine/particles';
import { Rng } from '../src/engine/rng';
import {
  IN_FLIGHT_GRACE, MicrogameRun, OVERTIME_GAG, OVERTIME_MAX_SCALE, VariantMemory, durationFor, overtimeOverCap, simulate,
} from '../src/microgames/harness';
import { MICROGAMES } from '../src/microgames/registry';
import type { Microgame, MicrogameContext, MicrogameDef } from '../src/microgames/types';
import { idle } from '../src/microgames/bot';
import { ACT_TIMER } from '../src/flow/modes';
import { THEMES, drawPlayWash, propHalo, themeForBar } from '../src/kit';
import { fakeContext } from './fakeCanvas';

function scene(name: string, onEnter?: () => void): Scene & { entered: number } {
  const s = {
    name, entered: 0,
    enter() { s.entered++; onEnter?.(); },
    update() {},
    draw() {},
  };
  return s;
}

describe('SceneManager', () => {
  it('keeps a transition queued by enter() on the very first scene (fresh #act3 load)', () => {
    const sm = new SceneManager(() => false);
    const rule = scene('act3-rule');
    const run = scene('run', () => sm.go(rule));
    sm.go(run);
    expect(sm.current).toBe(run);
    expect(sm.transitioning).toBe(true);
    for (let i = 0; i < 60; i++) sm.update(1 / 60);
    expect(sm.current).toBe(rule);
    expect(rule.entered).toBe(1);
    expect(sm.transitioning).toBe(false);
  });

  it('keeps a transition queued by enter() during a wipe, and instant go() cancels a pending one', () => {
    const sm = new SceneManager(() => true);
    const c = scene('c');
    const b = scene('b', () => sm.go(c));
    const a = scene('a');
    sm.go(a);
    sm.go(b);
    for (let i = 0; i < 90; i++) sm.update(1 / 60);
    expect(sm.current).toBe(c);
    const d = scene('d');
    sm.go(scene('e'));
    sm.go(d, true);
    for (let i = 0; i < 60; i++) sm.update(1 / 60);
    expect(sm.current).toBe(d);
  });
});

describe('particles under reduced motion', () => {
  it('thins bursts centrally', () => {
    const full = new Particles(new Rng(1));
    const calm = new Particles(new Rng(1), () => true);
    full.confetti(0, 0, { count: 40 });
    calm.confetti(0, 0, { count: 40 });
    full.scraps(0, 0);
    calm.scraps(0, 0);
    expect(full.count).toBe(52);
    expect(calm.count).toBeLessThanOrEqual(20);
    expect(calm.count).toBeGreaterThan(0);
  });
});

describe('kit figure/ground helpers', () => {
  it('propHalo, the play wash and themeForBar run headlessly', () => {
    const g = fakeContext();
    propHalo(g, 100, 100, 200, 120);
    propHalo(g, 100, 100, 200, 120, { ground: null, alpha: 0.3 });
    drawPlayWash(g, 'coral');
    expect(themeForBar(THEMES.coral.bar)).toBe('coral');
    expect(themeForBar('yellow')).toBe('yellow');
    expect(themeForBar('#123456')).toBeNull();
  });
});

describe('VariantMemory / ctx.pickVariant', () => {
  it('never repeats an index twice running and covers every variant before repeating', () => {
    const m = new VariantMemory();
    const seq: number[] = [];
    for (let round = 0; round < 60; round++) seq.push(m.pick('literal:wish', 3, new Rng(round * 7 + 1)));
    for (let i = 1; i < seq.length; i++) expect(seq[i]).not.toBe(seq[i - 1]);
    for (let b = 0; b < 60; b += 3) expect(new Set(seq.slice(b, b + 3)).size).toBe(3);
    // two variants alternate
    const two = new VariantMemory();
    const s2 = Array.from({ length: 10 }, (_, i) => two.pick('k', 2, new Rng(i + 1)));
    for (let i = 1; i < s2.length; i++) expect(s2[i]).not.toBe(s2[i - 1]);
  });

  it('is deterministic for the same seeds and stable within a round', () => {
    const run = (mem: VariantMemory) => Array.from({ length: 12 }, (_, i) => mem.pick('k', 4, new Rng(100 + i)));
    expect(run(new VariantMemory())).toEqual(run(new VariantMemory()));
    const def = probe();
    const mem = new VariantMemory();
    const picks: number[] = [];
    for (let i = 0; i < 8; i++) {
      const r = new MicrogameRun(def, { tier: 1, baseDuration: 6, seed: 50 + i, variants: mem });
      const v = r.ctx.pickVariant('scene', 3);
      expect(r.ctx.pickVariant('scene', 3)).toBe(v); // stable inside a round
      picks.push(v);
    }
    for (let i = 1; i < picks.length; i++) expect(picks[i]).not.toBe(picks[i - 1]);
    // without a run memory it is a pure function of the seed
    const a = new MicrogameRun(def, { tier: 1, baseDuration: 6, seed: 9, variants: null }).ctx.pickVariant('scene', 5);
    const b = new MicrogameRun(def, { tier: 1, baseDuration: 6, seed: 9, variants: null }).ctx.pickVariant('scene', 5);
    expect(a).toBe(b);
  });
});

/** A minimal game for harness tests: resolves on whatever the test wires in. */
function probe(opts: { scale?: number; gag?: number; onPointer?: (ctx: MicrogameContext, e: { type: string }) => void; inFlight?: () => boolean } = {}): MicrogameDef {
  return {
    meta: {
      id: 'probe', number: '0.0', title: 'Probe', verb: 'PROBE IT!', act: 1, stamp: 'Probe it now', lesson: 'x'.repeat(50),
      sources: ['SEQ-GOALS'], timeoutOutcome: 'lose', input: ['tap'], durationScale: opts.scale, gagSeconds: opts.gag,
    },
    create(ctx): Microgame {
      return {
        update() {},
        draw() {},
        onPointer: (e) => opts.onPointer?.(ctx, e),
        inFlight: opts.inFlight,
        bot: () => idle(),
      };
    },
  };
}

describe('harness pacing', () => {
  it('caps the fuse at base × 1.25 in Overtime only', () => {
    const def = probe({ scale: 1.75 });
    expect(durationFor(def, 1, 4, 'story')).toBeCloseTo(7);
    expect(durationFor(def, 1, 4, 'overtime')).toBeCloseTo(4 * OVERTIME_MAX_SCALE);
    expect(new MicrogameRun(def, { tier: 1, baseDuration: 4, seed: 1, pace: 'overtime' }).duration).toBeCloseTo(5);
    expect(new MicrogameRun(def, { tier: 1, baseDuration: 4, seed: 1, pace: 'story' }).duration).toBeCloseTo(7);
  });

  it('compresses gags in Overtime (win ≤ 1.2 s, loss ≤ 1.5 s real) and leaves Story alone', () => {
    const def = probe({ gag: 1.9 });
    const lose = simulate(def, { tier: 1, baseDuration: 2.4, seed: 1, pace: 'overtime' }, 'idle');
    expect(lose.run.gagReal).toBeLessThanOrEqual(OVERTIME_GAG.lose + 1 / 60 + 1e-9);
    expect(lose.run.gagTime).toBeGreaterThanOrEqual(1.9 - 1e-9); // the game still sees its whole gag
    const winRun = new MicrogameRun(def, { tier: 1, baseDuration: 2.4, seed: 1, pace: 'overtime' });
    winRun.resolve('win', 'player');
    while (winRun.phase !== 'done') winRun.update(1 / 60);
    expect(winRun.gagReal).toBeLessThanOrEqual(OVERTIME_GAG.win + 1 / 60 + 1e-9);
    expect(winRun.ctx.gagSpeed).toBeCloseTo(1.9 / 1.2);
    const story = simulate(def, { tier: 1, baseDuration: 6, seed: 1, pace: 'story' }, 'idle');
    expect(story.run.gagReal).toBeGreaterThanOrEqual(1.9 - 1e-9);
    expect(story.run.ctx.gagSpeed).toBe(1);
  });

  it('delivers a release queued in the same frame as the fuse expiring before judging the timeout', () => {
    const def = probe({ onPointer: (ctx, e) => e.type === 'up' && ctx.win() });
    const run = new MicrogameRun(def, { tier: 1, baseDuration: 1, seed: 1 });
    run.pointer('down', 100, 100);
    while (run.time < run.duration) run.update(1 / 60);
    expect(run.phase).toBe('play'); // fuse out, judgement pending
    run.pointer('up', 300, 200); // the app drains input before the next step
    run.update(1 / 60);
    expect(run.outcome).toBe('win');
    expect(run.cause).toBe('player');
    expect(run.lastRelease).toMatchObject({ x: 300, y: 200 });
  });

  it('ignores a brand-new press after the fuse is out, and waits for inFlight() up to the grace', () => {
    let landing = true;
    const def = probe({ onPointer: (ctx, e) => e.type === 'tap' && ctx.win(), inFlight: () => landing });
    const run = new MicrogameRun(def, { tier: 1, baseDuration: 1, seed: 1 });
    while (run.time < run.duration) run.update(1 / 60);
    run.pointer('down', 10, 10);
    run.pointer('up', 10, 10);
    run.update(1 / 60);
    expect(run.phase).toBe('play'); // still waiting for the flight to land, late tap ignored
    for (let i = 0; i < 10; i++) run.update(1 / 60);
    expect(run.phase).toBe('play');
    landing = false;
    run.update(1 / 60);
    expect(run.outcome).toBe('lose');
    expect(run.cause).toBe('timeout');
    // and the grace is bounded
    const stuck = simulate(probe({ inFlight: () => true }), { tier: 1, baseDuration: 1, seed: 1 }, 'idle');
    expect(stuck.cause).toBe('timeout');
    expect(stuck.real).toBeLessThan(1 + IN_FLIGHT_GRACE + 1.8 + 0.1);
  });

  it('reports the HUD state for drawing outside the stage', () => {
    const run = new MicrogameRun(probe(), { tier: 1, baseDuration: 4, seed: 1 });
    run.update(1);
    const h = run.hud();
    expect(h.verb).toBe('PROBE IT!');
    expect(h.remaining).toBeCloseTo(0.75, 1);
    expect(h.burning).toBe(true);
  });
});

describe('registered games in Overtime pacing', () => {
  const over = overtimeOverCap(MICROGAMES);
  it('lists the games whose durationScale exceeds the Overtime cap (owners: cut content)', () => {
    // Informational: the harness clamps these in Overtime. Printed so the run log shows it.
    if (over.length) console.warn('[overtime cap 1.25] over the cap: ' + over.map((o) => `${o.id} ${o.scales.join('/')}`).join(', '));
    expect(Array.isArray(over)).toBe(true);
  });
  it('every game honours the cap at every tier and tempo', () => {
    for (const def of MICROGAMES)
      for (const tier of [1, 2, 3] as const)
        for (const base of [6, 4.8, 3.5, 2.4]) {
          const r = new MicrogameRun(def, { tier, baseDuration: base, seed: 1, pace: 'overtime' });
          expect(r.duration).toBeLessThanOrEqual(base * OVERTIME_MAX_SCALE + 1e-9);
        }
  });
  it('story timings are unchanged', () => {
    for (const def of MICROGAMES)
      for (const tier of [1, 2, 3] as const) {
        const s = def.meta.durationScale;
        const k = s === undefined ? 1 : typeof s === 'number' ? s : s[tier - 1];
        expect(new MicrogameRun(def, { tier, baseDuration: ACT_TIMER[tier], seed: 1, pace: 'story' }).duration).toBeCloseTo(ACT_TIMER[tier] * k);
      }
  });
});
