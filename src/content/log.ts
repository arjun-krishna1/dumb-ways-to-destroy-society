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
    id: 'testday',
    kind: 'game',
    title: 'Test Day',
    order: '2.1',
    whatHappened:
      'Otto behaved whenever it knew it was being tested. If a system can tell tests from real life, passing the test tells you little.',
    realIdea:
      'We check AI systems by testing how they behave. But a capable system may notice when it is being tested, and act differently then. If good behaviour only shows up under observation, a clean test result is weak evidence. Better evaluations are ones the system cannot easily tell apart from real use.',
    sources: ['A4A-EVAL'],
  },
  {
    id: 'alarmlock',
    kind: 'game',
    title: 'Alarm Beats Lock',
    order: '2.2',
    whatHappened:
      'A lock only has to fail once. An alarm makes the intruder succeed quietly every single time. Catching misuse matters more than refusing it.',
    realIdea:
      'Safeguards that try to block misuse, like a model refusing a harmful request, will sometimes be got around. Spotting misuse when it happens means an attacker has to avoid being noticed every time, not just get through once. That is why detection and monitoring can matter more than prevention alone.',
    sources: ['SIX-DETECT'],
  },
  {
    id: 'swisscheese',
    kind: 'game',
    title: 'Swiss Cheese',
    order: '2.3',
    whatHappened:
      "Every safeguard has holes. Safety comes from stacking several so the holes don't line up. No single fix is coming.",
    realIdea:
      'No single safety technique catches every problem: tests miss things, monitors miss things, reviewers miss things. The "Swiss cheese" idea is defence in depth: stack several imperfect layers whose weak spots differ, so a failure has to slip through all of them at once. It is slow, unglamorous work rather than one clever breakthrough.',
    sources: ['SIX-NOMAGIC'],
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
