#!/usr/bin/env python3
"""Art pipeline for Totally Under Control.

Usage (from the repo root, always with an isolated interpreter):

  python3 -I tools/art/art.py list                      # list jobs and raw status
  python3 -I tools/art/art.py gen JOB [JOB ...]          # generate raw image(s) with Codex, then build
  python3 -I tools/art/art.py gen --missing              # generate every job without a raw image
  python3 -I tools/art/art.py prompt JOB                 # print the exact prompt for a job
  python3 -I tools/art/art.py build [JOB ...]            # post-process raw -> public/assets, manifest, contact sheet
  python3 -I tools/art/art.py contact                    # rebuild only the contact sheet

Raw generations live in tools/art/raw/<job>.png with the prompt actually used in
tools/art/raw/<job>.prompt.txt. Older raws are kept as <job>.<timestamp>.png.
"""
import json
import os
import re
import subprocess
import sys
import time
from collections import deque

import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
ART = os.path.join(ROOT, "tools", "art")
RAW = os.path.join(ART, "raw")
DEBUG = os.path.join(RAW, "debug")
PUB = os.path.join(ROOT, "public", "assets")
SPRITES = os.path.join(PUB, "sprites")
BACKDROPS = os.path.join(PUB, "backdrops")
REF_IMAGE = os.path.join(ROOT, "assets", "concepts", "character-sheet.png")

BG_COLOURS = {"magenta": (255, 0, 255)}
BACKDROP_SIZE = (1920, 1080)
BACKDROP_MAX_BYTES = 400_000
GEN_TIMEOUT = 540
RATE_PATTERNS = re.compile(r"rate.?limit|429|usage limit|too many requests|quota|try again later", re.I)


def load_jobs():
    with open(os.path.join(ART, "jobs.json")) as f:
        return json.load(f)


def job_by_id(cfg, jid):
    for j in cfg["jobs"]:
        if j["id"] == jid:
            return j
    raise SystemExit(f"unknown job {jid}")


# --------------------------------------------------------------------------- prompts

def build_image_description(cfg, job):
    parts = []
    if job["type"] == "backdrop":
        parts.append(job["scene"])
        parts.append(cfg["style"])
        parts.append("Full-bleed opaque scene filling the whole 16:9 frame, landscape 1672x941 or similar.")
    else:
        parts.append(job["intro"])
        rows = job["rows"]
        outs = job["outputs"]
        n = len(outs)
        layout = [f"Arrange exactly {n} separate items in a neat grid of {len(rows)} row(s), each item centred in its own cell and fully inside it."]
        k = 0
        num = 1
        for r, count in enumerate(rows):
            items = []
            for _ in range(count):
                items.append(f"({num}) {outs[k]['desc']}")
                k += 1
                num += 1
            layout.append(f"Row {r + 1}, left to right: " + "; ".join(items) + ".")
        parts.append(" ".join(layout))
        parts.append(cfg["style"])
        parts.append(cfg["sheet_bg"][job.get("bg", "magenta")])
    if job.get("ref"):
        parts.append(cfg["ref_note"])
    return " ".join(parts)


def build_codex_prompt(cfg, job, raw_rel):
    desc = build_image_description(cfg, job)
    return (f"Use your built-in image generation tool (not code, not SVG) to create one PNG and save it at {raw_rel}. "
            f"Do not modify any other file. Image: {desc} "
            f"After saving, reply with only the file path and pixel dimensions.")


# --------------------------------------------------------------------------- generation

