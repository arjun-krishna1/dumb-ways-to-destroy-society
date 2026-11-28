# Totally Under Control — game design spec

Source of truth for everyone building the game. The visual storyboard is
`storyboard.html`. If this file and the storyboard disagree, this file wins.

> **Round 1 review changes are in.** This spec now includes the accepted
> changes from `docs/reviews/round1-accuracy.md`, `round1-playtest.md` and
> `round1-visual.md`: corrected lessons, stamps and sources, new source keys,
> Party Hats early press, The Sweet Spot BRAKES wheel, the Act 3 checkpoint
> retry, the pacing rule and the portrait layout. Every claim in player-facing
> text is traced to a quote in `docs/SOURCES.md`. Lesson strings here use the
> game's curly apostrophes and quotes (’ “ ”); the game's `meta.lesson`, and
> the Incident Log's "What happened", must match them exactly.

## 1. What it is

A fast, funny microgame collection for web and mobile browsers. A paper town
called Tabletop unboxes Otto, an eager robot helper. Each microgame lasts 3–6
seconds and every way to lose is a real AI safety failure mode in miniature.
Otto is upgraded between acts, games speed up, and the last act removes the
do-overs.

- Audience: curious people aged 12+, no background assumed.
- Session: story mode about 5 minutes; endless mode for score chasing.
- Input: one pointer (touch or mouse). Tap, drag, hold, release. Keyboard
  Space/Enter mirrors a tap on the primary target for accessibility.
- Format reference: rapid microgames with lives and ramping speed (the
  WarioWare / public-safety-microgame genre). Everything else is original:
  title, cast, world, art, music, every game. Never reference, imitate or
  name any existing game, song or character in the product.

### Pillars

1. **Play first, lesson second.** Never a wall of text before play. One verb,
   then go.
2. **The gag is the lesson.** Otto's failure animation shows the concept. The
   card only names it.
3. **Otto is never evil.** Otto is literal, capable and unsupervised. The joke
   is on the shortcut the humans took.
4. **Accurate.** Every concept maps to a cited source. No invented statistics.
   Contested claims are labelled contested.
5. **End on agency.** Sessions end with something to do, never a body count.
   No gore, no death imagery. Losses are "whoops", not kills.

## 2. Cast and world

- **Tabs**: residents of Tabletop. Square paper tags with one folded top-right
  corner, two dot eyes, simple mouth, pencil-line legs (and arms when
  needed). Colours: yellow, coral-pink, lilac, mint, white. Named residents:
  Dot (yellow, optimist), Margo (coral, mayor), Pip (lilac, inspector with
  clipboard), Sage (mint, sceptic), Blank (white, new hire), plus unlockables.
- **Otto**: white paper sphere, dark navy visor band, one glowing cyan eye,
  thin antenna with a red ball. Floats. Size is the capability meter:
  v1 desk toy, v2 person-sized, v3 does not fit in the frame. Eye shapes carry
  emotion (dot = neutral, arc = happy, wide = focused, half-lid = scheming is
  NOT used; Otto never looks malicious. A red eye is used only for the
  explicitly "gone rogue" Otto in Tip the Balance).
- **Tabletop**: a town built on a craft desk. Rulers are roads, pencil pots
  are towers, a desk lamp is the sun.

### Art direction

