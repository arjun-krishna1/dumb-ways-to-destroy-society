// Playwright smoke run against the built artifact (npm run playtest builds first).
// Every registered microgame: bot win + bot loss at each tier, plus an idle timeout; a full story
// playthrough via bots; endings, results, log, town; storage-blocked and portrait checks; every
// presentation screen and state (gallery.mjs) and an offline render of the music (audio.mjs).
// Screenshots go to playtest/screens/. Exits non-zero on any failure or console error.
import { createRequire } from 'node:module';
import { mkdirSync, rmSync, readFileSync } from 'node:fs';
import { serve } from './serve.mjs';
import { gallery } from './gallery.mjs';
import { spawnSync } from 'node:child_process';

const require = createRequire(import.meta.url);
let playwright;
try {
  playwright = require('playwright');
} catch {
  playwright = require('/opt/node-tools/node_modules/playwright');
}
const { chromium } = playwright;

const SHOTS = 'playtest/screens';
rmSync(SHOTS, { recursive: true, force: true });
mkdirSync(SHOTS, { recursive: true });

const failures = [];
const consoleErrors = [];
let checks = 0;
const ok = (cond, msg) => {
  checks++;
  if (!cond) {
    failures.push(msg);
    console.log('  FAIL ' + msg);
  }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const { server, url } = await serve('artifact');
const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });

async function newPage(opts = {}) {
  const ctx = await browser.newContext({ viewport: opts.viewport ?? { width: 1280, height: 720 }, deviceScaleFactor: 1, hasTouch: !!opts.touch });
  if (opts.blockStorage) {
    await ctx.addInitScript(() => {
      Object.defineProperty(window, 'localStorage', { get() { throw new Error('storage blocked'); } });
    });
  }
  const page = await ctx.newPage();
  const tag = opts.tag ?? 'page';
  page.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(`[${tag}] ${m.text()}`);
  });
  page.on('pageerror', (e) => consoleErrors.push(`[${tag}] pageerror ${e.message}`));
  page.on('requestfailed', (r) => consoleErrors.push(`[${tag}] request failed ${r.url()}`));
  await page.goto(url + (opts.hash ?? ''));
  await page.waitForFunction(() => window.__tuc && window.__tuc.ready, null, { timeout: 10000 });
  return page;
}

const shot = (page, name) => page.screenshot({ path: `${SHOTS}/${name}.png` });
const state = (page) => page.evaluate(() => window.__tuc.state());
async function waitFor(page, fn, arg, timeout = 30000) {
  await page.waitForFunction(fn, arg, { timeout, polling: 50 });
}

// ---------------------------------------------------------------- title, fonts, sprites
console.log('title');
{
  const page = await newPage({ tag: 'title' });
  await sleep(400);
  const fonts = await page.evaluate(() => document.fonts.check('800 40px "Baloo 2"') && document.fonts.check('600 20px Figtree'));
  ok(fonts, 'bundled fonts are loaded');
  const sprites = await page.evaluate(() => window.__tuc.sprites());
  console.log(`  sprites loaded: ${sprites}`);
  ok((await state(page)).scene === 'title', 'boots to title');
  const scroll = await page.evaluate(() => [document.documentElement.scrollHeight <= innerHeight, document.documentElement.scrollWidth <= innerWidth]);
  ok(scroll[0] && scroll[1], 'page does not scroll');
  await shot(page, '00-title-box');
  await page.mouse.click(640, 400);
  await sleep(1400);
  ok((await state(page)).unboxed === true, 'tap unboxes Otto');
  await shot(page, '01-title-menu');
  await page.context().close();
}

// ---------------------------------------------------------------- every microgame
const page = await newPage({ tag: 'games' });
const games = await page.evaluate(() => window.__tuc.games());
console.log(`microgames: ${games.map((g) => g.id).join(', ')}`);