def generate(cfg, job, attempts=4):
    os.makedirs(RAW, exist_ok=True)
    raw = os.path.join(RAW, f"{job['id']}.png")
    raw_rel = os.path.relpath(raw, ROOT)
    tmp_rel = os.path.relpath(os.path.join(RAW, f"{job['id']}.new.png"), ROOT)
    tmp = os.path.join(ROOT, tmp_rel)
    prompt = build_codex_prompt(cfg, job, tmp_rel)
    cmd = ["timeout", str(GEN_TIMEOUT), "codex", "exec", "-s", "workspace-write"]
    if job.get("ref"):
        cmd += ["--image", REF_IMAGE]
    cmd += ["--", prompt]
    backoff = 90
    for attempt in range(1, attempts + 1):
        if os.path.exists(tmp):
            os.remove(tmp)
        t0 = time.time()
        print(f"[gen] {job['id']} attempt {attempt} ...", flush=True)
        p = subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True)
        out = (p.stdout or "") + (p.stderr or "")
        with open(os.path.join(RAW, f"{job['id']}.log"), "a") as f:
            f.write(f"\n===== {time.strftime('%Y-%m-%d %H:%M:%S')} attempt {attempt} rc={p.returncode} {time.time() - t0:.0f}s\n")
            f.write(out[-4000:])
        if os.path.exists(tmp):
            try:
                im = Image.open(tmp)
                im.load()
            except Exception as e:  # corrupt file
                print(f"[gen] {job['id']} unreadable output: {e}")
            else:
                if os.path.exists(raw):
                    os.rename(raw, os.path.join(RAW, f"{job['id']}.{int(os.path.getmtime(raw))}.png"))
                os.rename(tmp, raw)
                with open(os.path.join(RAW, f"{job['id']}.prompt.txt"), "w") as f:
                    f.write(prompt + "\n")
                print(f"[gen] {job['id']} ok {im.size} in {time.time() - t0:.0f}s", flush=True)
                return True
        limited = bool(RATE_PATTERNS.search(out))
        print(f"[gen] {job['id']} failed rc={p.returncode} rate_limited={limited} tail: {out.strip()[-300:]!r}", flush=True)
        if attempt < attempts:
            wait = backoff if limited else 20
            print(f"[gen] waiting {wait}s", flush=True)
            time.sleep(wait)
            backoff *= 2
    return False


# --------------------------------------------------------------------------- keying

def key_alpha(rgb, bg):
    """Chroma key against a saturated background colour.

    The key signal d = min(high channels) - max(low channels), where 'high' are
    the channels that are bright in the background. It is ~255 on the background,
    <= ~30 on every palette colour and roughly linear across an anti-aliased edge,
    so it gives a soft alpha. Darker (shadowed) background still has a high d
    relative to its brightness, so it is keyed by the ratio test too.
    """
    bgv = np.array(bg, dtype=np.float32)
    high = bgv > 127
    hi = rgb[..., high].min(axis=-1)
    lo = rgb[..., ~high].max(axis=-1)
    d = hi - lo
    db = float(bgv[high].min() - bgv[~high].max())
    a_lin = np.clip((0.80 * db - d) / (0.80 * db - 0.22 * db), 0.0, 1.0)
    # ratio test: a shadowed/darker background pixel has d close to its own max value
    mx = rgb.max(axis=-1) + 1e-3
    ratio = d / mx
    a_ratio = np.clip((0.80 - ratio) / (0.80 - 0.30), 0.0, 1.0)
    return np.minimum(a_lin, np.maximum(a_ratio, (d < 0.5 * db)))


def unmix(rgb, alpha, bg):
    """Remove background colour bleeding into semi-transparent edge pixels."""
    bgv = np.array(bg, dtype=np.float32)
    a = alpha[..., None]
    safe = np.maximum(a, 0.05)
    f = (rgb - (1.0 - a) * bgv) / safe
    f = np.where(a < 0.999, f, rgb)
    f = np.clip(f, 0, 255)
    # residual spill: limit the key signal of edge pixels
    high = bgv > 127
    hi = f[..., high].min(axis=-1)
    lo = f[..., ~high].max(axis=-1)
    spill = np.clip(hi - lo - 25, 0, None)
    edge = (alpha < 0.999)
    for c in np.where(high)[0]:
        f[..., c] = np.where(edge, f[..., c] - spill, f[..., c])
    return np.clip(f, 0, 255)


def label_components(mask):
    """4-connected labelling of a small boolean grid. Returns (labels, count)."""
    h, w = mask.shape
    labels = np.zeros((h, w), dtype=np.int32)
    n = 0
    ys, xs = np.nonzero(mask)
    for y0, x0 in zip(ys, xs):
        if labels[y0, x0]:
            continue
        n += 1
        labels[y0, x0] = n
        q = deque([(y0, x0)])
        while q:
            y, x = q.popleft()
            for yy, xx in ((y - 1, x), (y + 1, x), (y, x - 1), (y, x + 1)):
                if 0 <= yy < h and 0 <= xx < w and mask[yy, xx] and not labels[yy, xx]:
                    labels[yy, xx] = n
                    q.append((yy, xx))
    return labels, n


