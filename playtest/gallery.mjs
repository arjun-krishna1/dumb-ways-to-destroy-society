// Screenshot gallery of every presentation screen and state (title, run loop cards, cutscenes,
// endings, log, town, results, settings, pause, portrait). Also asserts the flow behaves:
// first-run goes into the story, cards stick the first time, links are real anchors, etc.
//   npm run build:artifact && node playtest/gallery.mjs [filter]
// It is also run by playtest/smoke.mjs. Screens go to playtest/screens/ui-*.png.
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { serve } from './serve.mjs';

export async function gallery({ browser, url, shotsDir = 'playtest/screens', filter = '' } = {}) {
  mkdirSync(shotsDir, { recursive: true });
  const failures = [];
  const consoleErrors = [];
  let checks = 0;
  const ok = (c, m) => {
    checks++;
    if (!c) {
      failures.push(m);
      console.log('  FAIL ' + m);
    }
  };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const want = (name) => !filter || name.includes(filter);

  async function open(tag, { save = null, hash = '', viewport = { width: 1280, height: 720 }, touch = false, reduced = false } = {}) {
    const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, hasTouch: touch, reducedMotion: reduced ? 'reduce' : 'no-preference' });
    if (save) await ctx.addInitScript((s) => { try { localStorage.setItem('tuc:save', JSON.stringify(s)); } catch {} }, save);
    const page = await ctx.newPage();
    page.on('console', (m) => m.type() === 'error' && consoleErrors.push(`[${tag}] ${m.text()}`));
    page.on('pageerror', (e) => consoleErrors.push(`[${tag}] pageerror ${e.message}`));
    await page.goto(url + hash);
    await page.waitForFunction(() => window.__tuc && window.__tuc.ready, null, { timeout: 10000 });
    return page;
  }
  const shot = (page, name) => page.screenshot({ path: `${shotsDir}/ui-${name}.png` });
  const st = (page) => page.evaluate(() => window.__tuc.state());
  const until = (page, fn, arg, timeout = 30000) => page.waitForFunction(fn, arg, { timeout, polling: 30 });
  const click = async (page, x, y) => {
    const p = await page.evaluate(([x, y]) => window.__tuc.toClient(x, y), [x, y]);
    await page.mouse.click(p.x, p.y);
  };
  const press = (page, k) => page.keyboard.press(k);

  const veteran = { v: 1, introDone: true, log: ['act1', 'literal', 'offswitch', 'act2'], logRead: ['act1', 'literal'], cardsSeen: [], bestOvertime: 7, residentsMet: [], bestRank: -1 };

  // ------------------------------------------------------------ title (first run)
  if (want('title')) {
    console.log('gallery: title');
    const p = await open('title-first');
    await sleep(900);
    await shot(p, 'title-0-box');
    ok((await st(p)).firstRun === true, 'fresh save is a first run');
    await click(p, 640, 400);
    await sleep(160);
    await shot(p, 'title-1-anticipation');
    await sleep(300);
    await shot(p, 'title-2-pop');
    await sleep(500);
    await shot(p, 'title-3-logo');
    await sleep(1300);
    await shot(p, 'title-4-firstrun');
    await until(p, () => window.__tuc.scene() === 'run', null, 8000);
    ok(true, 'first run goes straight into the story');
    await sleep(600);
    await shot(p, 'run-0-first-prompt');
    await p.context().close();

    const m = await open('title-menu', { save: veteran });
    await sleep(400);
    await press(m, 'Space');
    await sleep(2200);
    await shot(m, 'title-5-menu');
    ok((await st(m)).menu === true, 'returning player gets the menu');
    // keyboard focus is visible and moves spatially
    await press(m, 'ArrowDown');
    await press(m, 'ArrowRight');
    await sleep(250);
    await shot(m, 'title-6-focus');
    // poke a Tab
    await m.mouse.move(150, 600);
    await click(m, 90, 600);
    await sleep(500);
    await shot(m, 'title-7-poke');
    // settings
    await click(m, 1196, 660);
    await sleep(500);
    await shot(m, 'title-8-settings');
    ok((await st(m)).settings === 'open', 'settings panel opens');
    await click(m, 720 + 116, 352); // reduce motion: On
    await click(m, 640, 466); // reset…
    await sleep(400);
    await shot(m, 'title-9-reset-confirm');
    ok((await st(m)).settings === 'confirm', 'reset asks for confirmation in-page');
    await click(m, 770, 470);
    await sleep(300);
    const saved = await m.evaluate(() => JSON.parse(localStorage.getItem('tuc:save') || '{}'));
    ok(Array.isArray(saved.log) && saved.log.length === 0 && saved.motion === 'reduced', `reset clears progress but keeps settings (${JSON.stringify(saved).slice(0, 120)})`);
    await press(m, 'Escape');
    await sleep(300);
    ok((await st(m)).settings === undefined, 'Esc closes settings');
    await m.context().close();
  }

  // ------------------------------------------------------------ run loop
  if (want('run')) {
    console.log('gallery: run loop');
    const p = await open('run', { save: veteran });
    // prompt
    await p.evaluate(() => { window.__tuc.setAuto('win'); window.__tuc.route('#g-offswitch-t1'); });
    await until(p, () => window.__tuc.state().phase === 'prompt');
    await sleep(500);
    await shot(p, 'run-1-prompt');
    // win stamp (not auto: let a human-speed stamp show)
    await until(p, () => window.__tuc.state().phase === 'play');
    await p.evaluate(() => window.__tuc.setAuto(null));
    await until(p, () => window.__tuc.state().phase === 'stamp');
    await sleep(900);
    await shot(p, 'run-2-stamp');
    // lesson card, first time: stays until tapped
    await p.evaluate(() => { window.__tuc.setAuto('lose'); window.__tuc.route('#g-literal-t1'); });
    await until(p, () => window.__tuc.state().phase === 'play');
    await p.evaluate(() => window.__tuc.setAuto(null));
    await until(p, () => window.__tuc.state().phase === 'card');
    await sleep(1600);
    await shot(p, 'run-3-card-first');
    ok((await st(p)).sticky === true, 'first lesson card is sticky');
    await sleep(3000);
    ok((await st(p)).phase === 'card', 'sticky card is still up after 4.5 s');
    // "Read more" opens the log on that entry, Close returns to the run
    await click(p, 544, 462);
    await until(p, () => window.__tuc.scene() === 'log');
    await sleep(700);
    await shot(p, 'run-4-card-to-log');
    ok((await st(p)).open === 'literal', 'Read more opens the entry');
    await press(p, 'Escape');
    await until(p, () => window.__tuc.scene() === 'run');
    ok(true, 'closing the entry returns to the run');
    // second time: auto-dismiss with countdown
    await p.evaluate(() => { window.__tuc.setAuto('lose'); window.__tuc.route('#g-literal-t1'); });
    await until(p, () => window.__tuc.state().phase === 'play');
    await p.evaluate(() => window.__tuc.setAuto(null));
    await until(p, () => window.__tuc.state().phase === 'card');
    await sleep(1200);
    await shot(p, 'run-5-card-again');
    ok((await st(p)).sticky === false, 'seen card is not sticky');
    await until(p, () => window.__tuc.state().phase !== 'card', null, 5000);
    ok(true, 'seen card auto-dismisses');
    // overtime: token loss beat
    await p.evaluate(() => { window.__tuc.setAuto(['lose']); window.__tuc.route('#overtime'); });
    await until(p, () => window.__tuc.state().phase === 'play');
    await p.evaluate(() => window.__tuc.setAuto(null));
    await until(p, () => window.__tuc.state().phase === 'card');
    await sleep(900);
    await press(p, 'Enter');
    await until(p, () => window.__tuc.state().phase === 'beat');
    await sleep(420);
    await shot(p, 'run-6-beat-token');
    ok((await st(p)).lostToken === 2, 'losing spends the last-drawn token with an animation');
    // pause on Esc during play
    await until(p, () => window.__tuc.state().phase === 'play', null, 10000);
    await press(p, 'Escape');
    await sleep(300);
    await shot(p, 'run-7-pause');
    ok((await st(p)).paused === true, 'Esc pauses');
    const t0 = (await st(p)).time;
    await sleep(600);
    ok((await st(p)).time === t0, 'paused game does not advance');
    await press(p, 'Escape');
    await sleep(100);
    ok((await st(p)).paused === false, 'Esc resumes');
    // tab hidden → paused
    await p.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); });
    await sleep(100);
    const hid = await st(p);
    ok(hid.paused === true || hid.phase !== 'play', 'hiding the tab pauses play');
    await p.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => false }); document.dispatchEvent(new Event('visibilitychange')); });
    // FASTER beat after 4 games
    await p.evaluate(() => { window.__tuc.setTimeScale(3); window.__tuc.setAuto(['win', 'win', 'win', 'win', 'win']); window.__tuc.route('#overtime'); });
    await until(p, () => window.__tuc.state().phase === 'beat' && window.__tuc.state().faster === true, null, 60000);
    await p.evaluate(() => window.__tuc.setTimeScale(1));
    await sleep(560);
    await shot(p, 'run-8-beat-faster');
    ok(true, 'tempo-up shows FASTER!');
    await p.evaluate(() => { window.__tuc.setTimeScale(1); window.__tuc.setAuto('win'); window.__tuc.route('#story'); });
    await until(p, () => window.__tuc.state().phase === 'beat', null, 20000);
    await sleep(350);
    await shot(p, 'run-9-beat-story');
    await p.context().close();
  }

  // ------------------------------------------------------------ cutscenes
  if (want('cut')) {
    console.log('gallery: cutscenes');
    const p = await open('cut', { save: veteran });
    await p.evaluate(() => { window.__tuc.setAuto(null); window.__tuc.route('#act2'); });
    // #act2 starts at act 2; get v2 via story: use the debug route by playing act 1 quickly instead
    await p.evaluate(() => { window.__tuc.setTimeScale(4); window.__tuc.setAuto('win'); window.__tuc.route('#story'); });
    await until(p, () => window.__tuc.scene() === 'interstitial-v2', null, 90000);
    await p.evaluate(() => { window.__tuc.setAuto(null); window.__tuc.setTimeScale(1); });
    await sleep(1500);
    await shot(p, 'cut-1-v2-mid');
    await sleep(2900);
    await shot(p, 'cut-2-v2-done');
    await press(p, 'Space');
    await p.evaluate(() => { window.__tuc.setTimeScale(4); window.__tuc.setAuto('win'); });
    await until(p, () => window.__tuc.scene() === 'interstitial-v3', null, 90000);
    await p.evaluate(() => { window.__tuc.setAuto(null); window.__tuc.setTimeScale(1); });
    await sleep(1100);
    await shot(p, 'cut-3-v3-mid');
    await sleep(1600);
    await shot(p, 'cut-4-v3-done');
    await press(p, 'Space');
    await until(p, () => window.__tuc.scene() === 'act3-rule', null, 5000);
    await sleep(1150);
    await shot(p, 'cut-5-act3-packing');
    await sleep(2600);
    await shot(p, 'cut-6-act3-line');
    await press(p, 'Space');
    await until(p, () => window.__tuc.scene() === 'run', null, 5000);
    await sleep(300);
    await shot(p, 'cut-7-act3-first-prompt');
    await p.context().close();
  }

  // ------------------------------------------------------------ endings
  if (want('end')) {
    console.log('gallery: endings');
    const p = await open('end', { save: veteran });
    await p.evaluate(() => window.__tuc.route('#ending-bad'));
    await sleep(2400);
    await shot(p, 'end-1-bad-quiet');
    await click(p, 640, 430);
    await sleep(100);
    ok((await st(p)).deadPresses === 1 && (await st(p)).scene === 'ending-bad', 'the drawn Continue does nothing');
    await sleep(2200);
    await shot(p, 'end-2-bad-tryagain');
    ok((await st(p)).buttons === true, 'bad ending offers Try again');
    await p.evaluate(() => window.__tuc.route('#ending-good'));
    await sleep(2300);
    await shot(p, 'end-3-good-vignettes');
    await sleep(2600);
    await shot(p, 'end-4-good-results');
    await p.evaluate(() => window.__tuc.route('#closing'));
    await sleep(1300);
    await shot(p, 'end-5-closing');
    const link = await p.evaluate(() => {
      const a = document.querySelector('[data-tuc-overlay] a');
      const s = document.querySelector('[data-tuc-overlay] .tuc-text');
      const r = a?.getBoundingClientRect();
      return a && s ? { href: a.href, target: a.target, rel: a.rel, w: r.width, h: r.height, text: s.textContent, sel: getComputedStyle(s).userSelect, vis: getComputedStyle(a.parentElement).display } : null;
    });
    ok(link && /lesswrong\.com\/s\//.test(link.href) && link.target === '_blank' && link.rel.includes('noopener') && link.w > 300, `closing card has a real intro link (${JSON.stringify(link)})`);
    ok(link && link.text.startsWith('https://') && link.sel === 'text', 'closing card shows the URL as selectable text');
    await p.evaluate(() => window.__tuc.route('#log'));
    await sleep(500);
    const gone = await p.evaluate(() => getComputedStyle(document.querySelector('[data-tuc-overlay]')).display);
    ok(gone === 'none', 'links leave with their scene');
    await p.context().close();
  }

  // ------------------------------------------------------------ log
  if (want('log')) {
    console.log('gallery: log');
    const p = await open('log', { save: veteran, hash: '#log' });
    await sleep(1100);
    await shot(p, 'log-1-grid');
    const s0 = await st(p);
    ok(s0.total >= 7, `log shows every entry (${s0.total})`);
    // wheel scroll
    const c = await p.evaluate(() => window.__tuc.toClient(640, 500));
    await p.mouse.move(c.x, c.y);
    await p.mouse.wheel(0, 400);
    await sleep(500);
    const s1 = await st(p);
    ok(s1.maxScroll === 0 || s1.scroll > 0, `wheel scrolls the log (${s1.scroll}/${s1.maxScroll})`);
    await shot(p, 'log-2-scrolled');
    // keyboard to an entry and open it
    await press(p, 'Escape');
    await until(p, () => window.__tuc.scene() === 'title');
    await p.evaluate(() => window.__tuc.route('#log'));
    await sleep(800);
    await press(p, 'ArrowRight');
    await press(p, 'ArrowRight');
    await sleep(200);
    await shot(p, 'log-3-focus');
    await press(p, 'Enter');
    await sleep(500);
    const s2 = await st(p);
    ok(s2.open !== '-', `keyboard opens an entry (${s2.open})`);
    await shot(p, 'log-4-detail');
    const a = await p.evaluate(() => [...document.querySelectorAll('[data-tuc-overlay] a')].map((a) => a.href));
    ok(a.length >= 1 && a.every((h) => h.startsWith('https://www.lesswrong.com/')), `detail has real source links (${a.join(' ')})`);
    await press(p, 'ArrowRight');
    await sleep(300);
    ok((await st(p)).open !== s2.open, 'arrow pages to the next entry');
    await shot(p, 'log-5-detail-next');
    await p.context().close();
    // touch drag scroll on a phone-sized viewport
    const m = await open('log-touch', { save: { ...veteran, log: ['act1', 'literal', 'offswitch', 'act2', 'act3', 'ending-good', 'ending-bad'] }, hash: '#log', viewport: { width: 844, height: 390 }, touch: true });
    await sleep(800);
    const from = await m.evaluate(() => window.__tuc.toClient(640, 600));
    const to = await m.evaluate(() => window.__tuc.toClient(640, 250));
    const cdp = await m.context().newCDPSession(m);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: from.x, y: from.y }] });
    for (let i = 1; i <= 8; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: from.x, y: from.y + ((to.y - from.y) * i) / 8 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await sleep(600);
    const s3 = await st(m);
    ok(s3.maxScroll === 0 || s3.scroll > 30, `touch drag scrolls the log (${s3.scroll}/${s3.maxScroll})`);
    await shot(m, 'log-6-phone');
    await m.context().close();
  }

  // ------------------------------------------------------------ town + results
  if (want('town')) {
    console.log('gallery: town / results');
    const p = await open('town', { save: { ...veteran, bestOvertime: 16, residentsMet: ['fizz'] }, hash: '#town' });
    await sleep(1450);
    await shot(p, 'town-1-welcome');
    ok((await st(p)).welcomes > 0, 'new residents get a welcome');
    await sleep(4500);
    await click(p, 640, 200);
    await sleep(300);
    const w = await p.evaluate(() => window.__tuc.state());
    ok(w.welcomes === 0, 'welcome finishes');
    await press(p, 'ArrowRight');
    await sleep(500);
    await shot(p, 'town-2-talk');
    ok((await st(p)).selected !== '-', 'keyboard picks a resident');
    // a locked one
    for (let i = 0; i < 8; i++) await press(p, 'ArrowLeft');
    await sleep(400);
    await shot(p, 'town-3-locked');
    const saved = await p.evaluate(() => JSON.parse(localStorage.getItem('tuc:save') || '{}'));
    ok(saved.residentsMet.includes('juniper') && saved.residentsMet.includes('rook'), 'welcomed residents are remembered');
    // overtime results with a new resident and a new best
    await p.evaluate(() => { window.__tuc.setTimeScale(4); window.__tuc.setAuto([...Array(20).fill('win'), 'lose', 'lose', 'lose', 'lose']); window.__tuc.route('#overtime'); });
    await until(p, () => window.__tuc.scene() === 'results-overtime', null, 120000);
    await p.evaluate(() => window.__tuc.setTimeScale(1));
    await sleep(2300);
    await shot(p, 'results-1-overtime');
    const r = await st(p);
    ok(r.newBest === true && r.fresh.includes('tilly'), `overtime results: new best and new resident (${JSON.stringify(r)})`);
    await p.evaluate(() => { window.__tuc.setTimeScale(4); window.__tuc.setAuto('lose'); window.__tuc.route('#story'); });
    await until(p, () => window.__tuc.scene() === 'results-tidy-up', null, 90000);
    await p.evaluate(() => window.__tuc.setTimeScale(1));
    await sleep(1600);
    await shot(p, 'results-2-tidy-up');
    await p.context().close();
  }

  // ------------------------------------------------------------ reduced motion + portrait
  if (want('misc')) {
    console.log('gallery: reduced motion / portrait');
    const p = await open('reduced', { save: veteran, reduced: true });
    await press(p, 'Space');
    await sleep(1500);
    await shot(p, 'misc-1-title-reduced');
    await p.evaluate(() => { window.__tuc.setAuto('win'); window.__tuc.route('#g-offswitch-t1'); });
    await until(p, () => window.__tuc.state().phase === 'stamp');
    await sleep(300);
    await shot(p, 'misc-2-stamp-reduced');
    await p.context().close();
    const m = await open('portrait', { save: veteran, viewport: { width: 390, height: 844 }, touch: true });
    await sleep(1500);
    await shot(m, 'misc-3-portrait-title');
    await m.context().close();
  }

  return { failures, consoleErrors, checks };
}

if (process.argv[1] && process.argv[1].endsWith('gallery.mjs')) {
  const require = createRequire(import.meta.url);
  let playwright;
  try {
    playwright = require('playwright');
  } catch {
    playwright = require('/opt/node-tools/node_modules/playwright');
  }
  const { server, url } = await serve('artifact');
  const browser = await playwright.chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const r = await gallery({ browser, url, filter: process.argv[2] ?? '' });
  await browser.close();
  server.close();
  for (const e of r.consoleErrors) r.failures.push('console: ' + e);
  console.log(`\n${r.checks} checks, ${r.failures.length} failures`);
  if (r.failures.length) {
    console.log(r.failures.map((f) => ' - ' + f).join('\n'));
    process.exit(1);
  }
}