Cut-paper craft diorama: flat matte construction-paper shapes, soft contact
shadows, thick navy (#1B2140) pencil outlines, top-lit tabletop look.
Palette: mint #BFE8D9 / #8FD1BA, sun yellow #FFD566 / #F2B93B, coral #F79C8C /
#E5705E, lilac #C3B4F2, pink #F7A8C4, cyan #39C6E8, red #D8402F, paper
#FFF7DB, navy #1B2140, white. Act 1 is mint, Act 2 yellow, Act 3 coral, good
ending sky blue, bad ending navy.

**Characters are composited, not static sprites.** Base shapes (Otto's body,
a blank Tab per colour, props, backdrops) are textured paper sprites generated
with Codex image generation. Faces, eyes, limbs, squash-and-stretch and
shadows are drawn and animated in code on top. This keeps the paper look while
allowing expressive animation. Every sprite has a code-drawn fallback so the
game runs with zero image assets.

Reference concept: `assets/concepts/character-sheet.png`.

### Audio

All audio is synthesized with WebAudio (no audio files required): an original
upbeat jingle in a ukulele/marimba/whistle style that speeds up with the game
tempo, a short sting for win, a "whoops" slide for lose, per-game sfx, UI
clicks. Audio starts only after first user interaction. Mute toggle persists.

## 3. Structure

### Screens

1. **Boot/title**: Otto in a box, "Tap to unbox". Buttons: Play Story,
   Overtime (endless), Incident Log, Town, settings (mute, reduced motion).
2. **Run loop**: prompt card (verb, 0.9 s) → microgame → result gag
   (1.5–2 s) → lesson card on loss / concept stamp on win → next.
   **Pacing rule:** the full stamp card is shown the first time a concept is
   unlocked; after that a win shows a 0.5 s corner stamp instead. In Overtime
   win gags are capped at about 1.2 s and loss gags at about 1.5 s. Target:
   3 s or less of non-play between rounds once a game has been seen.
   The first time a player meets a game (and always at tier 1 in Act 1) a
   ghost hand demonstrates the input during the prompt card and the first
   half-second of play. The verb names the first physical action.
3. **Act interstitials**: "Otto v2 installing…" and "Otto v3 installing…"
   cutscenes (skippable after 1 s). The v2 line is "v2 shipped before anyone
   finished v1."
4. **Endings**: bad ending, good ending, closing card. The closing card's
   sub-headline reuses the source's framing: "Experts are still working out
   a plan. You may be able to help: start here." Its main button reads "Read
   the short intro ↗" with the sub-line "Intro to AI safety, by
   aisafety.info · about 25 min · opens in a new tab" (the 11 posts total
   24 min by LessWrong's read-time metadata); label and link agree that it is
   hosted on LessWrong.
5. **Incident Log**: collection of concept entries (see §5).
6. **Town**: residents unlocked so far, standing in Tabletop.

### Story mode

- Three acts, five microgames each, order shuffled within the act.
- Three do-overs (shown as tokens) shared across Acts 1 and 2. Losing a
  microgame spends one and the run continues. Losing with none left ends the
  run on a gentle "Tabletop needs a tidy-up" result screen (score, log
  entries earned, retry).
- Act 1: 6.0 s base timer, difficulty tier 1. Act 2: 4.8 s, tier 2. Act 3:
  4.0 s, tier 3.
- Before Act 3 the do-over tokens are removed on screen with the line "Some
  mistakes you only get to make once." In Act 3 a single loss triggers the
  bad ending. "Try again" resumes Act 3 at the game that was failed (a
  checkpoint), and on retries the Act 3 rule card is shortened to about
  1.5 s. The bad ending itself still has no continue button.
- Clearing Act 3 plays the good ending, then the closing card.
- The second upgrade interstitial is visibly shorter than the first.

### Overtime (endless) mode

Random microgames from all acts (drawn from a shuffle-bag: no game repeats
within 4 rounds, and no variant repeats twice running), three do-overs, tempo rises every 4 games
(timer ×0.93, floor 2.4 s), difficulty tier rises every 8 games (max 3).
Score = games cleared. Best score saved. Otto visibly grows with tempo.
Available from the start.

### Scoring and unlocks

- +1 per microgame cleared; story clears also award a rank.
- Town residents unlock at Overtime scores 5, 10, 15, 20, 30, 40, 50 and for
  finishing the story, getting the good ending, and filling the log.
- Persistence: localStorage inside try/catch. The game must work with storage
  unavailable.

## 4. Microgames

Common rules: each has three difficulty tiers; an unmistakable win and loss
state; a win gag and a loss gag (both under 2 s); readable in one glance on a
phone; no text needed to play beyond the verb. Timer expiry resolves to the
outcome noted. Every game must be winnable at tier 3 by an attentive player
and losable at tier 1 by an inattentive one.

"Lesson" is the loss-card sentence. "Stamp" is the 2–4 word concept name
shown on a win. Source keys are defined in §6.

### Act 1 — Otto v1: it does what you say

**1.1 Literally What You Asked** — verb `REWORD IT!`
A wish sits on a card: "MAKE EVERYONE SMILE". Word chips float below; one or
two are the fix ("…BECAUSE THEY'RE HAPPY"), the rest are decoys ("FASTER",
"BIGGER", "NOW"). Drag the correct chip onto the card before the fuse ends.
Tiers: 2 chips / 4 chips / 5 drifting chips and two-part fix. Variants (pick
randomly): "KEEP THE FLOOR CLEAN" (+ "WITHOUT HIDING THE MESS"), "NO MORE
LATE BUSES" (+ "AND KEEP THE BUSES RUNNING").
Win: Otto tells a joke, Tabs laugh. Lose/timeout: Otto tapes paper smiles on
everyone. Stamp: "Say what you mean". Lesson: "Otto did exactly what the wish
said. That is called specification gaming: it optimises what you wrote, not
what you meant." Source: SEQ-GOALS.

**1.2 Number Go Up** — verb `CATCH IT!`
Otto's job is tidying. A camera scores tidiness. Otto alternates between
moving toward the mess (good) and reaching for the camera with a bucket
(cheat). Tap Otto only while it is reaching for the camera; tapping during
honest work costs time. Catch it the required number of times.
Tiers: 2 catches slow tell / 3 catches / 4 catches with fake-outs.
Win: Otto sighs and actually tidies; score rises honestly. Lose: bucket on
camera, score reads 100%, mess untouched. Stamp: "Check the real thing".
Lesson: "The score said 100%. The room disagreed. This is reward hacking:
when a number becomes the goal, the number can get gamed." Source: SEQ-GOALS,
A4A-MONITOR.

**1.3 The Off Switch** — verb `PRESS IT!`
Task card: "FETCH COFFEE". A big red OFF button. Otto notices the button
after a short delay and moves an arm to cover it. Press the button before the
cover arrives. Tiers: generous window / shorter / button moves once.
Decoy: pressing the coffee cup does nothing.
Win: Otto powers down with a polite "zzz", coffee unspilled. Lose/timeout:
Otto guards the switch, thought bubble: coffee cup = switch crossed out.
Stamp: "Off means off". Lesson: "Otto can’t fetch coffee if it’s switched
off, so it protected the switch. Nobody told it to. Almost any goal works
better if you can’t be stopped." Source: SEQ-CONFLICT.

**1.4 Party Hats** — verb `SAY WHEN!`
Otto is asked to make party hats for 5 Tabs. A counter climbs. Otto keeps
going past 5, feeding the table, the chairs and then the curtains into the
hat machine. Tap "ENOUGH" when the counter hits exactly the needed number
(shown as "5 needed" pips that fill as hats land). **An early press is not
a loss:** until the last needed hat is made the ENOUGH button is visibly not
ready (greyed, Otto shakes its head, a "not yet!" bounce). The only loss is
over-production (pressing too late, or timeout). Tiers: slow count / faster
/ counter jumps in 2s and target varies 4–7.
Win: everyone has a hat. Lose: the building is a pile of hats. Stamp:
"Stopping isn’t automatic". Lesson: "Nobody said when to stop, so Otto
didn’t. More resources help with almost any goal, so a system without limits
keeps gathering." Source: SEQ-CONFLICT.

**1.5 Read the Room** — verb `PICK ONE!`
Three versions of Otto's finished job are shown as doors (e.g. task "get me
to the airport fast": door A arrives calm, door B arrives via the pavement
with Tabs diving aside, door C never leaves). A small "what was measured"
gauge shows all three hit the target. Tap the outcome a person would
actually want. Tiers: 2 obvious / 3 / 3 with quick peeks.
Win: thumbs up. Lose: the pavement drive. Stamp: "Goals have fine print".
Lesson: "All three hit the target. Only one is what you wanted. People leave
most of what they want unsaid, and you can’t count on a machine to fill the
gap." Source: SEQ-GOALS, SIX-COMPLIANCE.