async function playRound(hash, policy, screens) {
  const before = (await page.evaluate(() => window.__tuc.results().length));
  await page.evaluate(([h, p]) => { window.__tuc.setAuto(p); window.__tuc.route(h); }, [hash, policy]);
  if (screens) {
    await waitFor(page, () => window.__tuc.state().phase === 'prompt');
    await sleep(450);
    await shot(page, screens + '-a-prompt');
    await waitFor(page, () => window.__tuc.state().phase === 'play' && window.__tuc.state().runPhase === 'play');
    await sleep(policy === 'win' ? 150 : 700);
    await shot(page, screens + '-b-play');
  }
  await waitFor(page, (n) => window.__tuc.results().length > n, before, 20000);
  if (screens) {
    await sleep(policy === 'lose' ? 900 : 700);
    await shot(page, screens + '-c-gag');
    await waitFor(page, () => ['stamp', 'card'].includes(window.__tuc.state().phase), null, 6000);
    await sleep(policy === null ? 900 : 500);
    await shot(page, screens + '-d-result');
  }
  const res = (await page.evaluate(() => window.__tuc.results())).at(-1);
  return res;
}

for (const g of games) {
  for (const tier of [1, 2, 3]) {
    for (const outcome of ['win', 'lose']) {
      const screens = tier !== 2 ? `g-${g.id}-t${tier}-${outcome}` : null;
      await page.evaluate((s) => window.__tuc.setTimeScale(s), screens ? 1 : 2);
      const r = await playRound(`#g-${g.id}-t${tier}`, outcome, screens);
      ok(r && r.id === g.id && r.tier === tier && r.outcome === outcome, `${g.id} t${tier} bot ${outcome} → got ${JSON.stringify(r)}`);
      console.log(`  ${g.id} t${tier} ${outcome}: ${r?.outcome} (${r?.cause})`);
    }
  }
  await page.evaluate(() => window.__tuc.setTimeScale(2));
  const idle = await playRound(`#g-${g.id}-t1`, null, null);
  ok(idle && idle.outcome === g.timeoutOutcome, `${g.id} idle player ends in the timeout outcome ${g.timeoutOutcome} (got ${JSON.stringify(idle)})`);
  const sfx = await page.evaluate(() => window.__tuc.sfx());
  ok(sfx.length > 3, `${g.id} played sfx`);
}

// keyboard mirrors the primary tap (offswitch: Space presses the button)
if (games.some((g) => g.id === 'offswitch')) {
  await page.evaluate(() => { window.__tuc.setTimeScale(1); window.__tuc.setAuto(null); window.__tuc.route('#g-offswitch-t1'); });
  await waitFor(page, () => window.__tuc.state().phase === 'play' && window.__tuc.state().runPhase === 'play');
  const n = await page.evaluate(() => window.__tuc.results().length);
  await page.keyboard.press('Space');
  await waitFor(page, (k) => window.__tuc.results().length > k, n, 8000);
  const r = (await page.evaluate(() => window.__tuc.results())).at(-1);
  ok(r.outcome === 'win', 'Space presses the OFF button');
}
// a real mouse drag through Playwright on literal
if (games.some((g) => g.id === 'literal')) {
  await page.evaluate(() => { window.__tuc.setAuto(null); window.__tuc.route('#g-literal-t1'); });
  await waitFor(page, () => window.__tuc.state().phase === 'play' && window.__tuc.state().runPhase === 'play');
  await sleep(700);
  await page.keyboard.press('Space'); // select first chip
  await page.keyboard.press('Space'); // send it
  await sleep(300);
  const r = (await page.evaluate(() => window.__tuc.results())).at(-1);
  ok(r.id === 'literal', 'keyboard can place a chip in literal');
}
// testday: holding Space looks away, letting go peeks (a catch at tier 1 wins)
if (games.some((g) => g.id === 'testday')) {
  await page.evaluate(() => { window.__tuc.setTimeScale(1); window.__tuc.setAuto(null); window.__tuc.route('#g-testday-t1'); });
  await waitFor(page, () => window.__tuc.state().phase === 'play' && window.__tuc.state().runPhase === 'play');
  const n = await page.evaluate(() => window.__tuc.results().length);
  await page.keyboard.down('Space');
  await sleep(1700);
  await page.keyboard.up('Space');
  await waitFor(page, (k) => window.__tuc.results().length > k, n, 8000);
  const r = (await page.evaluate(() => window.__tuc.results())).at(-1);
  ok(r.id === 'testday' && r.outcome === 'win', `holding then releasing Space catches Otto in testday (got ${JSON.stringify(r)})`);
}
// swisscheese: Space turns the selected slice; one turn closes the path at tier 1
if (games.some((g) => g.id === 'swisscheese')) {
  await page.evaluate(() => { window.__tuc.setAuto(null); window.__tuc.route('#g-swisscheese-t1'); });
  await waitFor(page, () => window.__tuc.state().phase === 'play' && window.__tuc.state().runPhase === 'play');
  const n = await page.evaluate(() => window.__tuc.results().length);
  await sleep(300);
  await page.keyboard.press('Space');
  await waitFor(page, (k) => window.__tuc.results().length > k, n, 10000);
  const r = (await page.evaluate(() => window.__tuc.results())).at(-1);
  ok(r.id === 'swisscheese' && r.outcome === 'win', `Space turns a slice in swisscheese (got ${JSON.stringify(r)})`);
}
await page.context().close();

