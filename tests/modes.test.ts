import { describe, expect, it } from 'vitest';
import { GameBag, Overtime, Single, Story, type GameInfo, type Step } from '../src/flow/modes';
import { Rng } from '../src/engine/rng';

const act1Only: GameInfo[] = [{ id: 'a', act: 1 }, { id: 'b', act: 1 }];
const full: GameInfo[] = [1, 2, 3].flatMap((act) => Array.from({ length: 6 }, (_, i) => ({ id: `g${act}${i}`, act: act as 1 | 2 | 3 })));

function drain(story: Story, outcome: (s: Step & { kind: 'game' }) => 'win' | 'lose', max = 100): Step[] {
  const steps: Step[] = [];
  for (let i = 0; i < max; i++) {
    const s = story.next();
    steps.push(s);
    if (s.kind === 'game') story.report(s.id, outcome(s));
    else if (s.kind === 'ending' || s.kind === 'results') break;
  }
  return steps;
}

describe('Story', () => {
  it('plays 5 per act with interstitials, the Act 3 rule and the good ending', () => {
    const steps = drain(new Story(full, 1), () => 'win');
    const kinds = steps.map((s) => (s.kind === 'game' ? `g${s.act}` : s.kind === 'interstitial' ? `i${s.version}` : s.kind));
    expect(kinds).toEqual(['g1', 'g1', 'g1', 'g1', 'g1', 'i2', 'g2', 'g2', 'g2', 'g2', 'g2', 'i3', 'act3-rule', 'g3', 'g3', 'g3', 'g3', 'g3', 'ending']);
    expect(steps.at(-1)).toEqual({ kind: 'ending', which: 'good' });
  });

  it('uses act timers and tiers 6.0/4.8/4.0 and 1/2/3', () => {
    const games = drain(new Story(full, 2), () => 'win').filter((s): s is Step & { kind: 'game' } => s.kind === 'game');
    expect(new Set(games.filter((g) => g.act === 1).map((g) => `${g.baseDuration}/${g.tier}`))).toEqual(new Set(['6/1']));
    expect(new Set(games.filter((g) => g.act === 2).map((g) => `${g.baseDuration}/${g.tier}`))).toEqual(new Set(['4.8/2']));
    expect(new Set(games.filter((g) => g.act === 3).map((g) => `${g.baseDuration}/${g.tier}`))).toEqual(new Set(['4/3']));
  });

  it('spends do-overs and ends on the tidy-up results when they run out', () => {
    const story = new Story(full, 3);
    const steps = drain(story, () => 'lose');
    expect(steps.filter((s) => s.kind === 'game')).toHaveLength(4);
    expect(steps.at(-1)).toEqual({ kind: 'results', reason: 'tidy-up' });
  });

  it('removes do-overs in Act 3: one loss is the bad ending, and try again restarts Act 3', () => {
    const story = new Story(full, 4);
    let lost = false;
    const steps = drain(story, (s) => (s.act === 3 && !lost ? ((lost = true), 'lose') : 'win'));
    expect(steps.at(-1)).toEqual({ kind: 'ending', which: 'bad' });
    expect(story.tokens()).toEqual(['removed', 'removed', 'removed']);
    story.restartAct3();
    const again = drain(story, () => 'win');
    expect(again.filter((s) => s.kind === 'game').every((s) => s.kind === 'game' && s.act === 3)).toBe(true);
    expect(again.at(-1)).toEqual({ kind: 'ending', which: 'good' });
  });

  it('works with however many games an act has, borrowing for empty acts', () => {
    const steps = drain(new Story(act1Only, 5), () => 'win');
    const games = steps.filter((s): s is Step & { kind: 'game' } => s.kind === 'game');
    expect(games.map((g) => g.act)).toEqual([1, 1, 2, 2, 3, 3]);
    expect(games.filter((g) => g.act === 3).every((g) => g.tier === 3)).toBe(true);
    const strict = drain(new Story(act1Only, 5, { fillEmptyActs: false }), () => 'win');
    expect(strict.filter((s) => s.kind === 'game')).toHaveLength(2);
    expect(strict.at(-1)).toEqual({ kind: 'ending', which: 'good' });
  });

  it('#act3 starts with tokens removed', () => {
    const s = new Story(full, 6, { startAct: 3 });
    expect(s.next()).toEqual({ kind: 'act3-rule' });
    expect(s.tokens()).toEqual(['removed', 'removed', 'removed']);
  });

  it('awards a rank by losses', () => {
    const s = new Story(full, 7);
    drain(s, () => 'win');
    expect(s.rank()).toBe('Spotless');
  });
});

describe('Overtime', () => {
  it('ramps the timer every 4 games (x0.93, floor 2.4) and the tier every 8 (max 3)', () => {
    const o = new Overtime(full, 1);
    const seen: { t: number; tier: number }[] = [];
    for (let i = 0; i < 60; i++) {
      const s = o.next();
      if (s.kind !== 'game') throw new Error('ended early');
      seen.push({ t: s.baseDuration, tier: s.tier });
      o.report(s.id, 'win');
    }
    expect(seen[0]).toEqual({ t: 6, tier: 1 });
    expect(seen[4].t).toBeCloseTo(6 * 0.93);
    expect(seen[3].t).toBe(6);
    expect(seen[8].tier).toBe(2);
    expect(seen[16].tier).toBe(3);
    expect(seen[59].tier).toBe(3);
    expect(Math.min(...seen.map((s) => s.t))).toBeGreaterThanOrEqual(2.4);
    expect(seen[59].t).toBe(2.4);
    expect(o.score).toBe(60);
  });
  it('ends after the fourth loss and never repeats a game back to back', () => {
    const o = new Overtime(full, 2);
    let last = '';
    let n = 0;
    for (;;) {
      const s = o.next();
      if (s.kind === 'results') break;
      if (s.kind !== 'game') continue;
      expect(s.id).not.toBe(last);
      last = s.id;
      o.report(s.id, 'lose');
      n++;
    }
    expect(n).toBe(4);
  });
});

