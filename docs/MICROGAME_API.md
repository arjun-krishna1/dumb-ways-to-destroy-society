# Microgame author's guide

How to build one microgame for *Totally Under Control*. `docs/GAME_DESIGN.md` is the
source of truth for **what** each game is. This file covers **how** to build one so it
plugs into story mode, Overtime, the Incident Log, the bots and the tests without
anything else changing.

The two reference games are worth reading before you start:

- `src/microgames/offswitch.ts`: 1.3 *The Off Switch*. Tap timing, a decoy, springs and
  a thought-bubble gag. About 300 lines.
- `src/microgames/literal.ts`: 1.1 *Literally What You Asked*. Drag and drop, keyboard
  support, three scene variants and `Timeline` gags.

---

## 1. Quick start

```bash
npm install
npm run dev                      # http://localhost:5173/#g-<your-id>  (and #g-<your-id>-t3)
npm test                         # headless: every registered game x every tier x 5 seeds, win and lose
npm run playtest                 # builds the artifact, runs Playwright, writes playtest/screens/
```

1. Copy `src/microgames/offswitch.ts` to `src/microgames/<id>.ts` and rename the export.
2. Add the import to `MICROGAMES` in `src/microgames/registry.ts`. That is the only shared
   file you edit, apart from your log entry.
3. Add your Incident Log entry to `LOG` in `src/content/log.ts`, using the same `id`.
4. Open `#g-<id>` (it loops your game at tier 1). Press <kbd>`</kbd> to open the debug
   overlay. With the overlay open, **W** wins, **L** loses, **N** skips the card and **F**
   speeds time up (×2, then ×4).

Story mode and Overtime pick up registered games automatically. A story act plays up to
five games from its own act. While an act has no games yet, it borrows every registered
game at that act's tier, so the whole flow stays playable.

## 2. The contract

```ts
// src/microgames/types.ts (abridged)
export interface MicrogameDef {
  meta: MicrogameMeta;
  create(ctx: MicrogameContext): Microgame;
  illustration?(g, box: { x, y, w, h }, t: number): void;   // small loss-gag picture for the Incident Log
}

export interface MicrogameMeta {
  id: string;              // 'offswitch', used in #g-offswitch and as the log entry id
  number: string;          // '1.3'
  title: string;           // 'The Off Switch'
  verb: string;            // 'PRESS IT!' (upper case, ends with "!")
  act: 1 | 2 | 3 | 'bonus';// 'bonus' = Overtime only
  stamp: string;           // win stamp, 2–4 words: 'Off means off'
  lesson: string;          // loss-card sentence, copied verbatim from GAME_DESIGN.md
  sources: SourceKey[];    // keys from src/content/sources.ts, e.g. ['SEQ-CONFLICT']
  timeoutOutcome: 'win' | 'lose';
  contested?: boolean;     // the loss card says EXPERTS DISAGREE (3.5)
  durationScale?: number | [t1, t2, t3];   // multiplies the act timer (default 1)
  gagSeconds?: number;     // ≤ 2, default 1.8, multiplied by 0.7 under reduced motion
  backdrop?: 'act' | 'none';               // default 'act': the act backdrop is drawn for you
  input: ('tap' | 'drag' | 'hold' | 'release')[];
}