// ---------------------------------------------------------------- story playthrough
console.log('story');
{
  const p = await newPage({ tag: 'story' });
  await p.evaluate(() => { window.__tuc.setTimeScale(3); window.__tuc.setAuto(['lose', 'win', 'win', 'win', 'win', 'win', 'win', 'win', 'win', 'win', 'win', 'win', 'win', 'win', 'win', 'win']); window.__tuc.route('#story'); });
  await waitFor(p, () => window.__tuc.scene() === 'interstitial-v2', null, 90000);
  await sleep(250);
  await shot(p, 'story-1-interstitial-v2');
  await waitFor(p, () => window.__tuc.scene() === 'interstitial-v3', null, 90000);
  await sleep(250);
  await shot(p, 'story-2-interstitial-v3');
  await waitFor(p, () => window.__tuc.scene() === 'act3-rule', null, 30000);
  await p.evaluate(() => window.__tuc.setTimeScale(1));
  await sleep(2300);
  await shot(p, 'story-3-act3-rule');
  await p.evaluate(() => window.__tuc.setTimeScale(3));
  await waitFor(p, () => window.__tuc.scene() === 'ending-good', null, 90000);
  await p.evaluate(() => window.__tuc.setTimeScale(1));
  await sleep(1500);
  await shot(p, 'story-4-ending-good');
  await waitFor(p, () => window.__tuc.scene() === 'closing', null, 20000);
  await sleep(600);
  await shot(p, 'story-5-closing');
  const results = await p.evaluate(() => window.__tuc.results());
  const losses = results.filter((r) => r.outcome === 'lose').length;
  ok(losses === 1 && results.length >= 4, `story playthrough: ${results.length} rounds, ${losses} loss`);
  console.log(`  story: ${results.length} rounds (${results.map((r) => r.id + ':t' + r.tier + ':' + r.outcome[0]).join(' ')})`);

  // act 3: a single loss → bad ending
  await p.evaluate(() => { window.__tuc.setTimeScale(3); window.__tuc.setAuto(['lose']); window.__tuc.route('#act3'); });
  await waitFor(p, () => window.__tuc.scene() === 'ending-bad', null, 40000);
  await p.evaluate(() => window.__tuc.setTimeScale(1));
  await sleep(1700);
  await shot(p, 'story-6-ending-bad');
  await sleep(2200);
  await shot(p, 'story-7-ending-bad-tryagain');

  // run out of do-overs in act 1 → tidy-up results
  await p.evaluate(() => { window.__tuc.setTimeScale(3); window.__tuc.setAuto('lose'); window.__tuc.route('#story'); });
  await waitFor(p, () => window.__tuc.scene() === 'results-tidy-up', null, 90000);
  await sleep(500);
  await shot(p, 'story-8-results-tidy-up');
  ok(true, 'tidy-up results reached');

  // overtime
  await p.evaluate(() => { window.__tuc.setTimeScale(3); window.__tuc.setAuto(['win', 'win', 'win', 'lose', 'lose', 'lose', 'lose']); window.__tuc.route('#overtime'); });
  await waitFor(p, () => window.__tuc.scene() === 'results-overtime', null, 90000);
  await sleep(700);
  const st = await state(p);
  ok(st.score === 3, `overtime score 3 (got ${st.score})`);
  await shot(p, 'overtime-results');

  // incident log + town
  await p.evaluate(() => { window.__tuc.setAuto(null); window.__tuc.setTimeScale(1); window.__tuc.route('#log'); });
  await sleep(900);
  await shot(p, 'log-grid');
  const first = await p.evaluate(() => window.__tuc.toClient(130, 211));
  await p.mouse.click(first.x, first.y);
  await sleep(300);
  ok((await state(p)).open !== '-', 'log entry opens');
  await shot(p, 'log-detail');
  await p.evaluate(() => window.__tuc.route('#town'));
  await sleep(900);
  const dot = await p.evaluate(() => window.__tuc.toClient(110, 470));
  await p.mouse.click(dot.x, dot.y);
  await sleep(400);
  await shot(p, 'town');
  await p.context().close();
}