describe('Act 3 checkpoint retry', () => {
  it('a loss is still the bad ending; retryAct3FromCheckpoint resumes at the failed game, keeping cleared ones', () => {
    const story = new Story(full, 8, { startAct: 3 });
    expect(story.next()).toEqual({ kind: 'act3-rule' });
    const order: string[] = [];
    // clear two, lose the third
    for (let k = 0; k < 3; k++) {
      const s = story.next();
      if (s.kind !== 'game') throw new Error('expected a game');
      order.push(s.id);
      story.report(s.id, k < 2 ? 'win' : 'lose');
    }
    expect(story.next()).toEqual({ kind: 'ending', which: 'bad' });
    const scoreBefore = story.score;
    const rest = story.retryAct3FromCheckpoint();
    expect(rest[0]).toBe(order[2]);
    expect(rest).toHaveLength(3);
    expect(rest).not.toContain(order[0]);
    expect(rest).not.toContain(order[1]);
    expect(story.act3Cleared).toEqual(order.slice(0, 2));
    expect(story.next()).toEqual({ kind: 'act3-rule', retry: true });
    expect(story.tokens()).toEqual(['removed', 'removed', 'removed']);
    const again = drain(story, () => 'win');
    const games = again.filter((s): s is Step & { kind: 'game' } => s.kind === 'game');
    expect(games.map((g) => g.id)).toEqual(rest);
    expect(games[0].label).toBe('ACT 3 · 3/5');
    expect(games.every((g) => g.act === 3 && g.tier === 3 && g.baseDuration === 4)).toBe(true);
    expect(again.at(-1)).toEqual({ kind: 'ending', which: 'good' });
    expect(story.score).toBe(scoreBefore + 3);
    expect(story.act3Retries).toBe(1);
  });

  it('a second loss after a retry checkpoints again at the new failure', () => {
    const story = new Story(full, 9);
    let act3 = 0;
    const steps = drain(story, (s) => (s.act === 3 && ++act3 === 2 ? 'lose' : 'win'));
    expect(steps.at(-1)).toEqual({ kind: 'ending', which: 'bad' });
    const first = story.retryAct3FromCheckpoint({ ruleCard: false });
    expect(first).toHaveLength(4);
    let n = 0;
    const s2 = drain(story, () => (++n === 2 ? 'lose' : 'win'));
    expect(s2.at(-1)).toEqual({ kind: 'ending', which: 'bad' });
    const second = story.retryAct3FromCheckpoint();
    expect(second).toEqual(first.slice(1));
    expect(story.act3Cleared).toHaveLength(2);
  });

  it('the old restartAct3 still starts a fresh Act 3', () => {
    const story = new Story(full, 10, { startAct: 3 });
    drain(story, () => 'lose');
    story.restartAct3();
    const again = drain(story, () => 'win');
    expect(again.filter((s) => s.kind === 'game')).toHaveLength(5);
    expect(again.at(-1)).toEqual({ kind: 'ending', which: 'good' });
  });

  it('a retry with no recorded Act 3 loss falls back to a fresh Act 3', () => {
    const story = new Story(full, 11, { startAct: 3 });
    expect(story.retryAct3FromCheckpoint()).toHaveLength(5);
    expect(story.next()).toEqual({ kind: 'act3-rule', retry: true });
  });
});

describe('Overtime shuffle-bag', () => {
  it('never repeats a game within 4 rounds and deals every game before any repeat', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const o = new Overtime(full, seed);
      const ids: string[] = [];
      for (let i = 0; i < 90; i++) {
        const s = o.next();
        if (s.kind !== 'game') throw new Error('ended');
        ids.push(s.id);
        o.report(s.id, 'win');
      }
      for (let i = 0; i < ids.length; i++) expect(new Set(ids.slice(i, i + 4)).size).toBe(Math.min(4, ids.length - i));
      for (let b = 0; b + full.length <= ids.length; b += full.length) expect(new Set(ids.slice(b, b + full.length)).size).toBe(full.length);
      expect(o.dealt).toEqual(ids);
    }
  });

  it('copes with tiny pools', () => {
    for (const n of [1, 2, 3, 4, 5]) {
      const bag = new GameBag(Array.from({ length: n }, (_, i) => 'p' + i), new Rng(n));
      const ids = Array.from({ length: 40 }, () => bag.next());
      const w = Math.min(4, n);
      for (let i = 0; i + w <= ids.length; i++) expect(new Set(ids.slice(i, i + w)).size).toBe(w);
    }
  });

  it('is deterministic for a seed', () => {
    const deal = () => {
      const o = new Overtime(full, 77);
      return Array.from({ length: 20 }, () => {
        const s = o.next();
        if (s.kind === 'game') o.report(s.id, 'win');
        return s.kind === 'game' ? s.id + s.seed : '';
      });
    };
    expect(deal()).toEqual(deal());
  });
});

describe('Single', () => {
  it('loops one game at a fixed tier forever', () => {
    const s = new Single('literal', 3, 1);
    for (let i = 0; i < 5; i++) {
      const st = s.next();
      expect(st.kind === 'game' && st.id === 'literal' && st.tier === 3).toBe(true);
      s.report('literal', 'lose');
    }
  });
});
