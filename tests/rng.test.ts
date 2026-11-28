import { describe, expect, it } from 'vitest';
import { Rng, hashString } from '../src/engine/rng';

describe('Rng', () => {
  it('is deterministic for a seed', () => {
    const a = new Rng(42), b = new Rng(42);
    const xs = Array.from({ length: 50 }, () => a.next());
    expect(Array.from({ length: 50 }, () => b.next())).toEqual(xs);
  });
  it('differs across seeds and string seeds hash stably', () => {
    expect(new Rng(1).next()).not.toEqual(new Rng(2).next());
    expect(new Rng('otto').next()).toEqual(new Rng(hashString('otto')).next());
  });
  it('stays in range', () => {
    const r = new Rng(7);
    for (let i = 0; i < 2000; i++) {
      const v = r.next();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
      const n = r.int(3, 5);
      expect(n >= 3 && n <= 5 && Number.isInteger(n)).toBe(true);
    }
  });
  it('shuffle is a permutation and pick stays in the list', () => {
    const r = new Rng(9);
    const s = r.shuffle([1, 2, 3, 4, 5, 6]);
    expect(s.slice().sort()).toEqual([1, 2, 3, 4, 5, 6]);
    expect([1, 2, 3]).toContain(r.pick([1, 2, 3]));
  });
  it('forks are independent of later draws on the parent', () => {
    const a = new Rng(5), b = new Rng(5);
    const fa = a.fork('x');
    const fb = b.fork('x');
    a.next();
    expect(fa.next()).toEqual(fb.next());
  });
});
