import { describe, expect, it } from 'vitest';
import { Store } from '../src/engine/storage';
import { Progress, DEFAULT_SAVE } from '../src/flow/save';
import { Story, Overtime, RANKS, type GameInfo } from '../src/flow/modes';
import { LOG } from '../src/content/log';
import { RESIDENTS, unlockLabel } from '../src/content/residents';
import { TOWN_LINES, townLine } from '../src/content/townlines';

describe('progress (save data)', () => {
  it('fills in new fields for old saves and survives junk', () => {
    const s = new Store();
    s.set('save', { v: 1, log: 'nope', cardsSeen: null, motion: 'sideways' });
    const p = new Progress(s);
    expect(p.data.log).toEqual([]);
    expect(p.data.cardsSeen).toEqual([]);
    expect(p.data.motion).toBe('auto');
    expect(p.data.introDone).toBe(false);
    expect(p.data.bestRank).toBe(-1);
  });

  it('marks lists once and resets everything except settings', () => {
    const p = new Progress(new Store());
    expect(p.mark('cardsSeen', 'literal')).toBe(true);
    expect(p.mark('cardsSeen', 'literal')).toBe(false);
    p.unlockLog('act1');
    p.recordOvertime(12);
    p.set('muted', true);
    p.set('motion', 'reduced');
    p.set('introDone', true);
    p.reset();
    expect(p.data.log).toEqual([]);
    expect(p.data.cardsSeen).toEqual([]);
    expect(p.data.bestOvertime).toBe(0);
    expect(p.data.introDone).toBe(false);
    expect(p.data.muted).toBe(true);
    expect(p.data.motion).toBe('reduced');
    expect(DEFAULT_SAVE.log).toEqual([]); // the default object was not mutated
  });

  it('lists newly unlocked residents until they are welcomed', () => {
    const p = new Progress(new Store());
    expect(p.newResidents()).toEqual([]);
    p.recordOvertime(11);
    expect(p.newResidents().map((r) => r.id)).toEqual(['fizz', 'juniper']);
    p.mark('residentsMet', 'fizz');
    expect(p.newResidents().map((r) => r.id)).toEqual(['juniper']);
  });

  it('keeps the best story rank', () => {
    const p = new Progress(new Store());
    expect(p.recordRank(2)).toBe(true);
    expect(p.recordRank(3)).toBe(false);
    expect(p.recordRank(0)).toBe(true);
    expect(p.data.bestRank).toBe(0);
  });
});

describe('ranks and modes', () => {
  const games: GameInfo[] = [1, 2, 3].flatMap((act) => [0, 1, 2, 3, 4].map((i) => ({ id: `g${act}${i}`, act: act as 1 | 2 | 3 })));
  it('ranks by do-overs used', () => {
    const s = new Story(games, 3);
    expect(s.rank()).toBe(RANKS[0]);
    s.losses = 2;
    expect(s.rankIndex()).toBe(2);
    s.losses = 9;
    expect(s.rank()).toBe(RANKS[3]);
  });
  it('spends tokens from the right (the HUD animates the one that changed)', () => {
    const o = new Overtime(games, 1);
    o.next();
    const before = o.tokens();
    o.report('g10', 'lose');
    const after = o.tokens();
    expect(before.findIndex((s, i) => s === 'full' && after[i] !== 'full')).toBe(2);
  });
});

describe('town content', () => {
  it('every resident has lines, an unlock label and a blurb', () => {
    for (const r of RESIDENTS) {
      expect(TOWN_LINES[r.id]?.length).toBeGreaterThan(0);
      expect(townLine(r.id, 7).length).toBeGreaterThan(2);
      expect(unlockLabel(r.unlock).length).toBeLessThanOrEqual(14);
      expect(r.blurb.length).toBeLessThan(70);
    }
  });
  it('act and ending log entries exist for the presentation screens', () => {
    for (const id of ['act1', 'act2', 'act3', 'ending-good', 'ending-bad']) expect(LOG.some((e) => e.id === id)).toBe(true);
  });
});
