/**
 * GAME_DESIGN.md §6 as data. Every lesson cites one or more of these keys.
 * Each idea was checked against the source text; docs/SOURCES.md holds the supporting quotes.
 */
export interface Source {
  key: string;
  idea: string;
  title: string;
  author: string;
  date?: string;
  url: string;
  /** For the intro sequence: which post(s) of the sequence the idea comes from. Not shown in game. */
  posts?: readonly string[];
}

const SEQ = { title: 'Intro to AI safety', author: 'Vishakha, Algon, steven0461 (aisafety.info)', date: '2025', url: 'https://www.lesswrong.com/s/GhqskSsuNydvHdeJg' };
const SIX = { title: 'Six Thoughts on AI Safety', author: 'Boaz Barak', date: 'Jan 2025', url: 'https://www.lesswrong.com/posts/3jnziqCF3vA2NXAKp/six-thoughts-on-ai-safety' };
const A4A = { title: 'AI for AI safety', author: 'Joe Carlsmith', date: 'Mar 2025', url: 'https://www.lesswrong.com/posts/F3j4xqpxjxgQD3xXh/ai-for-ai-safety' };
const UP = { title: 'Where is all the AI safety research uplift?', author: 'Buck', date: 'Nov 2026', url: 'https://www.lesswrong.com/posts/wPrpnfaNL5JP9i6KT/where-is-all-the-ai-safety-research-uplift' };

export const SOURCES = {
  'SEQ-FAST': { key: 'SEQ-FAST', idea: 'AI is advancing fast; human-level AI may arrive soon', posts: ['AI is advancing fast', 'AI may attain human-level soon'], ...SEQ },
  'SEQ-LIMIT': { key: 'SEQ-LIMIT', idea: 'Human level is not the limit: AI could think faster, copy itself easily and help build better AI, so the road past human level may be short', posts: ['Human-level is not the limit', 'The road from human-level to superintelligent AI may be short'], ...SEQ },
  'SEQ-GOALS': { key: 'SEQ-GOALS', idea: 'AI may pursue goals; because AI is “grown” by training rather than written by hand, its goals may not match ours, and we may get only one chance to get them right', posts: ['AI may pursue goals', 'AI’s goals may not match ours'], ...SEQ },
  'SEQ-CONFLICT': { key: 'SEQ-CONFLICT', idea: 'Instrumental convergence: almost any goal is helped by gathering resources and avoiding being switched off, which can bring AI into conflict with us', posts: ['Different goals may bring AI into conflict with us'], ...SEQ },
  'SEQ-WIN': { key: 'SEQ-WIN', idea: 'A much more capable AI could win a conflict against us, and defeat may be impossible to undo', posts: ['AI can win a conflict against us', 'Defeat may be irreversibly catastrophic'], ...SEQ },
  'SEQ-BIGDEAL': { key: 'SEQ-BIGDEAL', idea: 'Advanced AI is a big deal even if we don’t lose control: misuse, power concentrated in a few hands, rapid change', posts: ['Advanced AI is a big deal even if we don’t lose control'], ...SEQ },
  'SEQ-BENEFIT': { key: 'SEQ-BENEFIT', idea: 'If we get things right, AI could have huge benefits, such as better medicine, energy and technology', posts: ['If we get things right, AI could have huge benefits'], ...SEQ },
  'SIX-NOTBYITSELF': { key: 'SIX-NOTBYITSELF', idea: 'AI safety will not be solved on its own; human institutions adapt more slowly than the technology', ...SIX },
  'SIX-NOMAGIC': { key: 'SIX-NOMAGIC', idea: 'No single “magic” insight will solve safety; it needs defence in depth (the “Swiss cheese” approach)', ...SIX },
  'SIX-COMPLIANCE': { key: 'SIX-COMPLIANCE', idea: 'One view of alignment: “robust reasonable compliance” with detailed specifications', ...SIX },
  'SIX-DETECT': { key: 'SIX-DETECT', idea: 'Detection matters even more than prevention: “not because you have a lock, but because you have an alarm”', ...SIX },
  'SIX-SURVIVE': { key: 'SIX-SURVIVE', idea: 'The harm an unaligned AI can do depends on its relative power, so the balance between defenders and attackers matters', ...SIX },
  'SIX-FAKING': { key: 'SIX-FAKING', idea: '“Some of the most egregious current examples of misalignment are models faking alignment”; “alignment is doing the right thing, even when you are out of the training distribution”', ...SIX },
  'SIX-RACE': { key: 'SIX-RACE', idea: 'A “competitive landscape” of many developers is “accelerating both capabilities and integration”, so there may be no clean gap between helpful AI and widely deployed powerful AI', ...SIX },
  'SIX-POWER': { key: 'SIX-POWER', idea: '“Many potential harms, including AI enabling mass surveillance and empowering authoritarian governments, can not be addressed by technical means alone”', ...SIX },
  'A4A-LOOPS': { key: 'A4A-LOOPS', idea: 'Two feedback loops: AI speeding up AI capabilities, and AI speeding up AI safety', ...A4A },
  'A4A-SWEET': { key: 'A4A-SWEET', idea: 'The “AI for AI safety sweet spot”: AI capable enough to help with safety but “not yet capable enough (given our countermeasures) to disempower humanity”; beyond it, the “spicy zone”', ...A4A },
  'A4A-EVAL': { key: 'A4A-EVAL', idea: 'Evaluation failures: we may not be able to judge well enough whether AI’s work is actually good', ...A4A },
  'A4A-SABOTAGE': { key: 'A4A-SABOTAGE', idea: 'Differential sabotage: an AI that didn’t want us to succeed could do safety work badly while doing other work well', ...A4A },
  'A4A-RESTRAINT': { key: 'A4A-RESTRAINT', idea: 'Capability restraint: being able to slow or steer AI development when safety needs it', ...A4A },
  'A4A-MONITOR': { key: 'A4A-MONITOR', idea: 'AI already helps with safety work, for example “monitoring AI chains of thought for reward-hacking behaviors”', ...A4A },
  'A4A-EXFIL': { key: 'A4A-EXFIL', idea: 'Better cybersecurity could make it “much more difficult for rogue AIs to self-exfiltrate, to hack into unauthorized compute resources”', ...A4A },
  UPLIFT: { key: 'UPLIFT', idea: 'AI is speeding up research, but models sometimes make choices that invalidate results, judging results may be the bottleneck, and safety research may be sped up less than capabilities research', ...UP },
} as const satisfies Record<string, Source>;

export type SourceKey = keyof typeof SOURCES;
export const SOURCE_KEYS = Object.keys(SOURCES) as SourceKey[];

export function source(key: SourceKey): Source {
  return SOURCES[key];
}