export interface Microgame {
  update(dt: number): void;                // fixed 1/60 s step; runs during 'play' AND 'gag'
  draw(g: CanvasRenderingContext2D, alpha: number): void;   // 1280×720 stage space
  onPointer?(e: InputEvent): void;         // play phase only
  onKey?(k: KeyName): boolean | void;      // return true when handled
  primaryTarget?(): { x, y } | null;       // where Space/Enter "presses"
  onResolve?(outcome, cause: 'player' | 'timeout'): void;    // start your gag here
  onTimeout?(): 'win' | 'lose';            // optional dynamic timeout result
  inFlight?(): boolean;                    // optional: an item is still landing (§6)
  bot(outcome: 'win' | 'lose'): BotScript; // scripted player for the tests
}
```

### What `ctx` gives you (`MicrogameContext`)

| Field | Meaning |
| --- | --- |
| `rng` | Seeded `Rng`: `next() range() int() chance() sign() pick() shuffle() fork()`. **The only randomness you may use.** |
| `tier` | 1, 2 or 3. In story mode tier = act. In Overtime the tier rises every 8 games. |
| `duration` | Seconds on the fuse: act timer (6.0 / 4.8 / 4.0) × your `durationScale`. In Overtime it falls to a 2.4 s floor. |
| `tempo` | Speed relative to Act 1 (6 / duration). Use it, or `duration`, to fit your timings. |
| `act`, `ottoVersion` | The visual act (1 mint, 2 yellow, 3 coral) and the Otto version to draw. |
| `reducedMotion` | Avoid big flashes and large camera moves when this is true. `shake()` already does nothing then. |
| `time`, `timeLeft`, `progress` | Seconds since play began (keeps counting through the gag), seconds left on the fuse, and 0→1 through the fuse. |
| `phase`, `outcome`, `gagTime`, `gagDuration` | `'play'` → `'gag'` → `'done'`. `outcome` is set from resolution onward. |
| `win()`, `lose()` | Resolve the round. Idempotent, and ignored outside `'play'`. |
| `sfx(name, opts?)` | Synth sound effects (list in §5). `opts.pitch` and `opts.volume` are multipliers. |
| `fx` | Particles: `confetti puff sparks stars scraps(x, y, opts)`. |
| `shake(0..1)` | Screen shake. Honours reduced motion. |
| `pointer` | Live pointer state: `{x, y, down, held, dragging, startX, startY}`. |
| `lastRelease` | The last pointer release this round: `{x, y, time, dragged, fromKey}` or `null`. Resolve drops **here** (see §6). |
| `pickVariant(key, count)` | Index of the scene variant to use this round (see §12). Never the same index twice running for your game within a run. |
| `pace` | `'story'`, `'overtime'` or `'single'` (practice). You rarely need it: the harness applies Overtime pacing for you (§12). |
| `gagSpeed` | 1 in Story; in Overtime the gag runs this much faster than real time (≤ ~1.7). `update(dt)` already gets the scaled `dt`. |

### Lifecycle

```
prompt card (0.9 s, your scene drawn dimmed under the verb; update() is NOT called)
  → play: update/draw every step, the fuse burns, onPointer/onKey are delivered
      ├─ you call ctx.win() / ctx.lose()           → cause 'player'
      └─ the fuse runs out → onTimeout?() ?? meta.timeoutOutcome → cause 'timeout'
  → onResolve(outcome, cause); the harness plays the win sting or the "whoops" itself
  → gag: update/draw continue for gagDuration (game) seconds; input is off; the fuse stops
      (in Overtime the gag plays faster so it lasts ≤ 1.2 s on a win, ≤ 1.5 s on a loss)
  → run scene: concept stamp (win) or lesson card (loss), then the next game
