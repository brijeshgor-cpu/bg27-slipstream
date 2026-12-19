// Captures the screenshots used by the in-app Help guide (help/*.jpg).
// Serve the repo first: python3 -m http.server 8123, then: node tools/make-help-shots.mjs
// Phone-sized (390 px wide) JPEGs, dark theme, kept small because the service worker precaches them.
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const OUT = new URL('../help/', import.meta.url).pathname;
const BASE = process.env.BASE_URL ?? 'http://localhost:8123';
mkdirSync(OUT, { recursive: true });

const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 390, height: 760 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const p = await ctx.newPage();
p.on('dialog', (d) => d.accept());
p.on('pageerror', (e) => { console.error('PAGEERROR', e.message); process.exitCode = 1; });
const shot = async (name, sel) => {
  await p.waitForTimeout(150);
  if (sel) await p.locator(sel).first().scrollIntoViewIfNeeded();
  await p.screenshot({ path: `${OUT}${name}.jpg`, type: 'jpeg', quality: 62 });
  console.log('shot', name);
};

await p.goto(`${BASE}/index.html`);
await p.evaluate(() => localStorage.setItem('slipstream.settings', JSON.stringify({ theme: 'dark', coachOff: true })));
await p.reload();
await p.waitForSelector('[data-act="toSponsors"]');
await p.click('[data-act="option"][data-arg="new"]');
await p.fill('#tname', 'Apex Racing');
await shot('start');
await p.click('[data-act="toSponsors"]');
await p.waitForSelector('[data-act="pickSp"]');
await p.click('[data-act="pickSp"][data-arg="title:2"]');
await p.evaluate(() => window.scrollTo(0, document.querySelector('.sp-tier').getBoundingClientRect().top + window.scrollY - 70));
await p.waitForTimeout(150);
await shot('sponsors');
await p.click('[data-act="start"]');
await p.waitForSelector('.nav');
await shot('home');

// Race weekend
await p.click('a[href="#/weekend"].btn');
await p.waitForSelector('[data-act="runFP"]');
await shot('practice');
await p.click('[data-act="prog"][data-arg="setup"]');
await p.click('[data-act="runFP"]');
await p.waitForSelector('text=Engineering read-out');
await p.click('[data-act="skipFP"]');
await shot('learned');
await p.click('[data-act="qplan"][data-arg$=":q1Tyre:M"] >> nth=0');
await shot('qplan', '.qplan .qp-driver');
await p.click('[data-act="runQ"]:not([data-instant])');
await p.waitForSelector('.ql-board tr');
await p.waitForTimeout(7000);
await shot('quali-live');
await p.click('[data-ql="skip"]');
await p.waitForSelector('[data-act="toBrief"]');
await shot('quali');
await p.click('[data-act="toBrief"]');
await p.waitForSelector('[data-act="startRace"]');
await shot('briefing');
await p.click('[data-act="startRace"]');
await p.waitForSelector('#live-map .car');
await p.click('[data-live="speed"][data-arg="10"]');
await p.waitForTimeout(5000);
await p.click('[data-live="speed"][data-arg="0"]').catch(() => {});
await shot('live');
await shot('live-controls', '[data-live="mode"]');
await p.click('[data-live="skip"]');
await p.waitForSelector('[data-live="results"]', { timeout: 30000 });
await p.click('[data-live="results"]');
await p.waitForSelector('[data-act="next"]');
await shot('results');
await p.click('[data-act="replay"] >> nth=0');
await p.waitForSelector('text=What happened');
await shot('replay', '#replay');
await p.click('[data-act="next"] >> nth=0');
await p.waitForSelector('.nav');

// Factory and team
await p.goto(`${BASE}/index.html#/factory`);
await p.waitForSelector('text=Cost cap');
await shot('factory');
await p.click('summary >> text=Start a project');
await p.click('[data-act="area"][data-arg="aero"]');
await p.waitForSelector('[data-act="start"][data-arg="major"]');
await shot('factory-project', '[data-act="start"][data-arg="major"]');
await p.goto(`${BASE}/index.html#/team`);
await p.click('[data-act="tab"][data-arg="drivers"]');
await shot('team');
await p.click('[data-act="tab"][data-arg="money"]');
await shot('money');

// Career
await p.goto(`${BASE}/index.html#/career`);
await p.click('[data-act="tab"][data-arg="standings"]');
await shot('standings');
await p.click('[data-act="tab"][data-arg="saves"]');
await shot('saves');

// Run the season out to the off-season, catching a Breaking Point dilemma if one appears.
let dilemma = false;
for (let guard = 0; guard < 30; guard++) {
  await p.goto(`${BASE}/index.html#/home`);
  await p.waitForSelector('.nav');
  if (await p.$('[data-act="decide"]')) {
    if (!dilemma) { await shot('dilemma', '[data-act="decide"]'); dilemma = true; }
    await p.click('[data-act="decide"] >> nth=0');
  }
  await p.goto(`${BASE}/index.html#/weekend`);
  if (await p.$('text=Off-season')) break;
  await p.click('[data-act="simAll"]');
  await p.waitForSelector('[data-act="next"]');
  await p.click('[data-act="next"] >> nth=0');
  await p.waitForSelector('.nav');
}
await p.goto(`${BASE}/index.html#/home`);
await p.waitForSelector('[data-act="begin"]');
await shot('offseason');
await p.goto(`${BASE}/index.html#/team`);
await p.click('[data-act="tab"][data-arg="drivers"]');
await shot('market');
await p.goto(`${BASE}/index.html#/home`);
await p.click('[data-act="begin"]');
await p.waitForSelector('text=Board confidence');
await shot('board', 'text=Board confidence');
await p.goto(`${BASE}/index.html#/career`);
await p.click('[data-act="tab"][data-arg="history"]');
await p.waitForSelector('text=Your career as principal');
await shot('history');
if (!dilemma) console.log('note: no dilemma appeared this run; help/dilemma.jpg not refreshed');
await b.close();
