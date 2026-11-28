import { describe, expect, it } from 'vitest';
import { Overtime, Single, Story, type GameInfo, type Step } from '../src/flow/modes';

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
