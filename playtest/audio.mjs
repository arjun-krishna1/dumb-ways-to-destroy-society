// Offline audio check: renders the jingle (every arrangement) and the stings through the real
// synth voices in an OfflineAudioContext inside the built artifact, prints the measurements and
// fails on clipping, silence, an inaudible melody or stings that are too long / too alike.
//   npm run build:artifact && node playtest/audio.mjs
import { createRequire } from 'node:module';
import { serve } from './serve.mjs';

const require = createRequire(import.meta.url);
let playwright;
try {
  playwright = require('playwright');
} catch {
  playwright = require('/opt/node-tools/node_modules/playwright');
}
const { server, url } = await serve('artifact');
const browser = await playwright.chromium.launch();
const page = await browser.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(url);
await page.waitForFunction(() => window.__tuc && window.__tuc.ready);

const failures = [];
const check = (c, m) => { if (!c) failures.push(m); };
const fmt = (x) => (typeof x === 'number' ? x.toFixed(3) : x);

const variants = [{ act: 0 }, { act: 1 }, { act: 2 }, { act: 3 }];
console.log('music (16 bars):');
for (const v of variants) {
  for (const tempo of [1, 1.6]) {
    const r = await page.evaluate(([v, t]) => window.__tuc.audioLab.renderMusic(v, t, 16), [v, tempo]);
    const name = typeof v === 'string' ? v : `act ${v.act}`;
    const env = r.envelope;
    const minBar = Math.min(...env), maxBar = Math.max(...env);
    console.log(`  ${name.padEnd(6)} tempo ${tempo}: ${r.seconds.toFixed(1)} s  peak ${fmt(r.peak)}  rms ${fmt(r.rms)}  clipped ${r.clipped}  bars ${fmt(minBar)}–${fmt(maxBar)}  melody audible ${(r.melodyAudible * 100).toFixed(0)}%  centroid ${r.centroid} Hz`);
    check(r.clipped === 0, `${name} t${tempo}: clipping (${r.clipped} samples)`);
    check(minBar > 0.02, `${name} t${tempo}: a bar is nearly silent (${minBar})`);
    check(maxBar / minBar < 3, `${name} t${tempo}: bar loudness swings ${fmt(maxBar / minBar)}x`);
    check(r.melodyAudible >= 0.9, `${name} t${tempo}: melody only detectable in ${(r.melodyAudible * 100).toFixed(0)}% of notes`);
  }
}

console.log('stings:');
const stings = ['win', 'whoops', 'unlock', 'upgrade', 'faster', 'token', 'fanfare', 'go', 'stamp', 'click'];
const res = {};
for (const s of stings) {
  const r = await page.evaluate((n) => window.__tuc.audioLab.renderSfx(n), s);
  res[s] = r;
  console.log(`  ${s.padEnd(8)} ${r.seconds.toFixed(2)} s  peak ${fmt(r.peak)}  rms ${fmt(r.rms)}  centroid ${r.centroid} Hz  contour ${r.contour.join(' ')}`);
  check(r.clipped === 0, `${s}: clipping`);
  check(r.peak > 0.05, `${s}: too quiet (${r.peak})`);
}
for (const s of ['win', 'whoops', 'unlock', 'upgrade', 'faster', 'token']) check(res[s].seconds <= 1.3, `${s} is longer than 1.3 s (${res[s].seconds})`);
check(res.fanfare.seconds <= 2, 'fanfare is longer than 2 s');
// distinctness: the four main stings must differ in length, brightness or pitch contour
const key = (r) => [Math.round(r.seconds * 10), Math.round(r.centroid / 250), Math.sign((r.contour.at(-1) || 0) - (r.contour[0] || 0))].join('/');
const keys = ['win', 'whoops', 'unlock', 'upgrade'].map((s) => key(res[s]));
check(new Set(keys).size === 4, `stings not distinct enough: ${keys.join(', ')}`);
// the lose sting falls, the win sting rises
const dir = (r) => { const c = r.contour.filter((x) => x > 0); return c.length > 1 ? c.at(-1) - c[0] : 0; };
check(dir(res.whoops) < 0, 'whoops should fall in pitch');

await browser.close();
server.close();
for (const e of errors) failures.push('page error: ' + e);
if (failures.length) {
  console.log('\nFAIL\n' + failures.map((f) => ' - ' + f).join('\n'));
  process.exit(1);
}
console.log('\naudio OK');
