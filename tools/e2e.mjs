// End-to-end UI check (Playwright): full weekend flow at iPhone size + desktop.
// Fails on console errors or horizontal overflow. Serve the repo first: python3 -m http.server 8123
// Usage: npm run e2e   (screenshots go to reports/screens/)
import { createRequire } from 'node:module';
const { chromium, devices } = createRequire(import.meta.url)('playwright');
const OUT = process.env.SHOTS ?? new URL('../reports/screens/', import.meta.url).pathname;
const BASE = process.env.BASE_URL ?? 'http://localhost:8123';
(await import('node:fs')).mkdirSync(OUT, { recursive: true });
const b = await chromium.launch();
const ctx = await b.newContext({ ...devices['iPhone 13'] });
const p = await ctx.newPage();
const errors = [];
p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
p.on('pageerror', (e) => errors.push('PAGEERROR ' + e.message));
const overflow = async (label) => {
  const o = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  if (o > 0) errors.push(`OVERFLOW ${label}: ${o}px`);
};
const shot = async (n) => { await overflow(n); await p.screenshot({ path: `${OUT}/${n}.png`, fullPage: false }); };
await p.goto(`${BASE}/index.html`);
await p.waitForSelector('[data-act="start"]');
await shot('01-onboarding');
await p.click('[data-act="option"][data-arg="new"]');
await p.fill('#tname', 'Apex Racing');
await shot('02-onboarding-new');
await p.click('[data-act="start"]');
await p.waitForSelector('.nav');
await shot('03-home');
await p.click('a[href="#/weekend"].btn');
await p.waitForSelector('[data-act="runFP"]');
await p.click('[data-act="prog"][data-arg="setup"]');
await p.click('[data-act="runFP"]');
await p.waitForSelector('text=Engineering read-out');
await shot('04-fp1');
await p.click('[data-act="skipFP"]');
await p.click('[data-act="runQ"]');
await p.waitForSelector('[data-act="toBrief"]');
await shot('05-quali');
await p.click('[data-act="toBrief"]');
await p.waitForSelector('[data-act="startRace"]');
await shot('06-briefing');
await p.click('[data-act="pick"] >> nth=1');
await p.click('[data-act="startRace"]');
await p.waitForSelector('#live-map .car');
await p.click('[data-live="speed"][data-arg="10"]');
await p.waitForTimeout(6000);
// If auto-paused, resume
await p.click('[data-live="speed"][data-arg="10"]').catch(() => {});
await p.waitForTimeout(3000);
await shot('07-live');
await p.screenshot({ path: `${OUT}/07b-live-full.png`, fullPage: true });
await p.click('[data-live="mode"] >> nth=1');
await p.click('[data-live="box"] >> nth=0');
await p.waitForTimeout(500);
await p.click('[data-live="skip"]');
await p.waitForSelector('[data-live="results"]', { timeout: 30000 });
await shot('08-finished');
await p.click('[data-live="results"]');
await p.waitForSelector('[data-act="next"]');
await shot('09-post');
await p.screenshot({ path: `${OUT}/09b-post-full.png`, fullPage: true });
await p.click('[data-act="next"] >> nth=0');
await p.waitForSelector('text=Round 2');
for (const s of ['factory', 'team', 'career']) { await p.goto(`${BASE}/index.html#/${s}`); await p.waitForTimeout(300); await shot(`10-${s}`); }
// Desktop
const d = await ctx.newPage(); await d.setViewportSize({ width: 1440, height: 900 });
d.on('pageerror', (e) => errors.push('DESKTOP ' + e.message));
await d.goto(`${BASE}/index.html#/home`);
await d.waitForSelector('.nav');
await d.screenshot({ path: `${OUT}/11-desktop-home.png` });
console.log(JSON.stringify({ errors }, null, 1));
if (errors.length) process.exitCode = 1;
await b.close();
