// Quick manual-style check: open the packed artifact, click through to a game, take screenshots.
import { serve } from './serve.mjs';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const out = process.argv[2] || 'playtest/quick';
import { mkdirSync } from 'node:fs'; mkdirSync(out, { recursive: true });
const s = await serve('artifact');
const port = s.port ?? s.server?.address().port ?? s.address?.().port;
const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && errs.push(m.text()));
const hash = process.argv[3] || '';
await p.goto(`http://127.0.0.1:${port}/${hash}`); await p.waitForTimeout(1500);
await p.screenshot({ path: `${out}/a.png` });
await p.mouse.click(640, 400); await p.waitForTimeout(1800); await p.screenshot({ path: `${out}/b.png` });
await p.mouse.click(215, 297); await p.waitForTimeout(2500); await p.screenshot({ path: `${out}/c.png` });
console.log('errors', errs); await b.close(); (s.server ?? s).close?.(); process.exit(0);