```

Resolve as soon as the result is certain. If Otto's hand lands on the switch, call
`ctx.lose()` then and there rather than waiting for the timer. The gag starts right away
and the pacing stays brisk.

## 3. Rules

1. **No DOM, no globals.** Don't touch `window`, `document`, `localStorage`, timers,
   `Date.now()`, `Math.random()` or `performance.now()`. Use `ctx.time` and `ctx.rng`.
   Everything else you need comes in through `ctx` or the kit.
2. **Stage space is 1280×720.** The run scene handles letterboxing, DPR and resizing.
3. **HUD safe zones.** Keep interactive things out of the top 96 px (verb pill and do-over
   tokens) and the bottom 64 px (the fuse): `HUD_SAFE = { top: 96, bottom: 656 }`. The desk
   edge in the act backdrops sits at about y = 470–510. Characters usually stand at
   y ≈ 620–650.
4. **Readable in one glance on a phone.** Make targets at least 90 px across. No text
   needed to play beyond the verb. Text that *is* the mechanic, like literal's word chips,
   is fine.
5. **Feedback within 100 ms.** Every press gets a sound and a visual response: a squash,
   a spring kick or a particle burst. Decoys respond too (offswitch's cup goes "clink"),
   they just don't count.
6. **Anticipation, squash and settle** on every character action. `Spring` and `Spring2`
   make this nearly free.
7. **Fit the fuse.** Author your timings for a 6 s fuse, then compress them:
   `const k = clamp(ctx.duration / 6, 0.6, 1)` (see offswitch). Every tier must be
   winnable on the 2.4 s Overtime floor. The unit tests check this. In Overtime the harness
   caps your fuse at **base × 1.25** whatever your `durationScale` says, so at high tempo
   cut content (fewer keys, fewer cards) rather than relying on a longer fuse.
8. **Winnable at tier 3 by an attentive player, losable at tier 1 by an inattentive one.**
   An idle player must end in `meta.timeoutOutcome`. This is also tested.
9. **Gags are under 2 s** and must survive compression: write gag timing against
   `ctx.gagTime` / `ctx.gagDuration`, a `Timeline` or springs driven by `update(dt)`, never real
   time, so the Overtime speed-up (`ctx.gagSpeed`) keeps everything in sync. Put the payoff in
   the first ~1.2 s. Gags show the concept. Otto is never evil: eye shapes are dot,
   happy, wide, off, sad or closed. The red eye is reserved for the rogue Otto in 3.5.
   No gore and no death imagery.
10. **Text** follows GAME_DESIGN.md exactly (verb, stamp, lesson). Use British spelling.

## 4. Bots

`bot(outcome)` returns a generator that yields pointer actions in stage coordinates. The
harness advances it once per fixed step. In the browser every action is dispatched as a
**real DOM `PointerEvent`** on the canvas, so it travels the same path a finger does. In
Vitest the actions go straight into the gesture recogniser.

```ts
import { drag, hold, idle, press, release, tap, wait, waitUntil, type BotScript } from './bot';

