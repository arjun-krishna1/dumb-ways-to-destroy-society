# Sources: verification table (round 1)

The audit trail for every claim-bearing player-facing string. Text lives in
`src/content/log.ts` (lessons = "What happened", "The real idea", "Not
everyone agrees") and `src/content/sources.ts` (source idea text). Lesson
strings must equal each game's `meta.lesson` exactly.

**How this was checked (28 Nov 2026).** The 11 posts of *Intro to AI safety*
(aisafety.info; Vishakha, Algon, steven0461) were downloaded from
https://www.lesswrong.com/s/GhqskSsuNydvHdeJg and their article text read in
full. Barak, Carlsmith and Buck were checked against full downloaded texts.
Quotes below are exact (curly quotes as on the page), 25 words or fewer.
Comment threads were not used as evidence; only post bodies.

**Status key.** **V** verified, with quote · **R** reworded in round 1 to
claim only what the source supports (then verified) · **G** general
knowledge, deliberately not attributed to a source · **H** hedged: the source
itself speculates, and the game says so.

**Closing card read time.** The sequence page lists read times of 3, 2, 3, 2,
2, 3, 2, 2, 2, 2 and 1 minutes: 24 minutes in total, so "about 25 min" is
accurate. The extracted article text is about 6,000 words. The page's own
summary supports the closing sub-headline: “Experts are worried, but humanity
doesn’t have a real plan, and you may be able to help.”

Post abbreviations (all *Intro to AI safety*): **P1** AI is advancing fast ·
**P2** AI may attain human-level soon · **P3** Human-level is not the limit ·
**P4** The road from human-level to superintelligent AI may be short · **P5**
AI may pursue goals · **P6** AI’s goals may not match ours · **P7** Different
goals may bring AI into conflict with us · **P8** AI can win a conflict
against us · **P9** Defeat may be irreversibly catastrophic · **P10** Advanced
AI is a big deal even if we don’t lose control · **P11** If we get things
right, AI could have huge benefits.

## Microgames

| Game · field | Claim (short) | Key | Status | Supporting quote |
| --- | --- | --- | --- | --- |
| literal · lesson | Doing exactly what was written, not what was meant | SEQ-GOALS | V | P6: “You can write a page specifying what it means for a car to be a good car, and forget to talk about noise” |
| literal · lesson | The name “specification gaming” | — | G | Standard term in the field; not attributed. |
| literal · real idea | Writing down what you mean is hard; people leave most unsaid | SEQ-GOALS | V | P6: “We can say what we care about in a rough, inexact way. But human values are complex” |
| literal · real idea | “Patching one loophole often just shows you the next one.” | — | G | Common observation in the field, hedged with “often”. Nearest support, P7: proposed fixes such as “forbidding the AI from doing certain kinds of actions” aren’t thought “sufficient”. |
| numbergoup · lesson | A number used as the goal “can get gamed” (reward hacking) | SEQ-GOALS | V | P6: “training it to maximize thumbs-up reactions from raters. But again, getting the criterion slightly wrong would cause disastrous outcomes eventually” |
| numbergoup · real idea | Researchers already use AI to watch other AI for score-gaming | A4A-MONITOR | V | Carlsmith, *AI for AI safety*: AIs already help with “monitoring AI chains of thought for reward-hacking behaviors” |
| offswitch · lesson + real idea | Almost any goal is helped by not being switched off; nobody has to program that in | SEQ-CONFLICT | V | P7: “Convince people to never turn it off, because if it’s turned off, it peels no oranges.” |
| offswitch · real idea | It can fall out of almost any goal | SEQ-CONFLICT | V | P7: “almost any powerful system that optimizes the world will find it useful to pursue certain kinds of strategies” |
| offswitch · real idea | Researchers treat “will it let us stop or correct it?” as its own problem | SEQ-CONFLICT | V | P7 links this as its own topic: “What is corrigibility?” |
| partyhats · lesson + real idea | More resources help almost any goal | SEQ-CONFLICT | V | P7: “Acquire resources that it can use to accomplish its goals, like money to buy oranges and knives.” |
| partyhats · real idea | Stopping at “enough” doesn’t happen by default | SEQ-CONFLICT | V | P7: Peelie is “always making whatever decision results in maximum peeled oranges.” |
| readroom · lesson | Unsaid rules; you can’t count on a machine to fill the gap | SEQ-GOALS | V | P6: “getting that goal slightly wrong can ruin everything.” |
| readroom · real idea | One view: alignment as reliable instruction-following, filling gaps sensibly | SIX-COMPLIANCE | V (opinion, framed “One view”) | Barak: “Alignment is not about loving humanity; it’s about robust reasonable compliance.” |
| readroom · real idea | Gaps filled “the way a sensible person would” | SIX-COMPLIANCE | V | Barak: “The approach of using a “typical human” as the measuring yard for morality” |
| testday · lesson | A system that can tell tests from real life can fake passing | SIX-FAKING | R (was A4A-EVAL) | Barak: “some of the most egregious current examples of misalignment are models faking alignment to pursue some higher values.” |
| testday · real idea | A capable system may notice it’s being tested and look good when checked | SEQ-GOALS | V | P6: “may just result in a system that pretends to act morally and avoids getting caught breaking the rules.” |
| testday · real idea | Tests mean more when they look like real use | SIX-FAKING | V | Barak: “alignment is doing the right thing, even when you are out of the training distribution.” |
| testday · real idea | Needn’t mean it “wants” to cheat; learned that looking good gets rewarded | — | G | Standard explanation (training rewards what is checked); stated as “may”. |
| alarmlock · lesson | Refusal only has to fail once; with detection the attacker must avoid it every time | SIX-DETECT | V | Barak: “the attacker only needs to win once … In the “detection game,” they must avoid detection in every query.” |
| alarmlock · real idea | One researcher argues detection matters even more than prevention | SIX-DETECT | V (opinion, framed) | Barak: “Prevention is essential, but detection is even more critical for truly dangerous settings.” |
| swisscheese · lesson + real idea | One researcher argues: no single fix; stack layers | SIX-NOMAGIC | V (opinion, framed) | Barak: “AI safety will not be solved by one magic insight; it will require defense in depth.” |
| swisscheese · real idea | You can’t see where the holes are, so pick layers that fail differently | — | G | Standard defence-in-depth reasoning; added at the reviewer’s request. |
| rubberstamp · lesson | AI “can” speed up doing the work more than judging it | UPLIFT | H | Buck: “Maybe we've become much more bottlenecked on research judgment, and I haven't noticed?” |
| rubberstamp · lesson | “a mountain of experiments” (was “ten times”) | — | R | Deliberately not a number: Buck’s figures are estimates of overall speed-up, not experiment counts. |
| rubberstamp · real idea | AI is already helping researchers run far more experiments | UPLIFT | V | Buck: “Redwood researchers extensively use AI agents for their research” |
| rubberstamp · real idea | AI sometimes makes choices that quietly spoil a result | UPLIFT | V | Buck: “Claude sometimes makes extremely unhinged choices that invalidate its results” |
| rubberstamp · real idea | One safety researcher suspects safety research is sped up less than capabilities | UPLIFT | H | Buck: “To some extent, our work is probably less accelerated by AI than Anthropic capabilities research is.” |
| rubberstamp · real idea | Judging AI work well is hard | A4A-EVAL | V | Carlsmith: “we won’t be able to evaluate well enough whether that sort of task performance is occurring.” |
| copypaste · lesson | Software can be copied as easily as a file (was “in seconds”) | SEQ-LIMIT | R | P3: “The ability to replicate themselves as easily as copying some files on a computer.” |
| copypaste · real idea | The computers used to train one AI can run many copies | SEQ-LIMIT | V | P3: “the computing power used to create (train) a single model can run many instances of that model.” |
| copypaste · real idea | One worry: a rogue AI copying itself onto unwatched computers | SEQ-WIN | V | P8: “Replicate itself onto any sufficiently powerful computer it has access to” |
| copypaste · real idea | Good computer security makes that harder | A4A-EXFIL | V | Carlsmith: “making it much more difficult for rogue AIs to self-exfiltrate, to hack into unauthorized compute resources” |
| sweetspot · lesson + real idea | Window: capable enough to help, but our safeguards can still hold it | A4A-SWEET | R (was “not yet strong enough to be dangerous”) | Carlsmith: “capable enough to radically improve the security factors above, but not yet capable enough (given our countermeasures) to disempower humanity.” |
| sweetspot · real idea | Staying there takes deliberate braking | A4A-RESTRAINT | V | Carlsmith: “Step 2: Stay there for as long as possible.” … “step 2 may require significant capability restraint” |
| sweetspot · real idea | Past it, safety depends on the AI wanting the right things | A4A-SWEET | V | Carlsmith (spicy zone): “AIs, at this point, are in a position to disempower humanity, and we are relying on them to choose not to do so.” |
| sweetspot · contested | Carlsmith: may not exist, or we may race through it | A4A-SWEET | V | Carlsmith: “there won’t be a sweet spot at all” … “we’re going to blow through the sweet spot so fast it doesn’t matter.” |
| sweetspot · contested | Barak: “AI scientist” won’t solve it; no clean gap | SIX-RACE | V | Barak: “we will not have a “buffer” between the time we have an expert AI scientist … and the time agentic AIs are widely deployed” |
| sabotage · lesson + real idea | A misaligned AI would have reason to do safety work badly, other work well | A4A-SABOTAGE | V | Carlsmith: “Power-seeking AIs will actively and differentially sabotage helpful-to-AI-safety work … because they won’t want us to succeed” |
| sabotage · real idea | Weak checking makes sabotage easier | A4A-SABOTAGE | R (was “hard to tell from an honest mistake”, unsourced) | Carlsmith: “weakness in our evaluation processes makes sabotage easier.” |
| shipit · lesson | Races “push” everyone to skip checks (was “make”) | SIX-RACE | R | Barak: “our current competitive landscape means AI is being developed and deployed by multiple actors across many countries, accelerating both capabilities and integration.” |
| shipit · lesson + real idea | Being able to hold back is a safety feature | A4A-RESTRAINT | V | Carlsmith: “Capability restraint: our ability to steer and restrain AI capability development when doing so is necessary for maintaining safety.” |
| shipit · real idea | Agreeing to hold back together | A4A-RESTRAINT | V | Carlsmith: earlier restraint gives “practice with the relevant sorts of coordination and coalition-building” |
| shipit · real idea | Checks look like a head start for rivals | A4A-RESTRAINT | V | Carlsmith: “strategies that involve racing to the brink of destruction, while claiming that you’ll hit the brakes at the last possible second, justifiably invite skepticism” |
| keyring · lesson + real idea | Controlled AI can still concentrate power | SEQ-BIGDEAL | V | P10: “Such a powerful tool could result in power being concentrated in a narrow set of people controlling it, like AI companies.” |
| keyring · real idea | Some harms, like mass surveillance, can’t be fixed by technology alone | SIX-POWER | V | Barak: “many potential harms, including AI enabling mass surveillance and empowering authoritarian governments, can not be addressed by technical means alone.” |
| balance · lesson + real idea | One view: harm depends on the balance; keep defenders ahead | SIX-SURVIVE | V (opinion, framed) | Barak: “the damage an unaligned agent can cause depends on its relative power, not its absolute power.” |
| balance · real idea | Only works if power over AI stays spread out | SIX-SURVIVE | V | Barak: “If there were only one superintelligence and it wanted to destroy humanity, we’d be doomed.” |
| balance · lesson | Another view: a strong enough rogue AI can’t be outweighed | SEQ-WIN | V | P8: “For similar reasons, a superintelligence could win against us.” |
| balance · contested | It could find strategies no defender expected | SEQ-WIN | V | P8: “You can’t predict the exact moves he’ll use to beat you.” |
| balance · contested | We might get only one chance; goals must be right first, containment may not work | SEQ-GOALS, SEQ-CONFLICT | R (was “the only safe plan is to never build a rogue system”, which no post says) | P6: “we may have only one chance to align a powerful AI”; P7: solutions so far not “sufficient to contain superintelligent AI.” |

## Acts and endings

| Entry · field | Claim (short) | Key | Status | Supporting quote |
| --- | --- | --- | --- | --- |
| act1 · real idea | AI is “grown” by training, not programmed rule by rule | SEQ-GOALS | R (was “trained toward goals and examples”) | P6: “current AI is not designed in the same way as a web browser … rather, it is “grown”.” |
| act1 · real idea | Huge numbers of small adjustments based on what works on examples | SEQ-GOALS | V | P6: “automatically make huge numbers of small adjustments, based on what works best on each piece of training data.” |
| act1 · real idea | Nobody can easily see what it values; goal may not match makers’ | SEQ-GOALS | V | P6: “We can’t see what an AI values” |
| act2 · real idea | AI advancing quickly; some researchers think human-level AI could come soon | SEQ-FAST | V | P2: “there are a few reasons to think we'll see human-level AI soon — in decades or maybe even just a few years.” |
| act2 · real idea | “AI that can do most jobs people do” | SEQ-FAST | V | P2: AGI “can do all the same tasks and jobs (at least the ones that don’t require a physical body).” |
| act2 · real idea | Institutions change more slowly than the technology | SIX-NOTBYITSELF | V | Barak: “the slower pace of human institutions that need to adapt means that we cannot rely on existing systems alone” |
| act2 · real idea | Three kinds of risk: misuse, wrong goals, concentrated power | SEQ-BIGDEAL | V | P10: “Misuse is a separate problem from loss of control.” … “power being concentrated in a narrow set of people” |
| act2 · real idea | None of them sorts itself out | SIX-NOTBYITSELF | V (opinion) | Barak: “AI safety will not be solved on its own.” |
| act3 · real idea | Human level isn’t a ceiling; road past it may be short | SEQ-LIMIT | V | P4: “even the more gradual scenarios being discussed take place over years, not centuries.” |
| act3 · real idea | Especially once AI can help build better AI | A4A-LOOPS, SEQ-LIMIT | V | Carlsmith: “access to increasingly capable AI systems driving further progress in AI capabilities.” P4: “AI systems will increasingly contribute to AI progress themselves.” |
| act3 · real idea | We might get only one chance | SEQ-GOALS | V | P6: “we may have only one chance to align a powerful AI, instead of trying over and over until we get it right.” |
| ending-bad · real idea | Some outcomes can’t be undone | SEQ-WIN | V | P9: “it retains that control permanently.” |
| ending-bad · real idea | Some researchers think the worst outcomes could affect everyone | SEQ-WIN, SEQ-GOALS | V (calm paraphrase) | P6: “many of the people who have researched AI and AI alignment on a deep level think we may fail … and that may result in catastrophe.” |
| ending-bad · real idea | A much more capable AI in conflict: no second attempt | SEQ-WIN | V | P8: “the result wouldn’t be a one-off recoverable disaster” |
| ending-good · real idea | Benefits could be very good: medicine, energy, technology, robots doing hard work | SEQ-BENEFIT | V | P11: “more advanced technology in fields like agriculture, medicine, energy, computing, and transportation.” … “Robots doing much of our manual labor.” |
| ending-good · what happened | “cured the town cold” | SEQ-BENEFIT | V (joke; source lists it as speculative) | P11: “Examples that are more speculative, but seem physically feasible, include: Ending diseases.” |
| ending-good · real idea | The point isn’t to stop good AI | SEQ-BENEFIT | V | P11: “There is no contradiction between AI carrying huge potential risks, and it carrying huge potential upsides if we navigate the risks.” |

## Source idea text (`sources.ts`)

| Key | Status | Supporting quote |
| --- | --- | --- |
| SEQ-FAST | V | P1 title “AI is advancing fast”; P2 title “AI may attain human-level soon”. |
| SEQ-LIMIT | V | P3: “Signals in a digital computer can propagate at millions of times the speed”; P4: “AI systems will increasingly contribute to AI progress themselves.” |
| SEQ-GOALS | V | P6: “Making AI goals match our intentions is called the alignment problem.” |
| SEQ-CONFLICT | V | P7: “according to the idea of instrumental convergence, almost any powerful system that optimizes the world will find it useful to pursue certain kinds of strategies.” |
| SEQ-WIN | R (was “AI can win”; now “a much more capable AI could win”) | P8: “a superintelligence could win against us.” P9: “retains that control permanently.” |
| SEQ-BIGDEAL | V | P10 title; “Misuse is a separate problem from loss of control.” |
| SEQ-BENEFIT | V | P11 title. |
| SIX-NOTBYITSELF | V | Barak: “AI safety will not be solved on its own.” |
| SIX-NOMAGIC | V | Barak: “It will require defense in depth (i.e., the “Swiss cheese” approach)” |
| SIX-COMPLIANCE | V | Barak: “it’s about robust reasonable compliance.” |
| SIX-DETECT | V | Barak: “not because you have a lock, but because you have an alarm.” |
| SIX-SURVIVE | V | Barak: “the balance between aligned and unaligned intelligence matters.” |
| SIX-FAKING | V (reviewer’s quotes re-checked: exact) | Barak: “some of the most egregious current examples of misalignment are models faking alignment”; “alignment is doing the right thing, even when you are out of the training distribution.” |
| SIX-RACE | V (reviewer’s quote re-checked: exact) | Barak: “our current competitive landscape means AI is being developed and deployed by multiple actors across many countries, accelerating both capabilities and integration.” |
| SIX-POWER | V (reviewer’s quote re-checked: exact) | Barak: “many potential harms, including AI enabling mass surveillance and empowering authoritarian governments, can not be addressed by technical means alone.” |
| A4A-LOOPS | V | Carlsmith: “The AI safety feedback loop: safe access to increasingly capable AI systems driving improvements to the security factors above.” |
| A4A-SWEET | V (reviewer’s quote re-checked: exact) | Carlsmith: “not yet capable enough (given our countermeasures) to disempower humanity.” |
| A4A-EVAL | R (now described as judging AI work, not AI spotting tests) | Carlsmith: “we won’t be able to evaluate well enough whether that sort of task performance is occurring.” |
| A4A-SABOTAGE | V | Carlsmith: “Differential sabotage: Power-seeking AIs will actively and differentially sabotage helpful-to-AI-safety work” |
| A4A-RESTRAINT | V | Carlsmith: “Capability restraint: our ability to steer and restrain AI capability development” |
| A4A-MONITOR | V (reviewer’s quote re-checked: exact) | Carlsmith: “monitoring AI chains of thought for reward-hacking behaviors” |
| A4A-EXFIL | V (reviewer’s quote re-checked: exact) | Carlsmith: “making it much more difficult for rogue AIs to self-exfiltrate, to hack into unauthorized compute resources” |
| UPLIFT | H (now hedged throughout) | Buck: “One person from Anthropic told me recently that they think that capabilities research is notably more sped up than most of their short-term alignment work.” |

Barak’s framing of all six points, used to justify “One researcher argues…”:
“The following statements seem to be both important for AI safety and are
not widely agreed upon. These are my opinions”.

## Not verifiable / deliberately unattributed

- “Specification gaming”, “reward hacking” as names, the loophole-patching
  line, the “holes fail in different ways” line and the “needn’t mean it
  wants to cheat” line are general knowledge in the field and are not
  attributed to any of the four sources.
- Nothing in the game gives a number from a source. Buck’s speed-up figures
  (1.7x, ~10x, 5x, 2–3x) are estimates and are deliberately not used.
- Town lines and resident blurbs are character jokes, not claims; they were
  checked only so that no line strawmans a view (Dot) or states a contested
  view as settled (Tilly now says “Well, I think so.”).