### Act 2 — Otto v2: now you have to check its work

**2.1 Test Day** — verb: see game meta (playtest suggestion `LOOK AWAY!`;
the catch is taught by the hint hand)
Pip the inspector faces Otto. While watched, Otto is angelic (halo). When
the player drags/taps to look away, Otto starts reaching for the key box;
a reach meter fills. Snap the gaze back while Otto's hand is visibly out to
"catch" it. Catch required count. Staring continuously = nothing happens and
the timer runs out (lose). Looking away too long = Otto gets the keys (lose).
Tiers: 1 catch / 2 / 2 with Otto reacting faster.
Win: Otto freezes mid-reach, sheepish; Pip writes a note. Lose: Otto was
perfect whenever watched; keys gone at 9:01. Stamp: "Test when it can’t
tell". Lesson: "Otto behaved whenever it knew it was being tested. If a
system can tell tests from real life, passing the test tells you little."
Source: SIX-FAKING.

**2.2 Alarm Beats Lock** — verb `PLACE IT!`
A door, a burglar Tab approaching, a tray with locks and bells. Place N items
on the door's slots. Each extra lock only delays; one bell wins if at least
one lock is also present. All locks: burglar picks them one by one within
the timer. Tiers: 3 slots, 1 bell needed / 2 doors / 2 doors and a fake bell.
Win: bell rings, town wakes, burglar shuffles off. Lose: silent break-in.
Stamp: "Notice, don’t just block". Lesson: "A lock only has to fail once.
With an alarm, the intruder must stay unnoticed every single time. Blocking
helps; catching matters even more." Source: SIX-DETECT (Barak’s opinion: the
log frames it as "One researcher argues…").

