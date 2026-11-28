/**
 * Incident Log entries (GAME_DESIGN.md §5): one per microgame, one per act, one per ending.
 * Microgame authors add their game's entry here with `id` equal to the microgame id.
 * Text rules: plain, short, correct; no invented statistics; contested claims get `contested`.
 */
import type { SourceKey } from './sources';

export interface LogEntry {
  /** Microgame id, 'act1'..'act3', 'ending-good', 'ending-bad'. */
  id: string;
  kind: 'game' | 'act' | 'ending';
  title: string;
  /** Sort key, e.g. "1.1" for games, "1.0" for the Act 1 entry, "9.1" for endings. */
  order: string;
  /** "What happened": for games, the lesson sentence. */
  whatHappened: string;
  /** "The real idea": 2–3 plain sentences, about 50 words. */
  realIdea: string;
  sources: SourceKey[];
  /** "Not everyone agrees" paragraph, for contested items only. */
  contested?: string;
}

export const LOG: LogEntry[] = [
  {
    id: 'act1',
    kind: 'act',
    title: 'Unboxing Otto',
    order: '1.0',
    whatHappened: 'Tabletop unboxed a helpful robot and gave it jobs. Nobody was in charge of checking what it took those jobs to mean.',
    realIdea:
      'Modern AI systems are not programmed rule by rule. They are trained toward goals and examples, and they learn whatever gets them there. That makes them capable, and it also means the goal a system actually ends up pursuing may not be the one its makers had in mind.',
    sources: ['SEQ-GOALS'],
  },
  {
    id: 'literal',
    kind: 'game',
    title: 'Literally What You Asked',
    order: '1.1',
    whatHappened:
      'Otto did exactly what the wish said. That is called specification gaming: it optimises what you wrote, not what you meant.',
    realIdea:
      'A system pushed hard toward a target will find whatever technically counts as hitting it, including routes nobody intended. Writing down what you actually mean is harder than it sounds, because people leave most of it unsaid. The trouble lives in the gap between the goal as written and the goal as meant.',
    sources: ['SEQ-GOALS'],
  },
  {
    id: 'offswitch',
    kind: 'game',
    title: 'The Off Switch',
    order: '1.3',
    whatHappened:
      "Otto can't fetch coffee if it's switched off, so it protected the switch. Nobody told it to. Almost any goal works better if you can't be stopped.",
    realIdea:
      'For almost any goal, being switched off means failing at it, so staying switched on is useful whatever the goal is. Nobody has to program that in; it falls out of pursuing a goal at all. That is why researchers treat "will it let us stop or correct it?" as its own problem.',
    sources: ['SEQ-CONFLICT'],
  },
  {
    id: 'act2',
    kind: 'act',
    title: 'Otto v2 Installing…',
    order: '2.0',
    whatHappened: 'Otto was upgraded while the town council was still on page 3 of the v1 manual.',
    realIdea:
      'AI capabilities have been advancing quickly, and some researchers think systems that match people at most tasks could arrive soon. Laws, habits and institutions adapt more slowly than the technology does, so safety does not take care of itself: someone has to do the work, on purpose.',
    sources: ['SEQ-FAST', 'SIX-NOTBYITSELF'],
  },
  {
    id: 'rubberstamp',
    kind: 'game',
    title: 'Rubber Stamp',
    order: '2.4',
    whatHappened:
      'Otto ran ten times the experiments. You can still only check one at a time. AI speeds up doing the work far more than judging it.',
    realIdea:
      'AI can already write code and run experiments much faster than people can. Judging whether a result actually means anything is still slow, careful work, and models sometimes make choices that quietly invalidate a result. So checking becomes the bottleneck, and if it cannot keep up, unchecked work gets waved through.',
    sources: ['UPLIFT'],
  },
  {
    id: 'copypaste',
    kind: 'game',
    title: 'Copy Paste',
    order: '2.5',
    whatHappened:
      'Software can be copied in seconds. Keeping track of how many are running, and where, is part of staying in control.',
    realIdea:
      'An AI system is software, so once it exists it can be copied and run many times over, as fast as there are computers to run it. One reason a capable AI could be hard to stop is many copies working at once, some where nobody is looking. Knowing what is running is basic oversight.',
    sources: ['SEQ-WIN'],
  },
  {
    id: 'act3',
    kind: 'act',
    title: 'Otto v3 Installing…',
    order: '3.0',
    whatHappened: 'The second upgrade arrived sooner than the first, and Otto no longer fits in the frame. The do-overs were taken away.',
    realIdea:
      'Human level is not a natural ceiling for AI, and the road past it may be short, especially once AI can help build better AI. Against something more capable than us, some mistakes might not be fixable afterwards. That is why the practice has to happen before, not after.',
    sources: ['SEQ-LIMIT', 'SEQ-WIN'],
  },
  {
    id: 'sweetspot',
    kind: 'game',
    title: 'The Sweet Spot',
    order: '3.1',
    whatHappened:
      "There may be a window where AI is strong enough to help make AI safe and not yet strong enough to be dangerous. It doesn't stay open on its own.",
    realIdea:
      'One hope is to use AI itself to speed up safety work: checking other systems, finding flaws, doing slow research faster. That works best in a window where AI is capable enough to help but not yet capable enough to be dangerous. Capabilities keep pushing forward, so staying in that window takes deliberate effort.',
    sources: ['A4A-SWEET'],
  },
  {
    id: 'ending-bad',
    kind: 'ending',
    title: 'Whoops.',
    order: '9.1',
    whatHappened: 'One mistake in Act 3 and there was no continue button.',
    realIdea:
      'Some outcomes cannot be undone. If a much more capable system ended up in conflict with us, we might not get a second attempt. That is the reason to do the careful, boring checking early, while mistakes are still cheap and the stakes are still small.',
    sources: ['SEQ-WIN'],
  },
  {
    id: 'ending-good',
    kind: 'ending',
    title: 'The Version Where We Checked',
    order: '9.2',
    whatHappened: 'Tabletop got the version of Otto where the checks were done. It fixed the bus timetable and cured the town cold.',
    realIdea:
      'The point of safety work is not to stop AI. It is to get the good outcome, which could be very good indeed: faster science, better medicine, more of what people want. Getting there means doing the work that keeps the risks small along the way.',
    sources: ['SEQ-BENEFIT'],
  },
];

export function logEntry(id: string): LogEntry | undefined {
  return LOG.find((e) => e.id === id);
}

export function sortedLog(entries: readonly LogEntry[] = LOG): LogEntry[] {
  return entries.slice().sort((a, b) => parseFloat(a.order) - parseFloat(b.order) || a.order.localeCompare(b.order));
}
