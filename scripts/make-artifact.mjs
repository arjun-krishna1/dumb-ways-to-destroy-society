// Turns the `vite build --mode artifact` output into a claude.ai Artifact folder:
// artifact/index.html is an HTML *fragment* (the host wraps it in its own skeleton),
// artifact/game.js is a classic script, artifact/assets/** are the sprites + manifest.
import { readFileSync, writeFileSync, readdirSync, rmSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

const dir = 'artifact';
if (!existsSync(join(dir, 'game.js'))) {
  console.error('artifact/game.js missing — run `vite build --mode artifact` first');
  process.exit(1);
}

// pull any emitted CSS into the fragment's <style>
let css = '';
const walk = (d) => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]));
for (const f of walk(dir)) {
  if (f.endsWith('.css')) {
    css += readFileSync(f, 'utf8');
    rmSync(f);
  }
}
if (existsSync(join(dir, 'index.html'))) rmSync(join(dir, 'index.html'));

const js = readFileSync(join(dir, 'game.js'), 'utf8');
const problems = [];
// The only absolute URLs allowed are citation links the player can choose to open.
const hosts = [...js.matchAll(/https?:\/\/([a-z0-9.-]+)/gi)].map((m) => m[1].toLowerCase());
const bad = hosts.filter((h) => !/(^|\.)lesswrong\.com$|(^|\.)aisafety\.info$|^www\.w3\.org$/.test(h));
if (bad.length) problems.push('game.js contains non-allowlisted absolute URLs: ' + [...new Set(bad)].join(', '));
if (/["'`]\/assets\//.test(js)) problems.push('game.js references /assets/ with a leading slash');
if (/\balert\(|\bconfirm\(|\bprompt\(/.test(js)) problems.push('game.js calls alert/confirm/prompt');
if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}

const baseCss = `html,body{height:100%;margin:0;padding:0;overflow:hidden;background:#1B2140;overscroll-behavior:none}
#tuc{position:fixed;inset:0;overflow:hidden;background:#1B2140;-webkit-tap-highlight-color:transparent;user-select:none;-webkit-user-select:none}
#tuc canvas{display:block;width:100%;height:100%;touch-action:none;outline:none}`;

const html = `<title>Totally Under Control</title>
<meta name="claude:viewport-fit-sides" content="cover">
<style>
${css.trim() || baseCss}
</style>
<div id="tuc" role="application" aria-label="Totally Under Control — a microgame collection about AI safety"></div>
<script src="assets.js"></script>
<script src="game.js"></script>
`;
// Pack images into one script so the artifact is three files instead of a hundred.
// Sprites and backdrops are re-encoded as WebP first (scripts/webp.py, Python PIL). The WebP
// bytes are packed under the ORIGINAL .png/.jpg key, so the manifest, spriteUrl() and the dev
// server (which serves public/ untouched) need no changes. Set TUC_NO_WEBP=1 to skip.
const pack = {};
const assetDir = join(dir, 'assets');
const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp' };
if (existsSync(assetDir)) {
  const webp = new Map();
  if (!process.env.TUC_NO_WEBP) {
    const r = spawnSync('python3', ['-I', 'scripts/webp.py', assetDir], { encoding: 'utf8', maxBuffer: 64 << 20 });
    if (r.status !== 0) {
      console.error('WebP conversion failed (python3 with PIL WebP support is required; TUC_NO_WEBP=1 skips it):\n' + (r.stderr || r.error));
      process.exit(1);
    }
    let before = 0, after = 0;
    for (const line of r.stdout.split('\n').filter(Boolean)) {
      const e = JSON.parse(line);
      before += e.before;
      after += e.after;
      if (e.out !== e.src) webp.set(e.src.split('\\').join('/'), e.out);
    }
    console.log(`webp: images ${(before / 1024).toFixed(0)} KB → ${(after / 1024).toFixed(0)} KB (${webp.size} converted)`);
  }
  const converted = new Set(webp.values());
  for (const f of walk(assetDir)) {
    const norm = f.split('\\').join('/');
    if (converted.has(norm)) continue; // packed under its source key below
    const rel = norm.slice(dir.length + 1);
    const ext = rel.split('.').pop().toLowerCase();
    if (!MIME[ext]) continue;
    const src = webp.get(norm) ?? norm;
    const mime = MIME[src.split('.').pop().toLowerCase()];
    pack[rel] = `data:${mime};base64,` + readFileSync(src).toString('base64');
  }
  rmSync(assetDir, { recursive: true });
}
const pngUris = Object.entries(pack).filter(([, v]) => v.startsWith('data:image/png') || v.startsWith('data:image/jpeg'));
if (pngUris.length && !process.env.TUC_NO_WEBP) {
  console.error('assets.js still has PNG/JPEG data URIs: ' + pngUris.map(([k]) => k).join(', '));
  process.exit(1);
}
writeFileSync(join(dir, 'assets.js'), 'window.__TUC_PACK=' + JSON.stringify(pack) + ';');
writeFileSync(join(dir, 'index.html'), html);
const files = walk(dir);
const bytes = files.reduce((a, f) => a + statSync(f).size, 0);
console.log(`artifact/: ${files.length} files, ${(bytes / 1024 / 1024).toFixed(2)} MB`);