bot(outcome): BotScript {
  return (function* () {
    yield* wait(0.3);
    if (outcome === 'win') yield* tap(button.x, button.y);
    else yield* tap(CUP.x, CUP.y);        // hit the decoy: it exercises the decoy path
    yield* idle();                        // then let the round end
  })();
}
```

- `drag(from, to, seconds)` takes points or **functions**, so it can follow drifting targets.
- `const dt = yield;` inside your own loop gives you the step length.
- Read your game's live state through closures (positions, phases). That is how literal
  finds the right chip.
- A losing bot should lose the way a player would: hit the decoy, release early, or
  just wait. Don't call `ctx.lose()` yourself.

## 5. Kit reference (`import { … } from '../kit'`)

**Characters**

| Call | Notes |
| --- | --- |
| `drawTab(g, {x, y, size, colour, expression, lookAt, squash, arms, accessory, t, seed, lift, tilt, walk, silhouette, eyesClosed})` | `(x, y)` is the ground point between the feet. `colour`: `yellow coral lilac mint white pink cyan navy` (navy is the burglar). `expression`: `happy neutral surprised worried sad laugh cheer sleepy taped determined smug`. `arms`: `none down up wave point hold hips shrug` or `{l, r}` angles in radians (0 = straight down). `accessory`: `clipboard crown partyHat mask glasses bow sash key` (one or an array). Returns a rig: `{head, mouth, top, handL, handR}`. Pass `t` and a per-character `seed` so the idle bob and blinks run out of sync. |
| `drawOtto(g, {x, y, radius, version, eye, eyeColour, glow, lookAt, t, bob, squash, tilt, antennaSway, armL, armR, ground, halo, bodyColour, ballColour, badge, alpha})` | `(x, y)` is the centre of the sphere. `eye`: `dot happy wide off sad closed squint`. An arm is `{to: {x, y}, hand: 'mitten' \| 'palm' \| 'point' \| 'none', bend, size}`. `ground` sets the y of the contact shadow (`null` for none). `badge: {text}` gives the authorised-copy badge in 2.5. Returns a rig: `{centre, eye, antennaTip, top, bottom, shoulderL, shoulderR}`. |

**Paper primitives**: `paperRect(g, x, y, w, h, style)`, `paperCircle`, `paperEllipse`,
`paperPoly(g, points, style)`, `paperShape(g, points, style)`, `contactShadow(g, x, y, rx)`,
`pencilLine(g, points, width)` and `limb(g, a, b, bend)`. `style` is
`{fill, outline (null = none), lineWidth, shadow, lift, grain, sheen, seed, wobble, alpha}`.
Edges wobble by a fixed seed and stay still between frames. Every shape gets grain, a
top-lit sheen and a soft lifted-paper shadow.

**Props**: `sign(g, x, y, label, {size, fill, colour, rotate, post})`, `card`,
`noteCard`, `bubble(g, x, y, w, h, {tail, thought, scale})`,
`say(g, x, y, words, {tail, thought, scale, size, maxWidth})`,
`stamp(g, x, y, label, {slam, rotate, size, sub, colour})` (rubber stamp with ink gaps),
`tape(g, x, y, w, h, rot)`, `exclaim(g, x, y, '!' | '?', pop)` and
`handHint(g, x, y, t, 'tap' | 'drag' | 'hold', to?)`.

**Text**: `text(g, str, x, y, {size, family: 'display' | 'body', weight, colour, align,
outline, outlineWidth, maxWidth (shrinks to fit), rotate, alpha, shadow})`,
`paragraph(g, str, x, y, maxWidth, opts)` and `wrap()`. The fonts are Baloo 2 (display)
and Figtree (body). They are bundled, so nothing is fetched over the network.

**Animation**: `Spring(value, stiffness, damping)` with `.target`, `.kick(v)`, `.update(dt)`
and `.value`; `Spring2` for x/y; `Timeline` with `.at(t, fn)`, `.span(a, b, p => …)`,
`.wait(s)`, `.then(fn)` and `.tween(dur, fn)`; `ease.*` (`quadOut`, `cubicInOut`, `backOut`,
`elasticOut`, `bounceOut` and others); `lerp`, `clamp`, `remap`, `phase(t, start, dur)`,
`pulse`, `damp`, `approach`; and `Interp` if you want interpolated drawing with `alpha`.

**Scene**: `drawBackdrop(g, theme, {t, dim, plain, sprite})` is drawn for you unless
`meta.backdrop === 'none'`. `actTheme(act)`, `C` (palette), `TAB_COLOURS`, `THEMES`,
`W`, `H`, `GROUND_Y`, `HUD_SAFE`.

**Sprites**: `drawSprite(g, id, x, y, {w, h, scale, rotate, alpha, flipX, anchor, squash})`
returns `false` when the sprite is missing. **Always** write a code fallback:

```ts
if (!drawSprite(g, 'prop-coffee-cup', x, y, { w: 104, anchor: [0.5, 1] })) drawCupInCode(g, x, y);
```

The ids come from `public/assets/manifest.json` (the art pipeline owns it; see
`tools/art/README.md`). A sprite's nominal size is `width / 2 × height / 2` stage px, its
manifest `anchor` is placed at `(x, y)`, and sprites carry no faces, limbs or shadows.
Props already exist for most of the 15 games (`prop-camera`, `prop-bucket`,
`prop-padlock`, `prop-bell`, `prop-cheese-a/b/c`, `prop-conveyor`, `prop-result-card`,
`prop-flywheel-big/small`, `prop-gauge`, `prop-needle`, `prop-rocket`, `prop-key-box`,
`prop-seesaw-plank`, `prop-fulcrum`, `prop-hat-machine` and more). The Tab and Otto bodies
are composited from `tab-<colour>`, `otto-body`, `otto-visor` and `otto-ball` automatically.

**Sound effects** (`ctx.sfx(name)`): `click tick hover tap grab drop pop snap whoosh swish
boing spring thud ding buzz wrong clink paper tape stamp squeak zap powerdown powerup zzz
alert alarm bell laugh cheer gasp fuse sparkle count go win whoops`. Don't play `win` or
`whoops` yourself, because the harness does it on resolution. To add a sound, add a recipe
to `src/engine/sfx.ts` and its name to `SFX_NAMES`. Keep it under 0.6 s.

## 6. Input

`onPointer(e)` receives `down move up cancel` plus the recognised gestures `tap`
(< 0.32 s and < 22 px), `hold` (0.35 s without dragging), `dragstart`, `drag` and
`dragend`. Every event carries `x, y, held, startX, startY` and `fromKey` in stage
coordinates. Only one pointer is tracked. For a "hold" game, use `down` and `up` (or
`ctx.pointer.down`) rather than waiting for `hold`.

**Drop at the pointer.** Resolve a drop where the finger let go, not where a spring-lagged
sprite happens to be: use the `up`/`dragend` event's `x, y`, or `ctx.lastRelease` (`{x, y, time,
dragged, fromKey}` in stage coordinates, kept until the next release). Then animate the sprite
into the slot.

**Releases at the buzzer.** When the fuse runs out the harness waits one step before judging the
timeout, so a release that arrives in the same frame as the fuse expiring is delivered to your
`onPointer` first and can still win. A press that *starts* after the fuse is out is ignored. If a
release launches something that resolves the round when it lands (an item flying to a slot),
implement `inFlight(): boolean`; the harness then holds the timeout for up to 0.5 s while it
returns true, so call `ctx.win()` / `ctx.lose()` on landing.

**Keyboard**: Space/Enter mirrors the primary tap. With `primaryTarget()` defined, Space
down and Space up become pointer `down` and `up` at that point, so taps *and* holds work.
For anything richer, handle `onKey` (`primary`, `primaryUp`, `next`/`prev` for Tab,
arrows `up`/`down`/`left`/`right`) and return `true`. Literal uses arrows or Tab to pick a
chip and Space to place it.

## 7. Incident Log entry

Add your entry to `src/content/log.ts`:

```ts
{
  id: 'offswitch', kind: 'game', title: 'The Off Switch', order: '1.3',
  whatHappened: '<exactly meta.lesson>',
  realIdea: '2–3 plain sentences, ~50 words (the test allows 30–75). No invented statistics.',
  sources: ['SEQ-CONFLICT'],
  contested: 'Only for contested items: the "Not everyone agrees" paragraph.',
}
```

The entry unlocks the first time the game is played, win or lose. Its picture is your
`illustration(g, box, t)`: a small static drawing of the loss gag, which must fit any box
from about 160×85 up to 360×300.

## 8. Testing your game

You don't have to write anything for the common checks. Once you register the game:

- **Vitest** (`tests/microgames.test.ts`) runs your bot to a win and a loss at every tier
  across 5 seeds, checks that an idle player gets `timeoutOutcome`, that every tier can be
  won on the 2.4 s Overtime floor, that the game is deterministic for a seed, that every
  frame draws without throwing on a headless canvas, that resolution happens once, and
  that your metadata and log entry are complete.
- **Playwright** (`npm run playtest`) builds the artifact, serves it inside a host
  skeleton with a strict CSP and plays each game via bots: win and loss at each tier, plus
  an idle run. It fails on any console error. It saves screenshots for tiers 1 and 3 to
  `playtest/screens/g-<id>-t<tier>-<win|lose>-{a-prompt,b-play,c-gag,d-result}.png`.
  **Look at them.** That is your "screenshot of each state" deliverable.

The smoke run also fresh-loads every dev hash (non-blank, progressing scene), plays 30
Overtime rounds checking the no-repeat rule, the fuse cap and the gag caps, and checks that the
artifact holds no PNG/JPEG data URIs.

To add a game-specific browser check, append a block to `playtest/smoke.mjs` after the
per-game loop. `window.__tuc` has `route(hash)`, `setAuto('win' | 'lose' | [..] | null)`,
`state()`, `results()`, `sfx()`, `toClient(x, y)`, `setTimeScale(n)`, `rounds()` (pacing record
per round), `screen()`, `pixels()`, `frameCost(frames)` and `backdropCache(on)`. Drive real
clicks with `page.mouse.click(...toClient(x, y))`.

## 9. Dev hashes

| Hash | Opens |
| --- | --- |
| `#g-<id>` / `#g-<id>-t2` / `#g-<id>-t3` | One microgame on loop at that tier (practice mode) |
| `#story`, `#act2`, `#act3` | Story mode from that act (`#act3` starts with the do-overs removed) |
| `#overtime` | Overtime |
| `#ending-good`, `#ending-bad`, `#closing` | Endings and the closing card |
| `#log`, `#town` | Incident Log, Town |