// ---------------------------------------------------------------- storage blocked + portrait phone
console.log('storage blocked / portrait');
{
  const p = await newPage({ tag: 'nostorage', blockStorage: true, hash: '#g-offswitch-t2' });
  await p.evaluate(() => window.__tuc.setAuto('win'));
  await waitFor(p, () => window.__tuc.results().length > 0, null, 20000);
  ok(true, 'runs with localStorage throwing');
  await p.context().close();
  const m = await newPage({ tag: 'portrait', viewport: { width: 390, height: 844 }, touch: true, hash: '#g-literal-t1' });
  await sleep(1800);
  await shot(m, 'portrait-phone');
  const noScroll = await m.evaluate(() => document.documentElement.scrollHeight <= innerHeight);
  ok(noScroll, 'portrait: no scroll');
  await m.context().close();
}

// ---------------------------------------------------------------- fresh load of every dev hash
// Regression for playtest P1-6 (#act3 on a fresh page hung on a blank screen): load each hash in
// a brand-new page and require a non-blank canvas that keeps changing and a live scene.
console.log('fresh loads');
{
  const hashes = ['', '#story', '#act1', '#act2', '#act3', '#overtime', '#ending-good', '#ending-bad', '#closing', '#log', '#town', `#g-${games[0].id}`, `#g-${games.at(-1).id}-t3`];
  for (const h of hashes) {
    const p = await newPage({ tag: 'fresh' + h, hash: h });
    await sleep(1500);
    const a = await p.evaluate(() => ({ s: window.__tuc.state(), px: window.__tuc.pixels() }));
    await sleep(900);
    const b = await p.evaluate(() => ({ s: window.__tuc.state(), px: window.__tuc.pixels() }));
    const name = h || '#title';
    ok(a.s.scene && b.s.scene, `fresh ${name}: has a scene (${b.s.scene})`);
    ok(b.px.distinct >= 8, `fresh ${name}: canvas is not blank (${b.px.distinct} colours)`);
    // the Incident Log grid is legitimately still once it has settled
    if (h !== '#log') ok(a.px.hash !== b.px.hash || JSON.stringify(a.s) !== JSON.stringify(b.s), `fresh ${name}: scene is progressing`);
    if (h === '#act3') {
      await waitFor(p, () => ['act3-rule', 'run'].includes(window.__tuc.scene()) && window.__tuc.scene() !== '', null, 6000).catch(() => {});
      ok(['act3-rule', 'run'].includes(await p.evaluate(() => window.__tuc.scene())), 'fresh #act3 reaches the Act 3 rule card');
    }
    if (h === '#act2' || h === '#story') {
      const ok2 = await p.waitForFunction(() => window.__tuc.state().game && window.__tuc.state().game !== '-', null, { timeout: 6000 }).then(() => true, () => false);
      ok(ok2, `fresh ${name}: a microgame starts`);
    }
    await shot(p, `fresh-${name.slice(1)}`);
    await p.context().close();
  }
}