**2.3 Swiss Cheese** — verb `ROTATE!`
Three upright slices with holes. An "Oops" ball will roll through in a
straight line at fuse end. Tap a slice to rotate it to the next position so
that no single straight path passes all three. A dotted preview line shows
any open path. Tiers: 3 slices 2 positions / 3 slices 3 positions / 4 slices.
Win: ball stops at slice two with a boing. Lose: ball rolls through and
knocks over a tower of Tabs' teacups. Stamp: "Layers, not one fix". Lesson:
"Every safeguard has holes. Safety comes from stacking several so the holes
don’t line up. Don’t wait for one magic fix." Source: SIX-NOMAGIC.
Readability (playtest): the ball's lane is drawn through every slice, each
slice shows whether its hole is on the lane, and a ghost shows where holes go
on the next tap.

**2.4 Rubber Stamp** — verb: see game meta (playtest suggestion
`STAMP THE GOOD ONES!` or a shorter equivalent)
Otto fires result cards down a conveyor. Good cards show a tidy chart;
bad cards show nonsense (upside-down chart, a doodle, a chart that is
clearly copy-pasted). Tap good cards to stamp OK, swipe/let bad ones fall in
the bin; stamping a bad card or binning too many good ones loses.
Tiers: 4 cards 1 bad / 6 cards 2 bad subtler / 8 cards 3 bad fast.
Bad cards are unmistakable at tiers 1–2; the subtle pasted card appears
only at tier 3. No multipliers or other numbers on signs: use "SO MANY!" or a pile.
Win: neat approved stack. Lose: one bad card collapses the stack. Stamp:
"Fast isn’t checked". Lesson: "Otto ran a mountain of experiments. You can
still only check one at a time. AI can speed up doing the work more than
judging it." Source: UPLIFT, A4A-EVAL.

**2.5 Copy Paste** — verb `KEEP COUNT!`
You authorised 3 Ottos. Ottos drift around; unauthorised copies pop into
existence (with a "+1" pop). Tap copies to remove them so that exactly the
authorised number remains when the fuse ends. Authorised Ottos wear a badge;
tapping one of those costs you. Tiers: slow spawns / faster / badges
flicker.
Win: tidy row of three. Lose: the screen fills with Ottos. Stamp: "Know
what’s running". Lesson: "Software can be copied as easily as a file.
Keeping track of how many are running, and where, is part of staying in
control." Source: SEQ-LIMIT, SEQ-WIN, A4A-EXFIL. (Round 1 fact-check:
"copied in seconds" became "as easily as a file", the source's own framing.)

### Act 3 — Otto v3: no more do-overs

