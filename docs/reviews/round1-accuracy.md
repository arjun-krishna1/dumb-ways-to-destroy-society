# Review round 1 — accuracy and teaching (triaged)

Reviewer: independent AI-safety/communication reviewer, checked against the
four source texts. All items below are ACCEPTED unless marked otherwise.
`docs/GAME_DESIGN.md` must be updated to match wherever its text changes.

## P0 — inaccurate or misleading

1. **Closing card "10-minute intro" is wrong** (`src/flow/ending.ts`). The 11
   posts total about 24 min by the site's read-time metadata. Button: "Read
   the short intro ↗"; sub-line "Intro to AI safety, by aisafety.info · about
   25 min · opens in a new tab". Fix every other "10-minute" mention.
2. **Test Day cites the wrong source.** Carlsmith's "evaluation failures" is
   about judging the quality of AI work, not an AI spotting tests. Add source
   key `SIX-FAKING` (Barak: "some of the most egregious current examples of
   misalignment are models faking alignment"; "alignment is doing the right
   thing, even when you are out of the training distribution") and use it for
   Test Day. Move `A4A-EVAL` to Rubber Stamp.
3. **Sweet Spot misdefines the window.** Carlsmith: "not yet capable enough
   (given our countermeasures) to disempower humanity". Lesson → "There may be
   a window where AI is strong enough to help make AI safe, but our safeguards
   can still hold it. It doesn't stay open on its own." realIdea: "…capable
   enough to help, but not able to overpower us while our safeguards hold."
4. **Rubber Stamp "ten times the experiments" reads as a statistic.** Lesson →
   "Otto ran a mountain of experiments. You can still only check one at a
   time. AI can speed up doing the work more than judging it." Remove the
   "10×" from the loss gag and signs (use "SO MANY!" or a pile icon).
5. **Alarm Beats Lock sentence is misreadable.** Lesson → "A lock only has to
   fail once. With an alarm, the intruder must stay unnoticed every single
   time. Blocking helps; catching matters even more."
6. **Party Hats early-stop shows the wrong lesson.** Make an early press NOT a
   loss: the ENOUGH button is visibly not ready (greyed, Otto shakes its head,
   "not yet!" bounce) until the last needed hat is made; the only loss is
   over-production (press too late / timeout).

## P1 — weak teaching or unclear

7. Read the Room: "…and you can't count on a machine to fill the gap."
   realIdea: define alignment inline — "One view of alignment (getting AI to
   do what we really want) is a system that follows…".
8. Swiss Cheese: lesson "No single fix is coming." → "Don't wait for one magic
   fix." Add to realIdea: "In real life you can't see where the holes are, so
   you pick layers that fail in different ways."
9. Sweet Spot: rename the pump wheel label `SAFETY` → `BRAKES`; add source
   `A4A-RESTRAINT`; add a `contested` note: "Carlsmith himself says it isn't
   clear we'll get to use such a window: it may not exist, or we may race
   through it. Barak argues an 'AI scientist' won't solve safety for us
   anyway, since there won't be a clean gap between helpful AI and widely
   deployed powerful AI." Add to realIdea: "Past it, safety depends on the AI
   wanting the right things."
10. Number Go Up: lesson "…the number can get gamed." Replace the realIdea's
    last sentence with "Researchers already use AI to watch other AI systems
    for this kind of score-gaming." Cite an A4A key instead of UPLIFT (add key
    `A4A-MONITOR`: "monitoring AI chains of thought for reward-hacking
    behaviors").
11. Off Switch realIdea: "Nobody has to program that in; it can fall out of
    pursuing almost any goal."
12. Literally What You Asked realIdea: add "Patching one loophole often just
    shows you the next one." (trim elsewhere to ~50 words).
13. Good ending: "The point of safety work isn't to stop good AI."
14. Barak's points are his opinions ("not widely agreed upon"). Start the
    realIdea of Alarm Beats Lock, Swiss Cheese and Read the Room with "One
    researcher argues…" / "One view:".
15. Test Day realIdea: add "This needn't mean the system 'wants' to cheat; it
    may simply have learned that looking good when checked is what gets
    rewarded."
16. Tip the Balance realIdea: add "This only works if power over AI stays
    spread out, not held by one system."
17. Add second, verified sources: Copy Paste → new key `A4A-EXFIL` (Carlsmith:
    "making it much more difficult for rogue AIs to self-exfiltrate, to hack
    into unauthorized compute resources"); One Key Ring → new key
    `SIX-POWER` (Barak: "many potential harms, including AI enabling mass
    surveillance and empowering authoritarian governments, can not be
    addressed by technical means alone").
18. Ship It!: `SIX-NOTBYITSELF` is the wrong Barak point for racing; the
    support is his "competitive landscape… accelerating both capabilities and
    integration" (section 2). Add key `SIX-RACE` and use it.

## P2 — wording

19. Act 3 realIdea: "That is why the careful work has to happen first, not
    afterwards."
20. Act 2 realIdea: split the long sentence after "soon".
21. Sabotage stamp → "Check safety work hardest".
22. Party Hats stamp → "Stopping isn't automatic".
23. v2 interstitial line → "v2 shipped before anyone finished v1."
24. Town line (archie): "Read the real thing. It's good."
25. One apostrophe style everywhere (curly ’ in player-facing text).
26. Check the Tip the Balance loss card (longest text) fits its card.

## Balance and gaps (accepted)

- State the stakes once, calmly, in the bad-ending log entry: "Some
  researchers think the worst outcomes could affect everyone."
- Closing card sub-headline: reuse the source's framing — "Experts are still
  working out a plan. You may be able to help: start here."
- Act 2 log entry: one sentence naming the three kinds of risk (people
  misusing AI, AI pursuing the wrong goals, power concentrating).
- Rubber Stamp realIdea: note that safety research may be sped up less than
  capabilities research (the Buck post's central question), hedged.
- Act 3 log entry: cite `A4A-LOOPS` ("especially once AI can help build
  better AI").
- Dot's line "Every update is a good update!" strawmans optimists; give Dot a
  line that is cheerful without being foolish.
- Tip the Balance: toppling from fast tapping teaches nothing named — keep it
  as a skill element but make sure the card never blames it.

## Verification still owed

Claims keyed to the intro sequence (SEQ-*) were only checkable against post
titles. The sequence posts are reachable from this environment
(www.lesswrong.com is allowed): fetch the 11 post bodies and verify or reword
every SEQ-attributed claim: instrumental convergence (Off Switch, Party
Hats), copying (Copy Paste), "trained toward goals and examples" (Act 1), and
"the only safe plan is to never build a rogue system" (Tip the Balance).