def dilate(mask, r):
    out = mask.copy()
    for _ in range(r):
        m = out.copy()
        m[1:, :] |= out[:-1, :]
        m[:-1, :] |= out[1:, :]
        m[:, 1:] |= out[:, :-1]
        m[:, :-1] |= out[:, 1:]
        out = m
    return out


def find_pieces(alpha, cell=4, merge=3, min_area=250):
    h, w = alpha.shape
    gh, gw = (h + cell - 1) // cell, (w + cell - 1) // cell
    pad = np.zeros((gh * cell, gw * cell), dtype=np.float32)
    pad[:h, :w] = alpha
    grid = pad.reshape(gh, cell, gw, cell).max(axis=(1, 3)) > 0.35
    zone = dilate(grid, merge)
    labels, n = label_components(zone)
    pieces = []
    for i in range(1, n + 1):
        zm = labels == i
        core = zm & grid
        area = int(core.sum()) * cell * cell
        if area < min_area:
            continue
        full = np.repeat(np.repeat(zm, cell, axis=0), cell, axis=1)[:h, :w]
        a = np.where(full, alpha, 0.0)
        ys, xs = np.nonzero(a > 0.02)
        if len(ys) == 0:
            continue
        pieces.append({"mask": full, "bbox": (xs.min(), ys.min(), xs.max() + 1, ys.max() + 1),
                       "cx": (xs.min() + xs.max()) / 2 / w, "cy": (ys.min() + ys.max()) / 2 / h, "area": area})
    return pieces


def assign_pieces(pieces, rows, outputs):
    """Match pieces to declared slots by the permutation with the least total
    squared distance. Slots are grid-cell centres, or an output's explicit 'at'
    centre; an output with 'parts' (a list of centres) takes several pieces that
    are merged into one sprite (e.g. a gate whose two doors are drawn apart).
    Returns one merged piece per output, or None on a count mismatch."""
    from itertools import permutations
    cells = []
    nr = len(rows)
    for r, count in enumerate(rows):
        for c in range(count):
            cells.append(((c + 0.5) / count, (r + 0.5) / nr))
    slots, owner = [], []
    for i, o in enumerate(outputs):
        centres = o.get("parts") or [o.get("at") or cells[i]]
        for c in centres:
            slots.append(tuple(c))
            owner.append(i)
    n = len(slots)
    if len(pieces) != n:
        return None
    cost = [[(p["cx"] - sx) ** 2 + (p["cy"] - sy) ** 2 for p in pieces] for sx, sy in slots]
    best, best_perm = None, None
    for perm in permutations(range(n)):
        c = 0.0
        for s_i, p_i in enumerate(perm):
            c += cost[s_i][p_i]
            if best is not None and c >= best:
                break
        else:
            best, best_perm = c, perm
    merged = [None] * len(outputs)
    for s_i, p_i in enumerate(best_perm):
        p = pieces[p_i]
        o = owner[s_i]
        if merged[o] is None:
            merged[o] = dict(p)
        else:
            m = merged[o]
            m["mask"] = m["mask"] | p["mask"]
            b1, b2 = m["bbox"], p["bbox"]
            m["bbox"] = (min(b1[0], b2[0]), min(b1[1], b2[1]), max(b1[2], b2[2]), max(b1[3], b2[3]))
    return merged


# --------------------------------------------------------------------------- output

def resize_rgba(im, size):
    pm = im.convert("RGBa").resize(size, Image.LANCZOS)
    return pm.convert("RGBA")


def save_png_small(im, path, max_bytes=None):
    im.save(path, optimize=True)
    raw_size = os.path.getsize(path)
    budget = max_bytes or max(24_000, int(im.width * im.height * 0.45))
    if raw_size > budget:
        q = im.quantize(colors=256, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE)
        q.save(path, optimize=True)
    return os.path.getsize(path)


