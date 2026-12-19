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
p.on('dialog', (dlg) => dlg.accept());
const lapNo = async () => Number((await p.textContent('[data-lap]')).match(/^\d+/)[0]);
const overflow = async (label) => {
  const o = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  if (o > 0) errors.push(`OVERFLOW ${label}: ${o}px`);
};
const shot = async (n) => { await overflow(n); await p.screenshot({ path: `${OUT}/${n}.png`, fullPage: false }); };
await p.goto(`${BASE}/index.html`);
await p.waitForSelector('[data-act="toSponsors"]');
await shot('01-onboarding');
await p.click('[data-act="option"][data-arg="new"]');
await p.fill('#tname', 'Apex Racing');
await shot('02-onboarding-new');
await p.click('[data-act="toSponsors"]');
await p.waitForSelector('[data-act="pickSp"]');
if ((await p.$$('[data-act="pickSp"]')).length !== 12) errors.push('sponsor picker: expected 12 offers');
await p.click('[data-act="pickSp"][data-arg="title:3"]');
const pickedName = await p.locator('[data-act="pickSp"][data-arg="title:3"] .t').innerText();
await shot('02b-sponsors');
await p.click('[data-act="start"]');
await p.waitForSelector('.nav');
await shot('03-home');
const titleSp = await p.evaluate(() => import('./src/ui/store.js').then((m) => m.playerTeam() && m.state.career.world.teams.find((t) => t.id === m.state.career.playerTeamId).sponsors.find((s) => s.tier === 'title')));
if (!titleSp || titleSp.name !== pickedName.replace(/\s*✓$/, '') || titleSp.years !== 1) errors.push(`sponsor pick not applied: ${JSON.stringify(titleSp)} vs ${pickedName}`);
await p.click('a[href="#/weekend"].btn');
await p.waitForSelector('[data-act="runFP"]');
await p.click('[data-act="prog"][data-arg="setup"]');
await p.click('[data-act="runFP"]');
await p.waitForSelector('text=Engineering read-out');
await shot('04-fp1');
await p.click('[data-act="skipFP"]');
// Coach tips for new players show on first visit; check one, then dismiss them all.
if (!(await p.$('[data-coach]'))) errors.push('COACH no tip shown on the weekend');
await shot('04b-practice-learned');
await p.click('[data-global="coachOff"] >> nth=0');
if (await p.$('[data-coach]')) errors.push('COACH tips not hidden');
// Practice read-out links the weak area to the matching Factory project.
const fixArea = await p.getAttribute('[data-act="toFactory"]', 'data-arg');
await p.click('[data-act="toFactory"]');
await p.waitForSelector(`[data-act="area"][data-arg="${fixArea}"][aria-pressed="true"]`);
await p.goto(`${BASE}/index.html#/weekend`);
await p.waitForSelector('[data-act="runQ"]');
// Qualifying plan: choose Mediums in Q1 for the first driver; the Soft count updates.
await p.click('[data-act="qplan"][data-arg$=":q1Tyre:M"] >> nth=0');
if (!(await p.locator('.qp-driver >> nth=0').innerText()).includes('new for the race: 2')) errors.push('QPLAN soft count did not update');
// Live qualifying: watch a little, check the drop zone appears, then skip.
await p.click('[data-act="runQ"]:not([data-instant])');
await p.waitForSelector('.ql-board tr');
await p.waitForTimeout(6000);
if (!(await p.$('.ql-board tr.drop'))) errors.push('QUALI no drop zone shown');
await shot('05a-quali-live');
await p.click('[data-ql="skip"]');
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
await p.waitForTimeout(1500);
// Reload mid-race: the race must resume where it was (deterministic replay of commands).
const before = await lapNo();
await p.waitForTimeout(600); // let the debounced autosave land
await p.reload();
await p.waitForSelector('#live-map .car');
await p.waitForTimeout(800);
const after = await lapNo();
if (after < before - 1 || after < 2) errors.push(`RESUME lap ${before} -> ${after}`);
console.log(`resume: lap ${before} -> ${after}`);
await shot('07c-resumed');
await p.click('[data-live="skip"]');
await p.waitForSelector('[data-live="results"]', { timeout: 30000 });
await shot('08-finished');
await p.click('[data-live="results"]');
await p.waitForSelector('[data-act="next"]');
await shot('09-post');
await p.screenshot({ path: `${OUT}/09b-post-full.png`, fullPage: true });
await p.click('[data-act="next"] >> nth=0');
await p.waitForSelector('text=Round 2');
// Simulate rounds 2-4 to reach the first sprint weekend (round 5).
for (let r = 2; r <= 4; r++) {
  await p.goto(`${BASE}/index.html#/weekend`);
  await p.click('[data-act="simAll"]');
  await p.waitForSelector('[data-act="next"]');
  if (r === 2) {
    // Phase 6: Strategy Replay on the post-race screen.
    await p.click('[data-act="replay"] >> nth=0');
    await p.waitForSelector('text=What happened');
    await p.locator('#replay').scrollIntoViewIfNeeded();
    await shot('28-strategy-replay');
  }
  await p.click('[data-act="next"] >> nth=0');
  await p.waitForSelector(`text=Round ${r + 1}`);
}
await p.goto(`${BASE}/index.html#/weekend`);
await p.waitForSelector('text=Sprint weekend');
await shot('12-sprint-fp1');
await p.click('[data-act="runFP"]');
await p.waitForSelector('[data-act="runQ"][data-arg="sprint"]');
await p.click('[data-act="runQ"][data-arg="sprint"][data-instant]');
await p.waitForSelector('[data-act="toBrief"][data-arg="sprint"]');
await shot('13-sprint-quali');
await p.click('[data-act="toBrief"]');
await p.waitForSelector('[data-act="startRace"][data-arg="sprint"]');
await shot('14-sprint-brief');
await p.click('[data-act="startRace"]');
await p.waitForSelector('#live-map .car');
await p.click('[data-live="skip"]');
await p.waitForSelector('[data-live="results"]', { timeout: 30000 });
await p.click('[data-live="results"]');
await p.waitForSelector('[data-act="cont"]');
await shot('15-sprint-post');
await p.click('[data-act="cont"] >> nth=0');
await p.waitForSelector('[data-act="runQ"][data-arg="gp"]');
await shot('16-sprint-weekend-quali');
// Career tabs and saves.
await p.goto(`${BASE}/index.html#/career`);
for (const tab of ['standings', 'calendar', 'stats', 'saves']) {
  await p.click(`[data-act="tab"][data-arg="${tab}"]`);
  await p.waitForTimeout(200);
  await shot(`17-career-${tab}`);
}
const [download] = await Promise.all([p.waitForEvent('download'), p.click('[data-act="export"] >> nth=0')]);
const savePath = `${OUT}/export.json`;
await download.saveAs(savePath);
await p.setInputFiles('input[data-change="import"] >> nth=0', savePath);
await p.waitForSelector('text=Imported into');
await shot('18-imported');
// Game menu: save now, then save and exit to the main page (three career slots).
await p.click('[data-global="menu"]');
await p.click('[data-menu="save"]');
await p.waitForSelector('text=Saved to Slot');
await shot('18b-menu');
await p.click('[data-menu="exit"]');
await p.waitForSelector('text=Welcome back');
if ((await p.$$('.slot-card, .slot-empty')).length !== 3) errors.push('SLOTS main page should list three slots');
await shot('19-welcome-back');
await p.click('[data-act="load"] >> nth=0');
await p.waitForSelector('.nav');
// Phase 4: factory (start a project), team tabs.
await p.goto(`${BASE}/index.html#/factory`);
await p.waitForSelector('text=Cost cap');
await shot('20-factory');
await p.click('summary >> text=Start a project');
await p.click('[data-act="area"][data-arg="aero"]');
await p.waitForSelector('[data-act="start"][data-arg="major"]');
await shot('21-factory-quotes');
await p.click('[data-act="start"][data-arg="major"]');
await p.waitForSelector('text=races to go');
await shot('22-factory-project');
await p.goto(`${BASE}/index.html#/team`);
for (const tab of ['drivers', 'staff', 'money', 'partners']) {
  await p.click(`[data-act="tab"][data-arg="${tab}"]`);
  await p.waitForTimeout(150);
  await shot(`23-team-${tab}`);
}
// Simulate to the end of the season and through the off-season.
let dilemmaShot = false;
for (let guard = 0; guard < 30; guard++) {
  await p.goto(`${BASE}/index.html#/home`);
  if (await p.$('[data-act="decide"]')) {
    if (!dilemmaShot) { await shot('29-dilemma'); dilemmaShot = true; }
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
await shot('24-offseason');
await p.goto(`${BASE}/index.html#/team`);
await p.click('[data-act="tab"][data-arg="partners"]');
if (await p.$('[data-act="sponsor"]')) await p.click('[data-act="sponsor"] >> nth=0');
await p.click('[data-act="tab"][data-arg="drivers"]');
await shot('25-market');
await p.goto(`${BASE}/index.html#/home`);
await p.click('[data-act="begin"]');
await p.waitForSelector('text=Season 2');
await shot('26-season2');
// Phase 5: board confidence on Home, the History tab.
await p.waitForSelector('text=Board confidence');
await p.goto(`${BASE}/index.html#/career`);
await p.click('[data-act="tab"][data-arg="history"]');
await p.waitForSelector('text=Your career as principal');
await shot('27-history');
// Help guide and the light/dark toggle in the top bar.
await p.click('a.icon-btn[href="#/help"]');
await p.waitForSelector('.help-toc');
await p.click('[data-act="jump"][data-arg="race"]');
await p.waitForTimeout(600);
await shot('30-help');
const themeBefore = await p.evaluate(() => document.documentElement.dataset.theme);
await p.click('[data-global="theme"]');
const themeAfter = await p.evaluate(() => document.documentElement.dataset.theme);
if (themeBefore === themeAfter) errors.push(`THEME toggle did not change ${themeBefore}`);
await p.reload();
await p.waitForSelector('.help-toc');
if (await p.evaluate(() => document.documentElement.dataset.theme) !== themeAfter) errors.push('THEME not kept after reload');
await shot('31-help-light');
const broken = await p.evaluate(async () => { for (const i of document.images) i.loading = 'eager'; await new Promise((r) => setTimeout(r, 1500)); return [...document.images].filter((i) => !i.naturalWidth).map((i) => i.src); });
if (broken.length) errors.push(`HELP images missing: ${broken.join(', ')}`);
await p.click('[data-global="theme"]');
// Desktop
const d = await ctx.newPage(); await d.setViewportSize({ width: 1440, height: 900 });
d.on('pageerror', (e) => errors.push('DESKTOP ' + e.message));
await d.goto(`${BASE}/index.html#/home`);
await d.waitForSelector('.nav');
await d.screenshot({ path: `${OUT}/11-desktop-home.png` });
console.log(JSON.stringify({ errors }, null, 1));
if (errors.length) process.exitCode = 1;
await b.close();