Only plain `#name` hashes work. The artifact host rejects query strings.

## 10. Checklist (a game doesn't ship without all of these)

- [ ] One module in `src/microgames/<id>.ts`, exported `MicrogameDef`, added to `registry.ts`
- [ ] `meta` copied from GAME_DESIGN.md: verb, stamp, lesson, sources, act, number; `timeoutOutcome` per spec
- [ ] Three tiers that match the spec's tier line; tier 3 winnable at 2.4 s, tier 1 losable by waiting
- [ ] Only `ctx.rng` for randomness; no DOM, timers or globals
- [ ] Clear win state and loss state; resolves as soon as the outcome is certain
- [ ] Win gag and loss gag, each < 2 s, showing the concept; Otto never menacing
- [ ] Every interaction answers within 100 ms with a sound and a visual
- [ ] Squash, anticipation and settle on character actions; Tabs blink and look at the action
- [ ] Nothing interactive in the HUD safe zones; targets ≥ 90 px
- [ ] Keyboard: `primaryTarget()` or `onKey`
- [ ] `bot('win')` and `bot('lose')` drive pointer actions only
- [ ] Sprites via `drawSprite` with a code fallback (try deleting `public/assets` locally: the game must still look right)
- [ ] Incident Log entry in `src/content/log.ts` (+ `illustration`)
- [ ] `npm test` and `npm run playtest` pass; you have looked at your screenshots

