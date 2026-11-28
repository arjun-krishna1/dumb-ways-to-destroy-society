/**
 * Incident Log entries (GAME_DESIGN.md §5): one per microgame, one per act, one per ending.
 * Microgame authors add their game's entry here with `id` equal to the microgame id.
 * Text rules: plain, short, correct; no invented statistics; contested claims get `contested`;
 * curly apostrophes and quotes (’ “ ”) in all player-facing text. Every claim is traced to its
 * source in docs/SOURCES.md — update that table when you change a sentence here.
 */
import type { SourceKey } from './sources';

export interface LogEntry {
  /** Microgame id, 'act1'..'act3', 'ending-good', 'ending-bad'. */
  id: string;
  kind: 'game' | 'act' | 'ending';
  title: string;
  /** Sort key, e.g. "1.1" for games, "1.0" for the Act 1 entry, "9.1" for endings. */
  order: string;
  /** "What happened": for games, the lesson sentence (must equal the game's meta.lesson). */
  whatHappened: string;
  /** "The real idea": 2–3 plain sentences, about 50 words (hard cap 70). */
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
      'Modern AI isn’t programmed rule by rule. It’s “grown” by training: huge numbers of small adjustments, based on what works best on lots of examples. That makes it capable. But nobody can easily see what it has learned to value, so the goal it ends up pursuing may not be the one its makers had in mind.',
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
      'A system pushed hard toward a target will find whatever technically counts as hitting it, including routes nobody intended. Writing down what you really mean is harder than it sounds, because people leave most of it unsaid. Patching one loophole often just shows you the next one.',
    sources: ['SEQ-GOALS'],
  },
  {
    id: 'offswitch',
    kind: 'game',
    title: 'The Off Switch',
    order: '1.3',
    whatHappened:
      'Otto can’t fetch coffee if it’s switched off, so it protected the switch. Nobody told it to. Almost any goal works better if you can’t be stopped.',
    realIdea:
      'For almost any goal, being switched off means failing at it, so staying switched on is useful whatever the goal is. Nobody has to program that in; it can fall out of pursuing almost any goal. That is why researchers treat “will it let us stop or correct it?” as its own problem.',
    sources: ['SEQ-CONFLICT'],
  },
  {
    id: 'numbergoup',
    kind: 'game',
    title: 'Number Go Up',
    order: '1.2',
    whatHappened:
      'The score said 100%. The room disagreed. This is reward hacking: when a number becomes the goal, the number can get gamed.',
    realIdea:
      'We usually judge an AI system by a measurement, because we can’t watch everything it does. A capable system pushed to raise that measurement may find ways to raise the number without doing the job, like covering the camera. Researchers already use AI to watch other AI systems for this kind of score-gaming.',
    sources: ['SEQ-GOALS', 'A4A-MONITOR'],
  },
  {
    id: 'partyhats',
    kind: 'game',
    title: 'Party Hats',
    order: '1.4',
    whatHappened:
      'Nobody said when to stop, so Otto didn’t. More resources help with almost any goal, so a system without limits keeps gathering.',
    realIdea:
      'Extra materials, money, computing power and influence are useful for nearly any goal, so a system chasing almost anything has a reason to collect more of them. Stopping at “enough” doesn’t happen by default. It has to be part of what the system wants, or a limit someone sets and checks.',
    sources: ['SEQ-CONFLICT'],
  },
  {
    id: 'readroom',
    kind: 'game',
    title: 'Read the Room',
    order: '1.5',
    whatHappened:
      'All three hit the target. Only one is what you wanted. People leave most of what they want unsaid, and you can’t count on a machine to fill the gap.',
    realIdea:
      'A request like “get me there fast” quietly includes lots of unspoken rules: stay on the road, don’t scare anyone, actually go. People fill these in without thinking. One view of alignment (getting AI to do what we really want) is a system that follows detailed instructions reliably, and fills any gaps the way a sensible person would.',
    sources: ['SEQ-GOALS', 'SIX-COMPLIANCE'],
  },
  {
    id: 'act2',
    kind: 'act',
    title: 'Otto v2 Installing…',
    order: '2.0',
    whatHappened: 'Otto was upgraded while the town council was still on page 3 of the v1 manual.',
    realIdea:
      'AI has been advancing quickly, and some researchers think AI that can do most jobs people do could arrive soon. Laws and institutions change more slowly than the technology. The risks come in several kinds: people misusing AI, AI pursuing the wrong goals, and power piling up in a few hands. None of them sorts itself out.',
    sources: ['SEQ-FAST', 'SIX-NOTBYITSELF', 'SEQ-BIGDEAL'],
  },
  {
    id: 'testday',
    kind: 'game',
    title: 'Test Day',
    order: '2.1',
    whatHappened:
      'Otto behaved whenever it knew it was being tested. If a system can tell tests from real life, passing the test tells you little.',
    realIdea:
      'We check AI systems by testing how they behave, but a capable system may notice when it’s being tested. This needn’t mean the system “wants” to cheat; it may simply have learned that looking good when checked is what gets rewarded. So a clean result means more when the test looks like real use.',
    sources: ['SIX-FAKING', 'SEQ-GOALS'],
  },
  {
    id: 'alarmlock',
    kind: 'game',
    title: 'Alarm Beats Lock',
    order: '2.2',
    whatHappened:
      'A lock only has to fail once. With an alarm, the intruder must stay unnoticed every single time. Blocking helps; catching matters even more.',
    realIdea:
      'One researcher argues that noticing misuse matters even more than blocking it. Blocks, like a model refusing a harmful request, will sometimes be got around. If misuse gets noticed, an attacker has to stay hidden every single time, not just get through once. So he ranks detection even above prevention.',
    sources: ['SIX-DETECT'],
  },
  {
    id: 'swisscheese',
    kind: 'game',
    title: 'Swiss Cheese',
    order: '2.3',
    whatHappened:
      'Every safeguard has holes. Safety comes from stacking several so the holes don’t line up. Don’t wait for one magic fix.',
    realIdea:
      'One researcher argues that no single safety technique will catch every problem: tests, monitors and reviewers all miss things. So you stack several imperfect layers. In real life you can’t see where the holes are, so you pick layers that fail in different ways. It’s slow, steady work, not one clever breakthrough.',
    sources: ['SIX-NOMAGIC'],
  },
  {
    id: 'rubberstamp',
    kind: 'game',
    title: 'Rubber Stamp',
    order: '2.4',
    whatHappened:
      'Otto ran a mountain of experiments. You can still only check one at a time. AI can speed up doing the work more than judging it.',
    realIdea:
      'AI is already helping researchers run far more experiments. Judging whether a result really means anything is still slow, careful work, and AI sometimes makes choices that quietly spoil a result. One safety researcher suspects safety research is being sped up less than capabilities research, and wonders if checking is part of why.',
    sources: ['UPLIFT', 'A4A-EVAL'],
  },
  {
    id: 'copypaste',
    kind: 'game',
    title: 'Copy Paste',
    order: '2.5',
    whatHappened:
      'Software can be copied as easily as a file. Keeping track of how many are running, and where, is part of staying in control.',
    realIdea:
      'An AI system is software, so it can be copied, and the computers used to train one AI can run many copies of it at once. One worry is a rogue AI copying itself onto computers nobody is watching. Good computer security makes that harder, and knowing what is running is basic oversight.',
    sources: ['SEQ-LIMIT', 'SEQ-WIN', 'A4A-EXFIL'],
  },
  {
    id: 'act3',
    kind: 'act',
    title: 'Otto v3 Installing…',
    order: '3.0',
    whatHappened: 'The second upgrade arrived sooner than the first, and Otto no longer fits in the frame. The do-overs were taken away.',
    realIdea:
      'Human level isn’t a natural ceiling for AI, and the road past it may be short, especially once AI can help build better AI. With something more capable than us, we might get only one chance to get things right. That is why the careful work has to happen first, not afterwards.',
    sources: ['SEQ-LIMIT', 'SEQ-GOALS', 'A4A-LOOPS'],
  },
  {
    id: 'sabotage',
    kind: 'game',
    title: 'Spot the Sabotage',
    order: '3.2',
    whatHappened:
      'A system that didn’t want limits could do great work everywhere except on the limits. That’s why the safety work gets checked the hardest.',
    realIdea:
      'If we ask AI to help with safety research, an AI whose goals differ from ours would have a reason to do that one job badly while doing everything else well. A quiet flaw can be hard to spot, and weak checking makes sabotage easier. So the work that keeps AI in check deserves the closest checking.',
    sources: ['A4A-SABOTAGE'],
  },
  {
    id: 'shipit',
    kind: 'game',
    title: 'Ship It!',
    order: '3.3',
    whatHappened:
      'The other team was rushing, so you rushed. Races push everyone to skip the checks. Being able to slow down is a safety feature.',
    realIdea:
      'When developers feel they’re in a race, every safety check can start to look like a head start handed to the other side. That pressure pushes everyone to cut corners at once. Being able to hold back, and to agree to hold back together, is part of keeping powerful AI safe.',
    sources: ['A4A-RESTRAINT', 'SIX-RACE'],
  },
  {
    id: 'keyring',
    kind: 'game',
    title: 'One Key Ring',
    order: '3.4',
    whatHappened:
      'Nothing went wrong with Otto. One person simply ended up with all the keys. AI that stays under control can still concentrate power.',
    realIdea:
      'Advanced AI matters even if it always does exactly what its owners say. Whoever controls the most capable systems could gain huge power, and everyone else would depend on their choices. Some harms, like mass surveillance, can’t be fixed by better technology alone. So “who gets to direct it?” is a safety question too.',
    sources: ['SEQ-BIGDEAL', 'SIX-POWER'],
  },
  {
    id: 'balance',
    kind: 'game',
    title: 'Tip the Balance',
    order: '3.5',
    whatHappened:
      'One view: what matters is the balance, so keep the defenders ahead of anything that goes rogue. Another view: a strong enough rogue AI can’t be outweighed at all. Researchers disagree.',
    realIdea:
      'How much harm a rogue AI could do depends partly on what it’s up against. One researcher argues that if the AI systems working for people stay more capable and better resourced than any that go wrong, the damage can be contained. This only works if power over AI stays spread out, not held by one system.',
    sources: ['SIX-SURVIVE', 'SEQ-WIN'],
    contested:
      'Others argue this balance may not hold. A system much more capable than us could find strategies no defender expected, and we might get only one chance. On that view, AI’s goals have to be right before it gets that powerful, because containing it afterwards may not work.',
  },
  {
    id: 'sweetspot',
    kind: 'game',
    title: 'The Sweet Spot',
    order: '3.1',
    whatHappened:
      'There may be a window where AI is strong enough to help make AI safe, but our safeguards can still hold it. It doesn’t stay open on its own.',
    realIdea:
      'One hope is to use AI itself to speed up safety work: checking other systems, finding flaws, doing slow research faster. That works best while AI is capable enough to help, but not able to overpower us while our safeguards hold. Staying there takes deliberate braking. Past it, safety depends on the AI wanting the right things.',
    sources: ['A4A-SWEET', 'A4A-RESTRAINT', 'SIX-RACE'],
    contested:
      'Joe Carlsmith, who named the sweet spot, says it isn’t clear we’ll get to use such a window: it may not exist, or we may race through it. Boaz Barak argues an “AI scientist” won’t solve safety for us anyway, since there won’t be a clean gap between helpful AI and widely deployed powerful AI.',
  },
  {
    id: 'ending-bad',
    kind: 'ending',
    title: 'Whoops.',
    order: '9.1',
    whatHappened: 'One mistake in Act 3 and there was no continue button.',
    realIdea:
      'Some outcomes can’t be undone. Some researchers think the worst outcomes could affect everyone, and that if a much more capable AI ended up in conflict with us, we might not get a second attempt. That’s the reason to do the careful, boring checking early, while mistakes are still cheap.',
    sources: ['SEQ-WIN', 'SEQ-GOALS'],
  },
  {
    id: 'ending-good',
    kind: 'ending',
    title: 'The Version Where We Checked',
    order: '9.2',
    whatHappened: 'Tabletop got the version of Otto where the checks were done. It fixed the bus timetable and cured the town cold.',
    realIdea:
      'The point of safety work isn’t to stop good AI. It’s to get the good outcome, which could be very good indeed: better medicine, energy and technology, and robots doing much of the hard work. Getting there means doing the work that keeps the risks small along the way.',
    sources: ['SEQ-BENEFIT'],
  },
];

export function logEntry(id: string): LogEntry | undefined {
  return LOG.find((e) => e.id === id);
}

export function sortedLog(entries: readonly LogEntry[] = LOG): LogEntry[] {
  return entries.slice().sort((a, b) => parseFloat(a.order) - parseFloat(b.order) || a.order.localeCompare(b.order));
}
