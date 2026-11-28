import type { ActNumber, Tier } from '../microgames/types';

/**
 * Dev / deep-link hashes (GAME_DESIGN.md §7). Only plain `#name` hashes — never query strings.
 *   #g-<id>        one microgame on loop at tier 1     #g-<id>-t3   …at tier 3
 *   #story #act2 #act3   story from an act           #overtime
 *   #ending-good #ending-bad #closing #log #town     anything else → title
 */
export type Route =
  | { kind: 'title' }
  | { kind: 'single'; id: string; tier: Tier }
  | { kind: 'story'; act: ActNumber }
  | { kind: 'overtime' }
  | { kind: 'ending'; which: 'good' | 'bad' }
  | { kind: 'closing' }
  | { kind: 'log' }
  | { kind: 'town' };

export function parseHash(hash: string): Route {
  const h = hash.replace(/^#/, '').trim().toLowerCase();
  const g = /^g-([a-z0-9-]+?)(?:-t([123]))?$/.exec(h);
  if (g) return { kind: 'single', id: g[1], tier: (g[2] ? Number(g[2]) : 1) as Tier };
  if (h === 'story' || h === 'act1') return { kind: 'story', act: 1 };
  if (h === 'act2') return { kind: 'story', act: 2 };
  if (h === 'act3') return { kind: 'story', act: 3 };
  if (h === 'overtime') return { kind: 'overtime' };
  if (h === 'ending-good') return { kind: 'ending', which: 'good' };
  if (h === 'ending-bad') return { kind: 'ending', which: 'bad' };
  if (h === 'closing') return { kind: 'closing' };
  if (h === 'log') return { kind: 'log' };
  if (h === 'town') return { kind: 'town' };
  return { kind: 'title' };
}
