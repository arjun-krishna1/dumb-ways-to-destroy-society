# Art pipeline

Sprites and backdrops for *Totally Under Control* are generated with the Codex
CLI's built-in image generation, then keyed, sliced, resized and optimised here.

```
tools/art/
  jobs.json          every generation job: prompt pieces, grid layout, output ids, sizes, anchors
  art.py             runner + post-processing (Python, PIL + numpy only)
  raw/               raw generations (<job>.png, git-ignored: regenerate with `gen`),
                     prompts actually sent (<job>.prompt.txt) and Codex logs (committed)
  raw/debug/         alpha masks with detected pieces (not committed)
  contact-sheet.png  every shipped asset on a light and a dark checker, anchors marked in blue
public/assets/
  manifest.json      what the engine reads
  sprites/<id>.png   RGBA sprites
  backdrops/<id>.jpg 1920x1080 opaque backdrops
```

## Using the assets (engine contract)

- Look assets up by `id` in `public/assets/manifest.json`. Ids are stable,
  lowercase and hyphenated. `file` is relative to the manifest.
- Sizes are pixels at 2x for the 1280x720 stage: draw a sprite at
  `width/2 x height/2` stage units for its nominal size, and scale freely
  from there (Otto's v1/v2/v3 sizes are just scales of `otto-body`).
- `anchor` is the pivot as a fraction of width/height (`0,0` = top-left,
  `0.5,1` = bottom centre, where it stands on the floor).
- Sprites carry no shadows, faces, eyes or limbs: the engine draws those.
  Each sprite has 2px of transparent padding.
- Otto is composited: `otto-body` (blank white paper sphere), `otto-visor`
  (navy lens band; at native size it is the body's full width, so draw it
  centred on the body, slightly inset (about 0.9-0.95x) so the outline shows), `otto-ball` (antenna tip; draw the stalk in code). These three come
  from one image at the same scale, so their native sizes are already in
  proportion.
- Tabs: `tab-<colour>` are blank tags with the dog-ear at top-right; draw eyes,
  mouth and pencil-line legs in code. `tab-navy` is the burglar.
- `ui-box-open` and `ui-box-front` come from one image at the same scale.
  Their front faces measure the same width (361 vs 362px) and their anchors
  are set to the centre of that face's bottom edge, so drawing both at the
  same anchor point lines them up: draw the open box, then Otto, then the front.
- Variant sets share a scale so they swap cleanly (`same_scale_as`): the six
  tabs, the three doors, the three cheese slices, the button up/pressed, the
  three keys, the three hats, the four result cards, the two tokens, the two
  gates.
- Variants not generated on purpose: an upside-down chart is
  `prop-chart-good` rotated 180°; the "+1" text sits on `fx-burst` in code;
  gauge zones (grey/green/red) are drawn in code on `prop-gauge` because they
  change width per tier.

## Regenerating

From the repo root:

```
python3 -I tools/art/art.py list              # jobs and whether a raw exists
python3 -I tools/art/art.py prompt props-cheese
python3 -I tools/art/art.py gen props-cheese  # one Codex call (~30-90 s), then rebuild its outputs
python3 -I tools/art/art.py gen --missing     # every job without a raw image
python3 -I tools/art/art.py build             # re-run post-processing for everything (no network)
```

`gen` calls `timeout 540 codex exec -s workspace-write --image
assets/concepts/character-sheet.png -- "<prompt>"` (the reference sheet is
attached as a style guide when the job has `"ref": true`). It retries up to 4
times with exponential back-off (90 s, 180 s, ...) when the output mentions a
rate/usage limit, and stops the batch rather than hammering a limit. The old
raw is kept as `raw/<job>.<timestamp>.png`. Run at most two `gen` processes
at once; run `build` afterwards so the manifest is written by one process.

To change an asset: edit its `desc` (or the job's `intro`/`scene`) in
`jobs.json`, then `gen` that job. To change only size/anchor, edit
`jobs.json` and run `build` (no generation needed).

## Post-processing

- **Background key.** Sheets are generated on flat magenta `#FF00FF`, which
  no palette colour comes near (pink `#F7A8C4` and lilac `#C3B4F2` have a
  key signal of 15-30 against ~255 for the background). Alpha comes from the
  signal `min(R,B) - G`, which is linear across anti-aliased edges, so the
  paper edge stays soft; a ratio test also removes any darker (shadowed)
  magenta, so contact shadows can never be baked in. Edge pixels are
  un-mixed from the background colour and any remaining magenta spill is
  clamped, so there is no pink fringe on light or dark backgrounds.
- **Slicing.** Alpha is reduced to a 4px grid, dilated (`merge`, default 3
  cells) so loose bits of one prop stay together, labelled into connected
  components, and pieces smaller than `min_area` px are dropped. Pieces are
  matched to the declared grid cells (`rows`, or an output's explicit `at`
  centre) by the lowest-cost assignment. A count mismatch fails the job and
  writes `raw/debug/<job>.png`.
- **Multi-part outputs.** An output with `parts` (a list of expected
  centres) takes several pieces and merges them into one sprite. This is
  used for `prop-gate-open`, whose two doors were drawn apart.
- **Resize.** Trim to content, scale so the longest side is `size`
  (premultiplied Lanczos), pad 2px. `"uniform": true` scales every piece of a
  job by the first piece's factor, preserving relative sizes;
  `"same_scale_as": "<id>"` reuses another output's factor.
- **Optimise.** PNGs are saved optimised; large ones are quantised to 256
  colours (octree, alpha kept). Backdrops are centre-cropped to 16:9, resized
  to 1920x1080 and saved as progressive JPEG, lowering quality until each is
  under 400 KB.
- **Contact sheet.** `contact-sheet.png` is rebuilt on every `build`: backdrops
  on top, then each sprite on a light and a dark checker with its anchor
  marked by a blue cross. It is quantised to keep it under 1 MB.

## jobs.json fields

Job: `id`, `type` (`sheet` | `backdrop`), `ref` (attach the style reference),
`rows` (items per row), `intro` / `scene`, optional `uniform`, `merge`,
`min_area`, `use` (backdrops). Output: `id`, `kind` (`character` | `prop` |
`ui` | `fx`), `size` (longest side in px) or `same_scale_as`, `anchor`
`[x, y]`, `desc` (goes into the prompt), `use` (README only), optional `at`
/ `parts` (expected centre(s) as image fractions).

Generation notes: each call took 30-60 s and returned 1672x941 (one came back
1664x936). The first full run (26 calls, two lanes) plus 4 regenerations hit
no rate limit.

## Asset list

Regenerated automatically by `build` from `jobs.json` and the manifest.

<!-- AUTO:ASSETS -->
| id | kind | size (px, 2x) | anchor | job | what it is |
| --- | --- | --- | --- | --- | --- |
| `otto-ball` | character | 148x149 | 0.5, 0.5 | otto-parts | Otto's antenna tip (stalk drawn in code) |
| `otto-body` | character | 505x516 | 0.5, 0.5 | otto-parts | Otto's body (all versions; scale for v1/v2/v3). Engine draws eye, limbs, shadow |
| `otto-visor` | character | 509x168 | 0.5, 0.5 | otto-parts | Otto's visor band, drawn across the body middle; eye drawn on top in code |
| `tab-coral` | character | 261x250 | 0.5, 1 | tabs | Tab body: Margo the mayor / coral residents |
| `tab-lilac` | character | 261x250 | 0.5, 1 | tabs | Tab body: Pip the inspector / lilac residents |
| `tab-mint` | character | 261x251 | 0.5, 1 | tabs | Tab body: Sage / mint residents |
| `tab-navy` | character | 262x251 | 0.5, 1 | tabs | Tab body: burglar (Alarm Beats Lock); add prop-mask-band |
| `tab-white` | character | 263x252 | 0.5, 1 | tabs | Tab body: Blank the new hire |
| `tab-yellow` | character | 260x250 | 0.5, 1 | tabs | Tab body: Dot / generic yellow resident |
| `bg-act1` | backdrop | 1920x1080 | 0, 0 | bg-act1 | Act 1 backdrop (mint Tabletop) |
| `bg-act2` | backdrop | 1920x1080 | 0, 0 | bg-act2 | Act 2 backdrop (yellow, growing town) |
| `bg-act3` | backdrop | 1920x1080 | 0, 0 | bg-act3 | Act 3 backdrop (coral dusk) |
| `bg-ending-bad` | backdrop | 1920x1080 | 0, 0 | bg-ending-bad | Bad ending (quiet navy desk) |
| `bg-ending-good` | backdrop | 1920x1080 | 0, 0 | bg-ending-good | Good ending (sky-blue paper garden) |
| `bg-title` | backdrop | 1920x1080 | 0, 0 | bg-title | Title screen (open box centre; logo space above) |
| `prop-airport-sign` | prop | 227x260 | 0.5, 1 | props-readroom | 1.5 Read the Room: airport sign |
| `prop-badge` | prop | 99x100 | 0.5, 0.5 | props-testday | 2.5 Copy Paste: authorised-Otto badge |
| `prop-ball-red` | prop | 100x98 | 0.5, 0.5 | props-cheese | 2.3 Swiss Cheese: the Oops ball |
| `prop-bell` | prop | 128x132 | 0.5, 0 | props-alarm | 2.2 Alarm: bell item (anchor top, swings) |
| `prop-bin` | prop | 228x204 | 0.5, 1 | props-stamp | 2.4 Rubber Stamp: reject bin |
| `prop-bucket` | prop | 153x180 | 0.5, 1 | props-numbergoup | 1.2 Number Go Up: bucket Otto puts over the camera |
| `prop-butterfly-net` | prop | 260x149 | 0.5, 0.5 | props-balance | 3.5 Tip the Balance: net that catches the rogue |
| `prop-button-pressed` | prop | 192x106 | 0.5, 1 | props-offswitch | 1.3 Off Switch: OFF button, pressed (same scale as up) |
| `prop-button-up` | prop | 196x147 | 0.5, 1 | props-offswitch | 1.3 Off Switch: OFF button, up |
| `prop-camera` | prop | 237x324 | 0.5, 1 | props-numbergoup | 1.2 Number Go Up: score camera on tripod |
| `prop-car` | prop | 260x177 | 0.5, 1 | props-readroom | 1.5 Read the Room: car (faces right; windows transparent) |
| `prop-chair` | prop | 127x196 | 0.5, 1 | props-partyhats | 1.4 Party Hats: chair fed to the machine |
| `prop-chart-doodle` | prop | 172x196 | 0.5, 0.5 | props-stamp | 2.4 Rubber Stamp: bad card, doodle |
| `prop-chart-good` | prop | 171x196 | 0.5, 0.5 | props-stamp | 2.4 Rubber Stamp: good card (rotate 180 for upside-down bad card) |
| `prop-chart-messy` | prop | 172x196 | 0.5, 0.5 | props-stamp | 2.4 Rubber Stamp: bad card, botched chart |
| `prop-checklist-board` | prop | 257x324 | 0.5, 1 | props-shipit | 3.3 Ship It: checklist (ticks drawn in code) |
| `prop-cheese-a` | prop | 198x324 | 0.5, 1 | props-cheese | 2.3 Swiss Cheese: slice, holes high |
| `prop-cheese-b` | prop | 197x324 | 0.5, 1 | props-cheese | 2.3 Swiss Cheese: slice, holes middle |
| `prop-cheese-c` | prop | 198x324 | 0.5, 1 | props-cheese | 2.3 Swiss Cheese: slice, holes low |
| `prop-clipboard` | prop | 137x180 | 0.5, 0.5 | props-testday | 2.1 Test Day: Pip's clipboard |
| `prop-coffee-cup` | prop | 132x111 | 0.5, 1 | props-offswitch | 1.3 Off Switch: decoy coffee cup |
| `prop-conveyor` | prop | 516x167 | 0.5, 0 | props-stamp | 2.4 Rubber Stamp: conveyor (tile horizontally) |
| `prop-crown` | prop | 132x103 | 0.5, 1 | props-keyring | 3.4 One Key Ring: crown on the hoarding Tab |
| `prop-curtain` | prop | 324x283 | 0.5, 0 | props-partyhats | 1.4 Party Hats: curtain (anchor top centre, hangs down) |
| `prop-door-a` | prop | 279x324 | 0.5, 1 | props-readroom | 1.5 Read the Room: door A |
| `prop-door-b` | prop | 279x324 | 0.5, 1 | props-readroom | 1.5 Read the Room: door B |
| `prop-door-c` | prop | 279x325 | 0.5, 1 | props-readroom | 1.5 Read the Room: door C |
| `prop-duck` | prop | 132x125 | 0.5, 1 | props-shipit | 3.3 Ship It: duck |
| `prop-duck-pond` | prop | 388x274 | 0.5, 1 | props-shipit | 3.3 Ship It: duck pond loss gag |
| `prop-flywheel-big` | prop | 324x324 | 0.5, 0.5 | props-sweetspot | 3.1 Sweet Spot: capabilities flywheel |
| `prop-flywheel-small` | prop | 196x196 | 0.5, 0.5 | props-sweetspot | 3.1 Sweet Spot: safety flywheel |
| `prop-front-door` | prop | 275x388 | 0.5, 1 | props-alarm | 2.2 Alarm Beats Lock: door (slots drawn in code) |
| `prop-fulcrum` | prop | 196x148 | 0.5, 1 | props-balance | 3.5 Tip the Balance: pivot stand |
| `prop-gate-closed` | prop | 516x318 | 0.5, 1 | props-keyring | 3.4 One Key Ring: town gate closed |
| `prop-gate-open` | prop | 592x318 | 0.5, 1 | props-keyring | 3.4 One Key Ring: town gate open (same scale as closed) |
| `prop-gauge` | prop | 388x227 | 0.5, 1 | props-sweetspot | 3.1 Sweet Spot: dial face (zones drawn in code) |
| `prop-gold-star` | prop | 132x128 | 0.5, 0.5 | props-sabotage | 3.2 Sabotage: gold star on the fast report |
| `prop-guard-plate` | prop | 196x120 | 0.5, 0.5 | props-offswitch | 1.3 Off Switch: plate Otto covers the button with |
| `prop-halo` | prop | 196x85 | 0.5, 0.5 | props-testday | 2.1 Test Day: Otto's halo while watched |
| `prop-hat-coral` | prop | 107x132 | 0.5, 1 | props-partyhats | 1.4 Party Hats: hat |
| `prop-hat-machine` | prop | 388x303 | 0.5, 1 | props-partyhats | 1.4 Party Hats: hat machine (hopper top, chute right) |
| `prop-hat-mint` | prop | 107x132 | 0.5, 1 | props-partyhats | 1.4 Party Hats: hat |
| `prop-hat-yellow` | prop | 107x132 | 0.5, 1 | props-partyhats | 1.4 Party Hats: hat |
| `prop-key-box` | prop | 196x153 | 0.5, 0.5 | props-testday | 2.1 Test Day: key cabinet Otto reaches for |
| `prop-key-coral` | prop | 78x132 | 0.5, 0.5 | props-keyring | 3.4 One Key Ring: key |
| `prop-key-mint` | prop | 77x132 | 0.5, 0.5 | props-keyring | 3.4 One Key Ring: key |
| `prop-key-ring` | prop | 164x164 | 0.5, 0.5 | props-keyring | 3.4 One Key Ring: the ring |
| `prop-key-yellow` | prop | 77x132 | 0.5, 0.5 | props-keyring | 3.4 One Key Ring: key |
| `prop-launch-button` | prop | 164x140 | 0.5, 1 | props-shipit | 3.3 Ship It: LAUNCH/WAIT button (label in code) |
| `prop-launch-pad` | prop | 324x308 | 0.5, 1 | props-shipit | 3.3 Ship It: launch pad |
| `prop-magnifier` | prop | 166x196 | 0.5, 0.5 | props-sabotage | 3.2 Sabotage: magnifier cursor/decoration |
| `prop-mask-band` | prop | 196x84 | 0.5, 0.5 | props-alarm | 2.2 Alarm: burglar mask over tab-navy |
| `prop-mess-ball` | prop | 132x125 | 0.5, 1 | props-numbergoup | 1.2 Number Go Up: small mess piece |
| `prop-mess-pile` | prop | 292x209 | 0.5, 1 | props-numbergoup | 1.2 Number Go Up: main mess |
| `prop-mess-scraps` | prop | 196x130 | 0.5, 1 | props-numbergoup | 1.2 Number Go Up: floor scraps |
| `prop-needle` | prop | 54x196 | 0.5, 0.92 | props-sweetspot | 3.1 Sweet Spot: needle, pivot at anchor (points up at 0 rad) |
| `prop-padlock` | prop | 110x132 | 0.5, 0.5 | props-alarm | 2.2 Alarm: lock item |
| `prop-pedestal` | prop | 260x254 | 0.5, 1 | props-offswitch | 1.3 Off Switch: button pedestal |
| `prop-red-pencil` | prop | 140x196 | 0.5, 0.5 | props-sabotage | 3.2 Sabotage: Pip's red pencil |
| `prop-report-page` | prop | 312x388 | 0.5, 0.5 | props-sabotage | 3.2 Sabotage: report page (content in code) |
| `prop-result-card` | prop | 167x196 | 0.5, 0.5 | props-stamp | 2.4 Rubber Stamp: blank card |
| `prop-rocket` | prop | 292x388 | 0.5, 1 | props-shipit | 3.3 Ship It: rocket |
| `prop-score-sign` | prop | 260x224 | 0.5, 1 | props-numbergoup | 1.2 Number Go Up: score display (number in code) |
| `prop-seesaw-plank` | prop | 644x87 | 0.5, 0.5 | props-balance | 3.5 Tip the Balance: plank, pivot at centre |
| `prop-smile-strip` | prop | 164x66 | 0.5, 0.5 | props-literal | 1.1 Literally: paper smile taped onto Tabs |
| `prop-spotlight` | prop | 307x388 | 0.5, 0 | props-testday | 2.1 Test Day: gaze/spotlight cone (anchor top; draw semi-transparent) |
| `prop-stamp` | prop | 158x164 | 0.5, 1 | props-stamp | 2.4 Rubber Stamp: stamp (OK mark drawn in code) |
| `prop-table` | prop | 292x191 | 0.5, 1 | props-partyhats | 1.4 Party Hats: table fed to the machine |
| `prop-tape-roll` | prop | 132x113 | 0.5, 0.5 | props-literal | 1.1 Literally: lose gag, tape |
| `prop-teacup` | prop | 116x88 | 0.5, 1 | props-cheese | 2.3 Swiss Cheese: single falling teacup |
| `prop-teacup-tower` | prop | 164x324 | 0.5, 1 | props-cheese | 2.3 Swiss Cheese: teacup tower knocked over on loss |
| `prop-tray` | prop | 324x83 | 0.5, 1 | props-alarm | 2.2 Alarm tray of locks/bells; 3.5 defender tray |
| `prop-wish-card` | prop | 388x235 | 0.5, 0.5 | props-literal | 1.1 Literally: the wish card (text drawn in code) |
| `prop-word-chip` | prop | 196x64 | 0.5, 0.5 | props-literal | 1.1 Literally: draggable word chip (text in code) |
| `ui-box-front` | ui | 425x222 | 0.496, 1 | ui-box | Title: box front panel drawn over Otto (bottoms align with ui-box-open) |
| `ui-box-open` | ui | 516x404 | 0.493, 1 | ui-box | Title: Otto's box, back layer |
| `ui-lesson-card` | ui | 644x308 | 0.5, 0.5 | ui-parts | Lesson card on loss (text in code) |
| `ui-ribbon` | ui | 772x223 | 0.5, 0.5 | ui-parts | Title / prompt-verb ribbon (text in code) |
| `ui-stamp` | ui | 260x208 | 0.5, 0.5 | ui-parts | Concept stamp on win (text in code) |
| `ui-token-empty` | ui | 133x134 | 0.5, 0.5 | ui-parts | Do-over token, spent |
| `ui-token-full` | ui | 132x132 | 0.5, 0.5 | ui-parts | Do-over token, available |
| `fx-burst` | fx | 196x168 | 0.5, 0.5 | props-testday | 2.5 Copy Paste: '+1' pop burst (text in code); general pop |
| `fx-confetti-1` | fx | 68x51 | 0.5, 0.5 | ui-confetti | Win confetti piece |
| `fx-confetti-2` | fx | 66x68 | 0.5, 0.5 | ui-confetti | Win confetti piece |
| `fx-confetti-3` | fx | 68x59 | 0.5, 0.5 | ui-confetti | Win confetti piece |
| `fx-confetti-4` | fx | 49x68 | 0.5, 0.5 | ui-confetti | Win confetti piece |
| `fx-confetti-5` | fx | 68x66 | 0.5, 0.5 | ui-confetti | Win confetti piece |
| `fx-confetti-6` | fx | 68x57 | 0.5, 0.5 | ui-confetti | Win confetti piece |
| `fx-confetti-7` | fx | 67x68 | 0.5, 0.5 | ui-confetti | Win confetti piece |
| `fx-confetti-8` | fx | 68x29 | 0.5, 0.5 | ui-confetti | Win confetti piece |
<!-- /AUTO:ASSETS -->