def process_sheet(cfg, job, assets, report):
    raw = os.path.join(RAW, f"{job['id']}.png")
    im = Image.open(raw).convert("RGB")
    rgb = np.asarray(im, dtype=np.float32)
    bg_name = job.get("bg", "magenta")
    border = np.concatenate([rgb[:6].reshape(-1, 3), rgb[-6:].reshape(-1, 3), rgb[:, :6].reshape(-1, 3), rgb[:, -6:].reshape(-1, 3)])
    bg = tuple(float(v) for v in np.median(border, axis=0))
    ref_bg = BG_COLOURS[bg_name]
    if np.abs(np.array(bg) - np.array(ref_bg)).max() > 60:
        report.append(f"WARN {job['id']}: border colour {tuple(int(v) for v in bg)} is far from {bg_name}")
    alpha = key_alpha(rgb, bg)
    colour = unmix(rgb, alpha, bg)
    pieces = find_pieces(alpha, merge=job.get("merge", 3), min_area=job.get("min_area", 250))
    outs = job["outputs"]
    expected = sum(len(o.get("parts") or [0]) for o in outs)
    ordered = assign_pieces(pieces, job["rows"], outs)
    os.makedirs(DEBUG, exist_ok=True)
    dbg = Image.fromarray((np.stack([alpha] * 3, -1) * 255).astype(np.uint8))
    dd = ImageDraw.Draw(dbg)
    for i, p in enumerate(pieces):
        dd.rectangle(p["bbox"], outline=(255, 0, 0), width=3)
        dd.text((p["bbox"][0] + 4, p["bbox"][1] + 4), str(i), fill=(255, 0, 0))
    dbg.save(os.path.join(DEBUG, f"{job['id']}.png"))
    if ordered is None:
        report.append(f"FAIL {job['id']}: found {len(pieces)} pieces, expected {expected} (see raw/debug/{job['id']}.png)")
        return
    rgba = np.dstack([colour, alpha * 255]).astype(np.uint8)
    scale_uniform = None
    scales = {}
    for out, p in zip(outs, ordered):
        x0, y0, x1, y1 = p["bbox"]
        a = np.where(p["mask"], alpha, 0.0)[y0:y1, x0:x1]
        crop = rgba[y0:y1, x0:x1].copy()
        crop[..., 3] = (a * 255).astype(np.uint8)
        piece = Image.fromarray(crop, "RGBA")
        w, h = piece.size
        if job.get("uniform"):
            if scale_uniform is None:
                scale_uniform = out["size"] / max(w, h)
            s = scale_uniform
        elif "same_scale_as" in out:
            s = scales[out["same_scale_as"]]
        else:
            s = out["size"] / max(w, h)
        scales[out["id"]] = s
        nw, nh = max(1, round(w * s)), max(1, round(h * s))
        piece = resize_rgba(piece, (nw, nh))
        padpx = 2
        canvas = Image.new("RGBA", (nw + 2 * padpx, nh + 2 * padpx), (0, 0, 0, 0))
        canvas.paste(piece, (padpx, padpx))
        # clean fully transparent pixels' colour (smaller files, no halo when filtered)
        arr = np.asarray(canvas).copy()
        arr[arr[..., 3] == 0] = 0
        canvas = Image.fromarray(arr, "RGBA")
        path = os.path.join(SPRITES, f"{out['id']}.png")
        nbytes = save_png_small(canvas, path)
        assets.append({"id": out["id"], "kind": out["kind"], "file": f"sprites/{out['id']}.png",
                       "width": canvas.width, "height": canvas.height,
                       "anchor": {"x": out["anchor"][0], "y": out["anchor"][1]},
                       "job": job["id"], "bytes": nbytes})
        report.append(f"ok   {out['id']}: {canvas.width}x{canvas.height} {nbytes // 1024}KB (scale {s:.2f})")


