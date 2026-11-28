"""Convert the artifact's PNG/JPEG sprites and backdrops to WebP (artifact build only).

Usage: python3 -I scripts/webp.py <assets-dir> [--sprite-q N] [--backdrop-q N]

Writes <name>.webp next to every .png/.jpg/.jpeg under <assets-dir> and prints one JSON line
per file: {"src": ..., "out": ..., "before": bytes, "after": bytes}. The sources in public/
are never touched: make-artifact.mjs runs this on the copied artifact/assets/ folder and
packs the .webp bytes under the original .png/.jpg key, so the manifest and the dev server
keep using the source files unchanged.

Quality was picked by eye on before/after crops (see docs/MICROGAME_API.md §14):
  - sprites: lossy colour q78 + alpha plane q70. Compared at 2x zoom over coral against the
    PNG, q80/lossless-alpha and q75/a60: outlines and alpha edges are indistinguishable from
    the PNG at q78/a70; only the faint paper grain inside fills softens. Lossless alpha
    (a100) made some sprites (otto-body) larger than their PNG. `exact` keeps RGB under
    transparent pixels so scaled sprites don't grow dark fringes.
  - backdrops: q68 (compared q72/q65/q58 crops): no visible blocking on outlines; the
    paper texture is slightly smoother, and it sits under the play wash anyway.
  - If the lossy WebP is larger than its source, lossless WebP is tried and the smaller WebP
    is kept (the artifact must contain no PNG data URIs).
"""
ALPHA_Q = 70

import json
import os
import sys

from PIL import Image


def convert(path: str, quality: int, is_sprite: bool) -> dict:
    out = os.path.splitext(path)[0] + '.webp'
    with Image.open(path) as im:
        im.load()
        has_alpha = im.mode in ('RGBA', 'LA') or (im.mode == 'P' and 'transparency' in im.info)
        if has_alpha:
            im = im.convert('RGBA')
        else:
            im = im.convert('RGB')
        opts = dict(quality=quality, method=6)
        if has_alpha:
            opts.update(alpha_quality=ALPHA_Q, exact=True)
        im.save(out, 'WEBP', **opts)
        before, after = os.path.getsize(path), os.path.getsize(out)
        if after >= before:
            # flat-colour art can compress better losslessly; keep whichever WebP is smaller
            alt = out + '.tmp'
            im.save(alt, 'WEBP', lossless=True, quality=100, method=6, exact=True)
            if os.path.getsize(alt) < after:
                os.replace(alt, out)
                after = os.path.getsize(out)
            else:
                os.remove(alt)
    return {'src': path, 'out': out, 'before': before, 'after': after, 'sprite': is_sprite}


def main(argv: list) -> int:
    if not argv:
        print(__doc__, file=sys.stderr)
        return 2
    root = argv[0]
    sprite_q = 78
    backdrop_q = 68
    if '--sprite-q' in argv:
        sprite_q = int(argv[argv.index('--sprite-q') + 1])
    if '--backdrop-q' in argv:
        backdrop_q = int(argv[argv.index('--backdrop-q') + 1])
    for dirpath, _dirs, files in os.walk(root):
        for f in sorted(files):
            if not f.lower().endswith(('.png', '.jpg', '.jpeg')):
                continue
            p = os.path.join(dirpath, f)
            is_sprite = f.lower().endswith('.png')
            print(json.dumps(convert(p, sprite_q if is_sprite else backdrop_q, is_sprite)), flush=True)
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