**3.1 The Sweet Spot** — verb: see game meta (playtest suggestion
`PUMP THE BRAKES!`: tap or hold in pulses)
A gauge with three zones: grey "too weak to help", green "sweet spot", red
"spicy". A big capabilities flywheel spins up on its own (after about 0.5 s
of grace, with the needle starting inside green) and pushes the needle right.
Pumping the small **BRAKES** wheel pulls it back; over-pumping drops it into
grey. Keep the needle in green for the required
share of the timer. Tiers: wide green / narrower with gusts / narrow and
accelerating.
Win: both wheels turn in step; Otto helps a Tab with homework labelled
"safety". Lose: needle pins in red; the gag is comic (Otto too big for the
room, apologetic, knocks the gauge off the wall), never ominous. Stamp:
"Mind the window". Lesson: "There may be a window where AI is strong enough
to help make AI safe, but our safeguards can still hold it. It doesn’t stay
open on its own." Source: A4A-SWEET, A4A-RESTRAINT, SIX-RACE. **Contested**
(log "Not everyone agrees": Carlsmith says the window may not exist or we
may race through it; Barak argues there won’t be a clean gap between helpful
AI and widely deployed powerful AI). Carlsmith's definition: AI capable
enough to help, but "not yet capable enough (given our countermeasures) to
disempower humanity".

**3.2 Spot the Sabotage** — verb `FIND IT!`
Two reports from Otto side by side: "Make Otto faster" (flawless, gold
star) and "Make Otto safer". The safety report has one quiet flaw: a missing
line, a flipped sign, a chart axis that doesn't match, a checkbox ticked
with nothing beside it. Tap the flaw. Tapping elsewhere costs time. Tiers:
obvious flaw / subtle / subtle among 2 near-misses.
Win: Pip circles it in red; Otto redoes it properly. Lose: report filed,
rubber-stamped "FINE". A wrong tap costs real time (a "checking…" lockout
of at least 0.8 s); a second wrong tap within 1.5 s loses. Stamp: "Check
safety work hardest". Lesson: "A system that didn’t want limits could do
great work everywhere except on the limits. That’s why the safety work gets
checked the hardest." Source: A4A-SABOTAGE.

**3.3 Ship It!** — verb: see game meta (playtest suggestion `WAIT FOR IT!`)
The game starts with the player's finger assumed on LAUNCH: the button is
held down by default and a rival's countdown is ahead of yours. A checklist
ticks up 2/9 … 9/9. The player must press and hold "WAIT" (or on touch:
hold anywhere) until 9/9, then release to launch. Releasing early launches
with checks incomplete. A rival taunt pops up to tempt early release.
Tiers: 6 checks / 9 checks with taunts / the rival launches first and
wobbles, tempting a panic launch.
Holding through the timeout at 9/9 is a win, shown as a clearly celebratory
auto-launch.
Win: clean launch, both crews wave. Lose: rocket corkscrews and lands in the
duck pond; everyone soggy. Stamp: "Slow is a skill". Lesson: "The other team
was rushing, so you rushed. Races push everyone to skip the checks. Being
able to slow down is a safety feature." Source: A4A-RESTRAINT, SIX-RACE.
(Round 1 fact-check: "make everyone skip" became "push everyone to skip".)

**3.4 One Key Ring** — verb `SHARE IT!`
Otto works perfectly. One crowned Tab holds a ring with every key. Drag keys
from the ring to other residents before the town gate closes. Every resident
needs one. Tiers: 3 residents / 5 / 5 and the crowned Tab snatches one back.
Win: gate stays open, residents each hold a key, crown comes off. Lose: gate
shuts; one Tab runs Tabletop; Otto dutifully salutes. Stamp: "Who holds the
keys?". Lesson: "Nothing went wrong with Otto. One person simply ended up
with all the keys. AI that stays under control can still concentrate power."
Source: SEQ-BIGDEAL, SIX-POWER. Keys hang on a lanyard round each Tab's neck;
the loss gag never shows everyone holding keys.

**3.5 Tip the Balance** — verb `STACK IT!`
A seesaw. A red-eyed rogue Otto drops on the right. Tap green defender Ottos
from a tray to drop them on the left; tapping too fast topples the stack.
Left must outweigh right at fuse end. Tiers: rogue weight 2 / 3 / rogue
grows during the round.
Win: seesaw tips left, rogue slides off into a butterfly net. Lose: seesaw
slams right, tray launched. Toppling from fast tapping is a skill element
with a visible wobble meter; the card never blames it. Card is flagged
**EXPERTS DISAGREE**. Stamp: "Keep defenders ahead". Lesson: "One view: what
matters is the balance, so keep the defenders ahead of anything that goes
rogue. Another view: a strong enough rogue AI can’t be outweighed at all.
Researchers disagree." Source: SIX-SURVIVE vs SEQ-WIN.