## 11. Things that are easy to get wrong

- `update()` keeps running during the gag. Guard play-only logic with `ctx.phase === 'play'`.
- `ctx.time` keeps counting during the gag. For gag timing use `ctx.gagTime`, a
  `Timeline` started in `onResolve`, or springs.
- The prompt card draws your scene **before** the first `update()`. Make the initial
  state presentable, for example by placing things at their home positions in `create()`.
- `Spring2(x, y)` starts with *target = value*. Call `setTarget()` to send it somewhere.
- The act backdrops are busy illustrations. The run scene adds a light paper wash
  (`dim: 0.16`) and the harness adds a stronger per-act figure/ground wash on top (§12).
  Navy outlines and saturated fills read well on top of it, pale shapes without outlines do
  not. A prop the same colour as the act wall (coral in Act 3, yellow in Act 2) still needs
  `propHalo` or a tint swap.
- Don't play `win`/`whoops` stings yourself, and don't draw the HUD.

## 12. Pacing, variety, figure/ground and reduced motion (what the harness does for you)

**Overtime pacing.** Overtime deals games from a shuffle-bag: every registered game comes up
once before any repeats, and no game repeats within 4 rounds. In Overtime the harness:

- caps the fuse at `base × 1.25` (`OVERTIME_MAX_SCALE`), whatever `durationScale` says;
- caps the gag at 1.2 s (win) / 1.5 s (loss) of real time by playing it faster: `update(dt)`
  gets `dt × ctx.gagSpeed` and `ctx.gagTime` still runs `0 → ctx.gagDuration`, so a gag written
  against game time just plays quicker. Story and practice timings are unchanged.

Games currently over the cap (clamped in Overtime; owners should cut content at high tempo):
`keyring` 1.2/1.5/1.75, `numbergoup` 1/1/1.4 (tier 3), `sabotage` 1.15/1.2/1.3 (tier 3). The
Vitest run prints the live list (`overtimeOverCap(MICROGAMES)`), and the debug overlay shows the
current round's pace, fuse and gag time.

**Variants.** `ctx.pickVariant(key, count)` returns an index in `0..count-1`:

```ts
const WISHES = [smile, floor, buses, …];
const wish = WISHES[ctx.pickVariant('wish', WISHES.length)];
```

Within one run (a story, an Overtime run, a practice loop) your game never gets the same index
twice in a row for that key, and every index comes up before one repeats. The result is
stable for the round (call it again with the same key and get the same answer) and
deterministic from the round's seed. In tests (`simulate`) with no run it's a pure function of
the seed. Prefer it over `ctx.rng.pick` for whole-scene variants (wishes, tasks, props).

**Figure/ground.** When `meta.backdrop` is `'act'`, the harness draws a per-act paper wash over
the backdrop before your `draw()` (`PLAY_WASH` in `src/kit/backdrop.ts`: a uniform part plus a
stronger band across the busy skyline, y ≈ 110–520; strongest on coral). For an interactive prop
that still blends in, draw a halo under it:

```ts
import { propHalo } from '../kit';
propHalo(g, x, y, w, h);                       // soft paper backing + contact shadow at y + h
propHalo(g, x, y, w, h, { ground: null, alpha: 0.4, spread: 20 });   // floating, lighter
```

The wash is tunable in one place (`tunePlayWash('coral', { base, band })`, or `'all'`), so it
can be dialled down when calmer backdrop art lands. New backdrop images: add them to the
manifest under the ids in `BACKDROP_SPRITES` (`bg-act1`, `bg-act2`, `bg-act3`, …); the
composite cache, letterbox bars and WebP build pick them up with no code change.

**Reduced motion.** Handled centrally: `ctx.shake()` is a no-op; `ctx.fx` bursts are thinned to
about a third (confetti, scraps) or a half (sparks, stars) with calmer launch speeds; gags are
0.7× as long; the run scene skips its own confetti. Game authors still must, when
`ctx.reducedMotion` is true: avoid full-screen flashes and rapid pulsing (> 3 Hz) of large
areas, avoid big camera/stage moves and spins you code yourself, and avoid long screen-filling
floods you draw yourself (show the end state instead).

## 13. Screen space outside the stage (letterboxing)

The stage stays a fixed 1280×720 logical canvas, scaled to fit, with unchanged input mapping.
The bars around it are painted with the current scene's act wall/desk colours (sampled from the
backdrop edges) and paper grain; a scene's `bar` colour picks the theme. For UI drawn in the
bars (e.g. a portrait HUD), `Stage` (`src/engine/stage.ts`) offers, in CSS px relative to the
canvas:

| API | |
| --- | --- |
| `stage.viewport` | `{ width, height, dpr }` |
| `stage.stageRect` | `{ x, y, w, h, scale }` where the stage sits (`scale` = CSS px per logical px) |
| `stage.bars` | `[{ side: 'top' \| 'bottom' \| 'left' \| 'right', x, y, w, h }]` |
| `stage.screenInfo()` | all of the above plus `portrait` |
| `stage.addScreenLayer(fn, order?)` | `fn(g, info)` runs every frame after the stage and the bars, with a CSS-px transform and no clip. Returns a remover. |
| `stage.drawScreen(fn)` | the same, once, now (call after `stage.end()`) |
| `stage.stageToScreen(x, y)` / `stage.screenToStage(x, y)` | convert points (stage coords may fall outside 0..1280 in the bars) |
| `stage.barStyle` | override the bars for every scene (a theme name like `'coral'`, or a colour); `null` follows the scene |

HUD data for drawing outside the stage: `MicrogameRun.hud()` returns `{ verb, remaining (1→0),
timeLeft, duration, burning, phase, outcome, pace }`; do-over tokens come from
`mode.tokens()`.

## 14. Build notes

`npm run build:artifact` re-encodes every sprite and backdrop to WebP (`scripts/webp.py`, Python
PIL: sprites q78 with alpha q70, backdrops q68, picked from before/after crops) and packs the
WebP under the original `.png`/`.jpg` key, so the manifest and the dev server (which serves the
PNG/JPEG sources in `public/`) are unchanged. The build fails if any PNG/JPEG data URI is left.
`TUC_NO_WEBP=1` skips the step.