def process_backdrop(cfg, job, assets, report):
    raw = os.path.join(RAW, f"{job['id']}.png")
    im = Image.open(raw).convert("RGB")
    w, h = im.size
    tw, th = BACKDROP_SIZE
    target = tw / th
    if w / h > target:  # too wide: crop sides
        nw = round(h * target)
        im = im.crop(((w - nw) // 2, 0, (w - nw) // 2 + nw, h))
    elif w / h < target:  # too tall: keep the bottom (floor), crop top
        nh = round(w / target)
        im = im.crop((0, h - nh, w, h))
    im = im.resize(BACKDROP_SIZE, Image.LANCZOS)
    path = os.path.join(BACKDROPS, f"{job['id']}.jpg")
    q = 88
    while True:
        im.save(path, "JPEG", quality=q, optimize=True, progressive=True, subsampling="4:2:0")
        if os.path.getsize(path) <= BACKDROP_MAX_BYTES or q <= 55:
            break
        q -= 4
    nbytes = os.path.getsize(path)
    assets.append({"id": job["id"], "kind": "backdrop", "file": f"backdrops/{job['id']}.jpg",
                   "width": tw, "height": th, "anchor": {"x": 0.0, "y": 0.0}, "job": job["id"], "bytes": nbytes})
    report.append(f"ok   {job['id']}: {tw}x{th} q{q} {nbytes // 1024}KB")


def write_manifest(assets):
    by_id = {}
    path = os.path.join(PUB, "manifest.json")
    if os.path.exists(path):
        with open(path) as f:
            for a in json.load(f).get("assets", []):
                by_id[a["id"]] = a
    for a in assets:
        by_id[a["id"]] = a
    # drop entries whose files vanished
    items = [a for a in by_id.values() if os.path.exists(os.path.join(PUB, a["file"]))]
    order = {"character": 0, "backdrop": 1, "prop": 2, "ui": 3, "fx": 4}
    items.sort(key=lambda a: (order.get(a["kind"], 9), a["id"]))
    clean = [{k: a[k] for k in ("id", "kind", "file", "width", "height", "anchor")} for a in items]
    doc = {
        "version": 1,
        "note": "Generated by tools/art/art.py. Paths are relative to this file. Sizes are pixels at 2x for a 1280x720 stage (draw sprites at width/2 x height/2 stage units unless scaling deliberately). anchor is the pivot as a fraction of width/height (0,0 = top-left).",
        "assets": clean,
    }
    with open(path, "w") as f:
        json.dump(doc, f, indent=1)
    return clean


def checker(size, light):
    w, h = size
    c1, c2 = ((236, 236, 236), (204, 204, 204)) if light else ((40, 44, 62), (24, 27, 40))
    im = Image.new("RGB", size, c1)
    d = ImageDraw.Draw(im)
    s = 12
    for y in range(0, h, s):
        for x in range(0, w, s):
            if (x // s + y // s) % 2:
                d.rectangle((x, y, x + s - 1, y + s - 1), fill=c2)
    return im


def contact_sheet(items):
    try:
        font = ImageFont.load_default(size=14)
    except TypeError:
        font = ImageFont.load_default()
    sprites = [a for a in items if a["kind"] != "backdrop"]
    backs = [a for a in items if a["kind"] == "backdrop"]
    cell = 170
    cols = 6
    cw = cell * 2 + 10
    ch = cell + 26
    rows_s = (len(sprites) + cols - 1) // cols
    bw, bh = 384, 216
    bcols = 4
    rows_b = (len(backs) + bcols - 1) // bcols
    W = max(cols * cw, bcols * (bw + 10)) + 20
    H = 20 + rows_b * (bh + 26) + 20 + rows_s * ch + 20
    sheet = Image.new("RGB", (W, H), (255, 255, 255))
    d = ImageDraw.Draw(sheet)
    y = 20
    for i, a in enumerate(backs):
        x = 10 + (i % bcols) * (bw + 10)
        yy = y + (i // bcols) * (bh + 26)
        im = Image.open(os.path.join(PUB, a["file"])).convert("RGB").resize((bw, bh), Image.LANCZOS)
        sheet.paste(im, (x, yy))
        d.text((x, yy + bh + 4), f"{a['id']} {a['width']}x{a['height']}", fill=(0, 0, 0), font=font)
    y += rows_b * (bh + 26) + 20
    light = checker((cell, cell), True)
    dark = checker((cell, cell), False)
    for i, a in enumerate(sprites):
        x = 10 + (i % cols) * cw
        yy = y + (i // cols) * ch
        im = Image.open(os.path.join(PUB, a["file"])).convert("RGBA")
        s = min((cell - 8) / im.width, (cell - 8) / im.height, 1.0)
        th = im.resize((max(1, round(im.width * s)), max(1, round(im.height * s))), Image.LANCZOS)
        for k, base in enumerate((light, dark)):
            tile = base.copy().convert("RGBA")
            ox = (cell - th.width) // 2
            oy = (cell - th.height) // 2
            tile.alpha_composite(th, (ox, oy))
            # anchor marker
            ax = ox + a["anchor"]["x"] * th.width
            ay = oy + a["anchor"]["y"] * th.height
            td = ImageDraw.Draw(tile)
            td.line((ax - 4, ay, ax + 4, ay), fill=(0, 160, 255), width=2)
            td.line((ax, ay - 4, ax, ay + 4), fill=(0, 160, 255), width=2)
            sheet.paste(tile.convert("RGB"), (x + k * cell, yy))
        d.text((x, yy + cell + 4), f"{a['id']} {a['width']}x{a['height']}", fill=(0, 0, 0), font=font)
    sheet.quantize(colors=256, method=Image.Quantize.MEDIANCUT).save(os.path.join(ART, "contact-sheet.png"), optimize=True)


def update_raw_gitignore():
    lines = ["# Auto-maintained by art.py: raw generations over 1MB are not committed (prompts and logs are).",
             "debug/", "*.new.png"]
    for name in sorted(os.listdir(RAW)):
        p = os.path.join(RAW, name)
        if os.path.isfile(p) and name.endswith(".png") and os.path.getsize(p) > 1_000_000:
            lines.append(name)
    with open(os.path.join(RAW, ".gitignore"), "w") as f:
        f.write("\n".join(lines) + "\n")


def write_readme_table(cfg, items):
    """Regenerate the asset table in README.md between the AUTO markers."""
    path = os.path.join(ART, "README.md")
    if not os.path.exists(path):
        return
    uses = {}
    for j in cfg["jobs"]:
        if j["type"] == "backdrop":
            uses[j["id"]] = (j["id"], j.get("use", ""))
        for o in j.get("outputs", []):
            uses[o["id"]] = (j["id"], o.get("use", ""))
    rows = ["| id | kind | size (px, 2x) | anchor | job | what it is |", "| --- | --- | --- | --- | --- | --- |"]
    for a in items:
        job, use = uses.get(a["id"], ("?", ""))
        rows.append(f"| `{a['id']}` | {a['kind']} | {a['width']}x{a['height']} | {a['anchor']['x']:g}, {a['anchor']['y']:g} | {job} | {use} |")
    text = open(path).read()
    start, end = "<!-- AUTO:ASSETS -->", "<!-- /AUTO:ASSETS -->"
    if start in text and end in text:
        text = text[:text.index(start) + len(start)] + "\n" + "\n".join(rows) + "\n" + text[text.index(end):]
        with open(path, "w") as f:
            f.write(text)


def build(cfg, job_ids=None):
    os.makedirs(SPRITES, exist_ok=True)
    os.makedirs(BACKDROPS, exist_ok=True)
    assets, report = [], []
    for job in cfg["jobs"]:
        if job_ids and job["id"] not in job_ids:
            continue
        if not os.path.exists(os.path.join(RAW, f"{job['id']}.png")):
            report.append(f"MISS {job['id']}: no raw image")
            continue
        if job["type"] == "backdrop":
            process_backdrop(cfg, job, assets, report)
        else:
            process_sheet(cfg, job, assets, report)
    items = write_manifest(assets)
    contact_sheet(items)
    write_readme_table(cfg, items)
    update_raw_gitignore()
    total = sum(os.path.getsize(os.path.join(PUB, a["file"])) for a in items)
    print("\n".join(report))
    print(f"manifest: {len(items)} assets, {total / 1e6:.2f} MB total")


def main(argv):
    cfg = load_jobs()
    if not argv or argv[0] in ("-h", "--help"):
        print(__doc__)
        return
    cmd, args = argv[0], argv[1:]
    if cmd == "list":
        for j in cfg["jobs"]:
            raw = os.path.join(RAW, f"{j['id']}.png")
            outs = [o["id"] for o in j.get("outputs", [])] or [j["id"]]
            print(f"{j['id']:18} {'raw' if os.path.exists(raw) else '---'}  {', '.join(outs)}")
    elif cmd == "prompt":
        for jid in args:
            print(build_codex_prompt(cfg, job_by_id(cfg, jid), f"tools/art/raw/{jid}.png"))
    elif cmd == "gen":
        if args == ["--missing"]:
            ids = [j["id"] for j in cfg["jobs"] if not os.path.exists(os.path.join(RAW, f"{j['id']}.png"))]
        else:
            ids = args
        done = []
        for jid in ids:
            if generate(cfg, job_by_id(cfg, jid)):
                done.append(jid)
            else:
                print(f"[gen] giving up on {jid}; stopping so later jobs are not hammered", flush=True)
                break
        if done:
            build(cfg, done)
    elif cmd == "build":
        build(cfg, args or None)
    elif cmd == "contact":
        with open(os.path.join(PUB, "manifest.json")) as f:
            contact_sheet(json.load(f)["assets"])
    else:
        raise SystemExit(f"unknown command {cmd}")


if __name__ == "__main__":
    main(sys.argv[1:])
