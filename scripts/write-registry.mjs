// Regenerates src/microgames/registry.ts from the game modules present (used when merging branches).
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
const skip = new Set(['bot', 'harness', 'registry', 'types']);
const ids = readdirSync('src/microgames').filter((f) => f.endsWith('.ts')).map((f) => f.slice(0, -3))
  .filter((id) => !skip.has(id) && new RegExp(`export const ${id}\\b`).test(readFileSync(`src/microgames/${id}.ts`, 'utf8'))).sort();
writeFileSync('src/microgames/registry.ts', `/**
 * The one list of microgames. Add yours here (keep the import list alphabetical by id).
 * Story acts and Overtime pick from this list automatically.
 */
${ids.map((id) => `import { ${id} } from './${id}';`).join('\n')}
import type { ActNumber, MicrogameDef } from './types';

export const MICROGAMES: readonly MicrogameDef[] = [${ids.join(', ')}];

export function getGame(id: string): MicrogameDef | undefined {
  return MICROGAMES.find((g) => g.meta.id === id);
}

export function gamesForAct(act: ActNumber): MicrogameDef[] {
  return MICROGAMES.filter((g) => g.meta.act === act);
}
`);
console.log(ids.join(' '));