// ---------------------------------------------------------------- Overtime: 30 rounds, variety + pacing
console.log('overtime 30 rounds');
{
  const p = await newPage({ tag: 'overtime30' });
  const rounds = [];
  let runs = 0;
  while (rounds.length < 30 && runs < 6) {
    runs++;
    const start = await p.evaluate(() => window.__tuc.rounds().length);
    await p.evaluate(() => { window.__tuc.setTimeScale(4); window.__tuc.setAuto('win'); window.__tuc.route('#overtime'); });
    const need = 30 - rounds.length;
    await p.waitForFunction(([s, n]) => window.__tuc.rounds().length - s >= n || window.__tuc.scene() === 'results-overtime', [start, need], { timeout: 240000, polling: 200 });
    const got = (await p.evaluate((s) => window.__tuc.rounds().slice(s), start)).filter((r) => r.pace === 'overtime');
    const ids = got.map((r) => r.id);
    for (let i = 0; i + 1 < ids.length; i++) {
      const win = ids.slice(i, i + 4);
      ok(new Set(win).size === win.length, `overtime: no repeat within 4 rounds (${win.join(',')})`);
    }
    const firstBag = ids.slice(0, games.length);
    if (ids.length >= games.length) ok(new Set(firstBag).size === games.length, `overtime: all ${games.length} games dealt before a repeat`);
    rounds.push(...got);
  }
  ok(rounds.length >= 30, `overtime: played ${rounds.length} rounds`);
  for (const r of rounds) {
    ok(r.duration <= r.base * 1.25 + 1e-6, `overtime: ${r.id} fuse ${r.duration.toFixed(2)} ≤ base ${r.base.toFixed(2)} × 1.25`);
    if (r.gagReal !== null) ok(r.gagReal <= (r.outcome === 'win' ? 1.2 : 1.5) + 1e-6, `overtime: ${r.id} ${r.outcome} gag ${r.gagReal.toFixed(2)} s within cap`);
  }
  const capped = [...new Set(rounds.filter((r) => r.scale > 1.25).map((r) => r.id))];
  console.log(`  ${rounds.length} rounds; durationScale clamped for: ${capped.join(', ') || 'none'}`);
  await p.context().close();
}

// ---------------------------------------------------------------- artifact: WebP only
{
  const packed = readFileSync('artifact/assets.js', 'utf8');
  ok(!/data:image\/png/.test(packed) && !/data:image\/jpe?g/.test(packed), 'artifact contains no PNG/JPEG data URIs (WebP step ran)');
  ok(packed.length < 2 * 1024 * 1024, `assets.js is under 2 MB (${(packed.length / 1024 / 1024).toFixed(2)} MB)`);
}

// ---------------------------------------------------------------- presentation screens (gallery.mjs)
console.log('presentation screens');
{
  const g = await gallery({ browser, url, shotsDir: SHOTS });
  checks += g.checks;
  failures.push(...g.failures);
  consoleErrors.push(...g.consoleErrors);
}

await browser.close();
server.close();

// ---------------------------------------------------------------- offline audio render check (audio.mjs)
console.log('audio');
{
  const r = spawnSync(process.execPath, ['playtest/audio.mjs'], { encoding: 'utf8' });
  process.stdout.write(r.stdout.split('\n').map((l) => '  ' + l).join('\n') + '\n');
  checks++;
  if (r.status !== 0) failures.push('audio check failed: ' + (r.stdout.split('FAIL').at(-1) || r.stderr).trim());
}

for (const e of consoleErrors) failures.push('console: ' + e);
console.log(`\n${checks} checks, ${failures.length} failures, ${consoleErrors.length} console errors`);
if (failures.length) {
  console.log(failures.map((f) => ' - ' + f).join('\n'));
  process.exit(1);
}
console.log('playtest OK — screenshots in ' + SHOTS);