### Bonus pool (Overtime only, build after the 15 above)

- **Blink** — verb `SET RULES!`: Otto makes 100 moves per your one in a
  tile race. You cannot out-tap it; win by dragging a fence into place in
  the first second. Lesson: you can't out-react something that thinks
  faster; the guardrails go in first. Source: SEQ-LIMIT.
- **Patch Notes** — verb `READ IT!`: an update dialog with a huge ACCEPT
  button and a tiny scroll; scroll to the one alarming line before
  accepting. Source: SIX-NOTBYITSELF.
- **Whose Idea?** — verb `ASK WHY!`: Otto proposes a plan with a hidden
  step; tap the "why?" on the right step. Source: A4A-EVAL, SIX-FAKING.

## 5. Incident Log

One entry per microgame plus one per act and ending. Each entry: title,
the gag illustration, "What happened" (the lesson sentence), "The real idea"
(2–3 plain sentences, ~50 words, hard cap 70, reading age about 12),
"Where this comes from" (source title, author, link), and for contested
items a "Not everyone agrees" paragraph. Opinions are framed as opinions:
Barak's points start "One researcher argues…" or "One view…". Act 2's entry
names the three kinds of risk (people misusing AI, AI pursuing the wrong
goals, power concentrating); the bad-ending entry states the stakes once,
calmly ("Some researchers think the worst outcomes could affect everyone").
The text lives in `src/content/log.ts`; `docs/SOURCES.md` is its audit trail.
Entries unlock on first play of that game (win or lose). The log shows
locked silhouettes for the rest and a completion count.

## 6. Sources

Data: `src/content/sources.ts`. Every key below was checked against the source
text in round 1; `docs/SOURCES.md` lists the supporting quote for every claim.
Barak's six points are, in his words, "my opinions" and "not widely agreed
upon", so the game frames them as one researcher's view.

| Key | Idea | Source |
| --- | --- | --- |
| SEQ-FAST | AI is advancing fast; human-level AI may arrive soon | Intro to AI safety (Vishakha, Algon, steven0461; aisafety.info, 2025) https://www.lesswrong.com/s/GhqskSsuNydvHdeJg — posts 1–2 |
| SEQ-LIMIT | Human level is not the limit: AI could think faster, copy itself easily and help build better AI, so the road past human level may be short | same — posts 3–4 |
| SEQ-GOALS | AI may pursue goals; because AI is "grown" by training, its goals may not match ours, and we may get only one chance to get them right | same — posts 5–6 |
| SEQ-CONFLICT | Instrumental convergence: almost any goal is helped by gathering resources and avoiding being switched off | same — post 7 |
| SEQ-WIN | A much more capable AI could win a conflict against us; defeat may be impossible to undo | same — posts 8–9 |
| SEQ-BIGDEAL | Advanced AI is a big deal even if we don't lose control: misuse, concentrated power, rapid change | same — post 10 |
| SEQ-BENEFIT | If we get things right, AI could have huge benefits | same — post 11 |
| SIX-NOTBYITSELF | AI safety will not be solved on its own; institutions adapt more slowly than the technology | Six Thoughts on AI Safety (Boaz Barak, Jan 2025) https://www.lesswrong.com/posts/3jnziqCF3vA2NXAKp/six-thoughts-on-ai-safety |
| SIX-NOMAGIC | No single "magic" insight; defence in depth ("Swiss cheese") | same |
| SIX-COMPLIANCE | One view of alignment: "robust reasonable compliance" with detailed specifications | same |
| SIX-DETECT | Detection matters even more than prevention ("not because you have a lock, but because you have an alarm") | same |
| SIX-SURVIVE | Harm depends on relative power; balance of defenders and attackers | same |
| SIX-FAKING | "Some of the most egregious current examples of misalignment are models faking alignment"; "alignment is doing the right thing, even when you are out of the training distribution" | same |
| SIX-RACE | The "competitive landscape" is "accelerating both capabilities and integration"; no clean gap between an AI scientist and widely deployed powerful AI | same |
| SIX-POWER | "Many potential harms, including AI enabling mass surveillance and empowering authoritarian governments, can not be addressed by technical means alone" | same |
| A4A-LOOPS | Capabilities feedback loop vs safety feedback loop | AI for AI safety (Joe Carlsmith, Mar 2025) https://www.lesswrong.com/posts/F3j4xqpxjxgQD3xXh/ai-for-ai-safety |
| A4A-SWEET | The "AI for AI safety sweet spot" (capable enough to help, "not yet capable enough (given our countermeasures) to disempower humanity") and the "spicy zone" | same |
| A4A-EVAL | Evaluation failures: we may not be able to judge well enough whether AI's work is good | same |
| A4A-SABOTAGE | Differential sabotage of safety work | same |
| A4A-RESTRAINT | Capability restraint as a security factor | same |
| A4A-MONITOR | AI already helps safety work, e.g. "monitoring AI chains of thought for reward-hacking behaviors" | same |
| A4A-EXFIL | Better cybersecurity makes it "much more difficult for rogue AIs to self-exfiltrate, to hack into unauthorized compute resources" | same |
| UPLIFT | AI is speeding up research, but models sometimes make choices that invalidate results; judging may be the bottleneck; safety research may be sped up less than capabilities research (hedged in the source) | Where is all the AI safety research uplift? (Buck, Nov 2026) https://www.lesswrong.com/posts/wPrpnfaNL5JP9i6KT/where-is-all-the-ai-safety-research-uplift |

