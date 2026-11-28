import { describe, expect, it } from 'vitest';
import { MICROGAMES } from '../src/microgames/registry';
import { MicrogameRun, simulate } from '../src/microgames/harness';
import { SOURCES } from '../src/content/sources';
import { LOG } from '../src/content/log';
import { ACT_TIMER } from '../src/flow/modes';
import type { Tier } from '../src/microgames/types';
import { fakeContext } from './fakeCanvas';

describe('registry', () => {
  it('has unique ids and complete metadata', () => {
    const ids = MICROGAMES.map((g) => g.meta.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const { meta } of MICROGAMES) {
      expect(meta.id).toMatch(/^[a-z0-9-]+$/);
      expect(meta.verb).toMatch(/^[A-Z' ]+!$/);
      expect(meta.stamp.split(' ').length).toBeGreaterThanOrEqual(2);
      expect(meta.stamp.split(' ').length).toBeLessThanOrEqual(5);
      expect(meta.lesson.length).toBeGreaterThan(40);
      expect(meta.sources.length).toBeGreaterThan(0);
      for (const k of meta.sources) expect(SOURCES).toHaveProperty(k);
      expect(meta.gagSeconds ?? 1.8).toBeLessThanOrEqual(2);
      const entry = LOG.find((e) => e.id === meta.id);
      expect(entry, `log entry for ${meta.id}`).toBeTruthy();
      expect(entry!.whatHappened).toBe(meta.lesson);
    }
  });
});

describe.each(MICROGAMES.map((g) => [g.meta.id, g] as const))('%s', (_id, def) => {
  for (const tier of [1, 2, 3] as Tier[]) {
    for (const seed of [1, 2, 3, 4, 5]) {
      it(`tier ${tier} seed ${seed}: bot wins and bot loses`, () => {
        const base = ACT_TIMER[tier as 1 | 2 | 3];
        const w = simulate(def, { tier, baseDuration: base, seed }, 'win');
        expect(w.outcome, w.log.join(' ')).toBe('win');
        const l = simulate(def, { tier, baseDuration: base, seed }, 'lose');
        expect(l.outcome, l.log.join(' ')).toBe('lose');
      });
    }
    it(`tier ${tier}: an idle player gets the timeout outcome, and sfx fire`, () => {
      const r = simulate(def, { tier, baseDuration: ACT_TIMER[tier as 1 | 2 | 3], seed: 11 }, 'idle');
      expect(r.outcome).toBe(def.meta.timeoutOutcome);
      expect(r.log.some((l) => l.startsWith('sfx:'))).toBe(true);
    });
    it(`tier ${tier}: still winnable on the Overtime floor timer (2.4 s)`, () => {
      expect(simulate(def, { tier, baseDuration: 2.4, seed: 21 }, 'win').outcome).toBe('win');
    });
  }

  it('is deterministic for a seed', () => {
    const a = simulate(def, { tier: 2, baseDuration: 4.8, seed: 99 }, 'win');
    const b = simulate(def, { tier: 2, baseDuration: 4.8, seed: 99 }, 'win');
    expect(a.log).toEqual(b.log);
    expect(a.time).toBe(b.time);
  });

  it('draws every phase without throwing (headless canvas)', () => {
    const g = fakeContext();
    for (const outcome of ['win', 'lose'] as const) {
      const run = new MicrogameRun(def, { tier: 3, baseDuration: 4, seed: 3, reducedMotion: outcome === 'lose' });
      run.startBot(outcome);
      let i = 0;
      while (run.phase !== 'done' && i++ < 1200) {
        run.update(1 / 60);
        if (i % 5 === 0) run.draw(g, 0.5);
      }
      expect(run.outcome).toBe(outcome);
    }
    def.illustration?.(g, { x: 0, y: 0, w: 200, h: 120 }, 1);
  });

  it('ignores input after resolution and resolves only once', () => {
    const run = new MicrogameRun(def, { tier: 1, baseDuration: 6, seed: 4 });
    run.resolve('win', 'player');
    run.resolve('lose', 'player');
    run.pointer('down', 640, 360);
    run.pointer('up', 640, 360);
    expect(run.outcome).toBe('win');
    expect(run.log.filter((l) => l.startsWith('resolve'))).toHaveLength(1);
  });
});
