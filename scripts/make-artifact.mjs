// Turns the `vite build --mode artifact` output into a claude.ai Artifact folder:
// artifact/index.html is an HTML *fragment* (the host wraps it in its own skeleton),
// artifact/game.js is a classic script, artifact/assets/** are the sprites + manifest.
import { readFileSync, writeFileSync, readdirSync, rmSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';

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
const pack = {};
const assetDir = join(dir, 'assets');
if (existsSync(assetDir)) {
  for (const f of walk(assetDir)) {
    const rel = f.slice(dir.length + 1).split('\\').join('/');
    const mime = rel.endsWith('.png') ? 'image/png' : rel.endsWith('.jpg') ? 'image/jpeg' : rel.endsWith('.webp') ? 'image/webp' : null;
    if (mime) pack[rel] = `data:${mime};base64,` + readFileSync(f).toString('base64');
  }
  rmSync(assetDir, { recursive: true });
}
writeFileSync(join(dir, 'assets.js'), 'window.__TUC_PACK=' + JSON.stringify(pack) + ';');
writeFileSync(join(dir, 'index.html'), html);
const files = walk(dir);
const bytes = files.reduce((a, f) => a + statSync(f).size, 0);
console.log(`artifact/: ${files.length} files, ${(bytes / 1024 / 1024).toFixed(2)} MB`);