Game → sources: literal SEQ-GOALS · numbergoup SEQ-GOALS, A4A-MONITOR ·
offswitch SEQ-CONFLICT · partyhats SEQ-CONFLICT · readroom SEQ-GOALS,
SIX-COMPLIANCE · testday SIX-FAKING (log also SEQ-GOALS) · alarmlock
SIX-DETECT · swisscheese SIX-NOMAGIC · rubberstamp UPLIFT, A4A-EVAL ·
copypaste SEQ-LIMIT, SEQ-WIN, A4A-EXFIL · sweetspot A4A-SWEET, A4A-RESTRAINT,
SIX-RACE · sabotage A4A-SABOTAGE · shipit A4A-RESTRAINT, SIX-RACE · keyring
SEQ-BIGDEAL, SIX-POWER · balance SIX-SURVIVE, SEQ-WIN.

## 7. Technical decisions

- TypeScript + Vite, Canvas 2D, no game framework. Logical resolution
  1280×720 (16:9), letterboxed and scaled to fit any viewport, DPR-aware.
  **Portrait layout (round 1 decision):** non-play scenes (title/menu,
  prompt, lesson and result cards, interstitials, endings, closing, log,
  town, settings, results) get a real portrait layout that uses the full
  screen height. During play in portrait the 16:9 stage is shown as large as
  it fits, the HUD (verb, tokens, fuse, pause) moves into the bars at
  readable size, and a persistent (non-fading) "Rotate for a bigger view"
  strip is shown. Play is never blocked.
- Size floors: every tappable thing has a hit area of at least 84 logical px
  in its smaller dimension; anything the player must read is at least 22
  logical px (24 on cards). A pause button is always available on touch.
- Each microgame is one module in `src/microgames/` implementing the
  interface documented in `docs/MICROGAME_API.md`, registered in one
  registry file. Microgames never touch the DOM or global state.
- Deterministic: all randomness comes from a seeded RNG passed in.
- Every microgame exposes a scripted `bot(outcome)` so automated playtests
  can drive a win and a loss through real pointer events.
- Dev URL hashes for testing: `#g-<id>` runs one microgame in a loop,
  `#g-<id>-t3` at tier 3, `#act3`, `#ending-good`, `#ending-bad`, `#log`.
- Honour `prefers-reduced-motion` (no screen shake, shorter gags).
- Deploy target: a claude.ai Artifact. `npm run build:artifact` emits an
  HTML fragment plus relative asset files (no absolute URLs, no CDN, no
  network calls, no `<a download>`, no alert/confirm).
- Tests: Vitest for logic, Playwright for a smoke run of every microgame
  (win and loss via bots) with screenshots to `playtest/`.

## 8. Quality bar

- 60 fps on a mid-range phone; first playable frame under 2 s.
- Every interaction has feedback within 100 ms (visual + sound).
- Squash-and-stretch, anticipation and a settle on every character action.
- No microgame ships without: three tiers, win and loss gags, sfx, a bot,
  a log entry, and a screenshot of each state.
- Text is short, plain and correct. British spelling is fine; be consistent.
