# Art pipeline

Sprites and backdrops for *Totally Under Control* are generated with the Codex
CLI's built-in image generation, then keyed, sliced, resized and optimised here.

```
tools/art/
  jobs.json          every generation job: prompt pieces, grid layout, output ids, sizes, anchors
  art.py             runner + post-processing (Python, PIL + numpy only)
  raw/               raw generations (<job>.png), prompts actually sent (<job>.prompt.txt), logs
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
  (navy lens band, draw across the body's middle at roughly 0.95x the body
  width), `otto-ball` (antenna tip; draw the stalk in code). These three come
  from one image at the same scale, so their native sizes are already in
  proportion.
- Tabs: `tab-<colour>` are blank tags with the dog-ear at top-right; draw eyes,
  mouth and pencil-line legs in code. `tab-navy` is the burglar.
- `ui-box-open` and `ui-box-front` come from one image at the same scale and
  are both bottom-centre anchored: draw open box, then Otto, then the front.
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
- **Resize.** Trim to content, scale so the longest side is `size`
  (premultiplied Lanczos), pad 2px. `"uniform": true` scales every piece of a
  job by the first piece's factor, preserving relative sizes.
- **Optimise.** PNGs are saved optimised; large ones are quantised to 256
  colours (octree, alpha kept). Backdrops are centre-cropped to 16:9, resized
  to 1920x1080 and saved as progressive JPEG, lowering quality until each is
  under 400 KB.

## Asset list

Regenerated automatically by `build` from `jobs.json` and the manifest.

<!-- AUTO:ASSETS -->
<!-- /AUTO:ASSETS -->
