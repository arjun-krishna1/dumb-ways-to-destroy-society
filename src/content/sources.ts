/** GAME_DESIGN.md §6 as data. Every lesson cites one or more of these keys. */
export interface Source {
  key: string;
  idea: string;
  title: string;
  author: string;
  date?: string;
  url: string;
}

const SEQ = { title: 'Intro to AI safety', author: 'Vishakha, Algon, steven0461 (aisafety.info)', url: 'https://www.lesswrong.com/s/GhqskSsuNydvHdeJg' };
const SIX = { title: 'Six Thoughts on AI Safety', author: 'Boaz Barak', date: 'Jan 2025', url: 'https://www.lesswrong.com/posts/3jnziqCF3vA2NXAKp/six-thoughts-on-ai-safety' };
const A4A = { title: 'AI for AI safety', author: 'Joe Carlsmith', date: 'Mar 2025', url: 'https://www.lesswrong.com/posts/F3j4xqpxjxgQD3xXh/ai-for-ai-safety' };
const UP = { title: 'Where is all the AI safety research uplift?', author: 'Buck', date: 'Nov 2026', url: 'https://www.lesswrong.com/posts/wPrpnfaNL5JP9i6KT/where-is-all-the-ai-safety-research-uplift' };

export const SOURCES = {
  'SEQ-FAST': { key: 'SEQ-FAST', idea: 'AI is advancing fast; human-level may arrive soon', ...SEQ },
  'SEQ-LIMIT': { key: 'SEQ-LIMIT', idea: 'Human-level is not the limit; the road past it may be short', ...SEQ },
  'SEQ-GOALS': { key: 'SEQ-GOALS', idea: 'AI may pursue goals; those goals may not match ours', ...SEQ },
  'SEQ-CONFLICT': { key: 'SEQ-CONFLICT', idea: 'Different goals may bring AI into conflict with us', ...SEQ },
  'SEQ-WIN': { key: 'SEQ-WIN', idea: 'AI can win a conflict against us; defeat may be irreversible', ...SEQ },
  'SEQ-BIGDEAL': { key: 'SEQ-BIGDEAL', idea: "Advanced AI is a big deal even if we don't lose control", ...SEQ },
  'SEQ-BENEFIT': { key: 'SEQ-BENEFIT', idea: 'If we get things right, AI could have huge benefits', ...SEQ },
  'SIX-NOTBYITSELF': { key: 'SIX-NOTBYITSELF', idea: 'AI safety will not be solved on its own; institutions adapt slower than the technology', ...SIX },
  'SIX-NOMAGIC': { key: 'SIX-NOMAGIC', idea: 'No single magic insight; defence in depth ("Swiss cheese")', ...SIX },
  'SIX-COMPLIANCE': { key: 'SIX-COMPLIANCE', idea: 'Alignment as robust, reasonable compliance with detailed specifications', ...SIX },
  'SIX-DETECT': { key: 'SIX-DETECT', idea: 'Detection is more important than prevention ("not because you have a lock, but because you have an alarm")', ...SIX },
  'SIX-SURVIVE': { key: 'SIX-SURVIVE', idea: 'Harm depends on relative power; balance of defenders and attackers', ...SIX },
  'A4A-LOOPS': { key: 'A4A-LOOPS', idea: 'Capabilities feedback loop vs safety feedback loop', ...A4A },
  'A4A-SWEET': { key: 'A4A-SWEET', idea: 'The "AI for AI safety sweet spot" and the "spicy zone"', ...A4A },
  'A4A-EVAL': { key: 'A4A-EVAL', idea: 'Evaluation failures', ...A4A },
  'A4A-SABOTAGE': { key: 'A4A-SABOTAGE', idea: 'Differential sabotage', ...A4A },
  'A4A-RESTRAINT': { key: 'A4A-RESTRAINT', idea: 'Capability restraint as a security factor', ...A4A },
  UPLIFT: { key: 'UPLIFT', idea: 'AI speeds up running experiments more than judging them; models sometimes make choices that invalidate results', ...UP },
} as const satisfies Record<string, Source>;

export type SourceKey = keyof typeof SOURCES;
export const SOURCE_KEYS = Object.keys(SOURCES) as SourceKey[];

export function source(key: SourceKey): Source {
  return SOURCES[key];
}
