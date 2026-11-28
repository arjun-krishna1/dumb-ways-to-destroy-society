# Review round 1 — playtest (triaged)

Reviewer: independent designer playing with real mouse input (second-attempt
human; no bots). Verdict: looks commercial, does not yet play like it. About a
third of the games can't be read in the first second; input grammar changes
between games; too much non-play time per round; Overtime repeats quickly.
All items ACCEPTED unless marked.

## Global rules (apply to every microgame)

- **The verb names the first physical action** and never contradicts it.
- **First-time hint**: the first time a player ever meets a game (and always
  at tier 1 in Act 1), a ghost hand demonstrates the input during the prompt
  card and the first half-second of play.
- **Input grammar**: in every drag game a tap on an item also sends it to the
  obvious target. Drops resolve at the POINTER position, not the
  spring-lagged sprite position. Items in flight when the fuse ends are
  resolved before the timeout is judged.
- **Overtime compression**: per-game `durationScale` must shrink with tempo so
  no game is visibly longer than its neighbours (keyring 7.5 s and sabotage
  6.2 s next to 5 s games broke the speed-up feel). Cut content rather than
  extend time at high tempo.
- **Variety**: a shuffle-bag for games (no repeat within 4 rounds) and for
  variants inside a game (never the same variant twice running).

## P0

1. **rubberstamp**: "CHECK IT!" doesn't say tap the good ones; cold players
   tap the bad card. Verb → "STAMP THE GOOD ONES!" (or shorter equivalent);
   ghost hand stamps a good card; bad cards unmistakable at tiers 1–2 (big
   doodle, upside-down with red scribble), subtle pasted card only at tier 3;
   cards bigger.
2. **sweetspot**: "HOLD IT!" teaches the wrong action (holding over-pumps).
   Verb → "PUMP THE BRAKES!" (tap/hold in pulses). Tier 3 starts on the edge
   of green: give ~0.5 s grace before the capabilities wheel spins up and
   start inside green with margin. Make time-in-green progress loud and
   obvious. Loss gag: the giant Otto eye sliding over the frame reads as
   menacing — make it comic (Otto too big for the room, apologetic, knocks
   the gauge off the wall), never ominous.
3. **swisscheese**: rule unreadable. Draw the ball's lane through every
   slice; on each slice highlight whether its hole is on the lane (open ring
   = aligned, solid tick = blocked); show a ghost of where holes go on the
   next tap; tier 2 uses 2-position slices; larger holes.
4. **sabotage**: spray-tapping wins (55 random taps won). A wrong tap costs
   real time (≥ 0.8 s lockout with a clear "checking…" animation) and a
   second wrong tap within 1.5 s loses ("rubber-stamped without reading").
   Enlarge the reports and flaws for phones.
5. **Act 3 retry**: one loss still triggers the bad ending, but "Try again"
   resumes Act 3 at the game that was failed (checkpoint), and the Act 3 rule
   card is shortened to ~1.5 s on retries.

## P1

6. **Engine bug**: loading `#act3` (and probably `#act2`) on a fresh page
   hangs on a blank navy screen. In `src/engine/scene.ts` `go()` with no
   current scene calls `scene.enter()`, which calls `go()` again, and then
   `mode` is reset to `'idle'`, cancelling the queued transition. Set
   `mode = 'idle'` before `enter()` or return early if a next scene was
   queued. Add a playtest check that loads each hash fresh.
7. **Verbs**: shipit "LET GO!" → "WAIT FOR IT!"; testday "PEEK!" → a verb for
   the hold ("LOOK AWAY!"), with the catch taught by the hint hand.
   (shipit: winning by holding through the timeout at 9/9 stays a win —
   NOT changing that; over-caution should not be punished in a game about
   slowing down. But make the auto-launch at fuse end clearly celebratory.)
8. **Pacing**: ~6 s of non-play per ~5 s of play. After a concept's first
   unlock, replace the full stamp card with a 0.5 s corner stamp. In Overtime
   cap win gags at ~1.2 s and loss gags at ~1.5 s (cards unchanged on first
   sight). Target ≤ 3 s between rounds after first sight.
9. **Overtime repetition**: shuffle-bag (see global rules); add variants:
   literal +3 wishes, readroom +3 tasks, numbergoup/partyhats small
   variations (different mess/props, target counts).
10. **keyring**: keys hang on a lanyard round each Tab's neck so ownership is
    obvious; thought bubble stays until the key lands; the loss gag must
    never show everyone holding keys; tap sends the next key.
11. **readroom** has no challenge at tiers 2–3: make wrong doors plausible at
    a glance (calm-looking result with a small disaster in the background).
12. **balance**: why the stack topples isn't legible (4 taps toppled, a
    30-tap mash won). Make wobble a visible meter on the stack itself with a
    clear warning state; mashing must reliably lose.
13. **copypaste**: badged vs unbadged Ottos are hard to tell apart in motion
    — make authorised Ottos unmistakable (lanyard badge + colour band).
14. **numbergoup** tier 2: the tap target moves while Otto carries the
    bucket — enlarge the hit area.
15. **partyhats**: the target number isn't obvious cold — show "5 needed"
    pips that fill as hats land.
16. **Difficulty curve**: Act 2 jumps unevenly (copypaste, rubberstamp,
    swisscheese lost back to back); Act 3 is dominated by sweetspot/keyring
    precision rather than understanding. Re-tune those five so an attentive
    first-time player clears each most of the time in Story.

## P2

17. Pause shows the live board (lets players study puzzles): cover the stage
    while paused.
18. Bad ending: "WHOOPS." is low contrast against navy.
19. Confirm the story rank counts do-overs used in Acts 1–2.

## Keep as-is

The lose gags of numbergoup, copypaste, literal, testday, swisscheese and
rubberstamp; Act 3 framing and the v3 cutscene being shorter; the bad-ending
"no continue button" beat; the good ending and closing card; copypaste's
ALLOWED ≠ RUNNING counter; readroom's all-✓ gauges; sabotage's answer-key
layout; lesson-card writing.

## Not tested by the reviewer

Audio; real touch devices; reduced motion; keyboard play; Town and unlock
thresholds; persistence. Reflex games were played open-loop, so reported
failure rates are an upper bound.
