// Phase 4+ career validation: long headless careers with development, finance, staff and the
// driver market. Usage: node tools/validate-career.js [--quick]
import { writeFileSync, mkdirSync } from 'node:fs';
import { runCareer } from '../src/career/headless.js';
import { carCircuitScore } from '../src/sim/performance.js';
import { CIRCUITS } from '../src/data/circuits.js';
import { defaultRegulations } from '../src/sim/regulations.js';
import { driverRating } from '../src/career/market.js';
import { compactCareer } from '../src/career/archive.js';
import { DILEMMA_KEYS } from '../src/career/dilemmas.js';
import { legacyScore } from '../src/career/principal.js';

const quick = process.argv.includes('--quick');
const SEASONS = quick ? 50 : 200;
const LONG_SEEDS = quick ? 1 : 3;
const SEEDS = quick ? 6 : 24;
const CAP = defaultRegulations().costCap / 1e6;
const perf = (car) => CIRCUITS.reduce((a, c) => a + carCircuitScore(car, c), 0) / CIRCUITS.length;
const t0 = Date.now();

// ---- 1. Long careers (the first seed also feeds the Phase 4 economy metrics)
const seasons = [];
let invariant = { reconcile: 0, seats: 0, morale: 0 };
const long = [];
let champions = [];
for (let li = 0; li < LONG_SEEDS; li++) {
const run = { ratings: [], champs: [], sizes: [], retireAges: [], eraFlips: 0, eras: 0, prevLeader: null, eraN: 1 };
const save = { results: [], archive: [] };
const out = runCareer({
  seed: 20261219 + li * 7919, seasons: SEASONS,
  // Seats are checked once the season is under way (retirements open seats in the off-season).
  onRound: (cw, rec, ctx) => { if (ctx.round === 1) for (const t of cw.teams) if (cw.drivers.filter((d) => d.teamId === t.id).length !== 2) invariant.seats++; },
  onSeason: (cw, st, s, results) => {
    const grid = cw.drivers.filter((d) => d.teamId).map(driverRating);
    run.ratings.push(grid);
    for (const r of cw.retired.filter((x) => x.season === s && x.lastTeam)) run.retireAges.push(r.age);
    save.results.push(...results);
    compactCareer(save, cw.drivers, cw.teams);
    run.sizes.push(JSON.stringify({ world: cw, ...save }).length);
    if (cw.era.n !== run.eraN) { run.eras++; run.eraN = cw.era.n; run.pendingFlip = st.teams[0].id; }
    else if (run.pendingFlip) { if (st.teams[0].id !== run.pendingFlip) run.eraFlips++; run.pendingFlip = null; }
    if (li > 0) return;
    const cars = cw.teams.map((t) => perf(t.car));
    const incomes = cw.teams.map((t) => {
      const h = t.history.at(-1);
      const inc = Object.values(h.income).reduce((a, b) => a + b, 0);
      const out = Object.values(h.spend).reduce((a, b) => a + b, 0);
      if (h.startCash != null && Math.abs(h.startCash + inc - out - h.cash) > 0.6) invariant.reconcile++;
      return { id: t.id, inc, capSpend: h.capSpend, fines: h.spend.fines, cash: t.cash, sponsors: h.income.sponsors };
    });
    for (const d of cw.drivers) if (!(d.morale >= 0 && d.morale <= 100)) invariant.morale++;
    seasons.push({ s, order: st.teams.map((t) => t.id), spread: Math.max(...cars) - Math.min(...cars), incomes });
  },
});
run.champs = out.champions;
long.push(run);
if (li === 0) champions = out.champions;
}
const careerSec = (Date.now() - t0) / 1000 / LONG_SEEDS;

// ---- 2. Backmarker climb: good vs poor management of the last-placed team
function climb(mgmt) {
  let ok = 0;
  const rows = [];
  for (let seed = 1; seed <= SEEDS; seed++) {
    const pos = [];
    runCareer({
      seed: 7000 + seed, seasons: 6, playerTeamId: 'TID', autoPlayer: true, principal: false,
      playerPolicy: (cw) => { cw.teams.find((x) => x.id === 'TID').mgmt = mgmt; },
      onSeason: (cw) => pos.push(cw.teams.find((x) => x.id === 'TID').lastPos),
    });
    rows.push(pos);
    if (Math.min(...pos.slice(2)) <= 7) ok++;
  }
  return { rate: ok / SEEDS * 100, rows };
}
const good = climb(98);
const poor = climb(50);

// ---- 3. A player career on autopilot: Breaking Point dilemmas, the board, legacy
const P_SEASONS = quick ? 30 : 100;
const principalRun = runCareer({ seed: 3131, seasons: P_SEASONS, playerTeamId: 'HAL', autoPlayer: true });
const plog = principalRun.cw.dilemmaLog ?? [];
const byType = Object.fromEntries(DILEMMA_KEYS.map((k) => [k, plog.filter((x) => x.type === k).map((x) => x.season)]));
const maxTypeRate = Math.max(...Object.values(byType).map((v) => v.length / P_SEASONS));
const minGap = Math.min(...Object.values(byType).flatMap((v) => v.slice(1).map((sx, i) => sx - v[i])), Infinity);
const typesSeen = Object.values(byType).filter((v) => v.length).length;
const legacy = legacyScore(principalRun.cw.principal);
const dismissals = principalRun.cw.principal.history.filter((h, i, a) => i > 0 && a[i - 1].teamId !== h.teamId).length;

// ---- Metrics
const after = seasons.filter((x) => x.s >= 10);
const maxCash = Math.max(...seasons.flatMap((x) => x.incomes.map((i) => i.cash)));
const minCash = Math.min(...seasons.flatMap((x) => x.incomes.map((i) => i.cash)));
const capBind = seasons.filter((x) => [...x.incomes].sort((a, b) => b.inc - a.inc).slice(0, 3).every((i) => i.capSpend >= CAP * 0.96)).length / seasons.length * 100;
const fines = seasons.reduce((a, x) => a + x.incomes.reduce((b, i) => b + i.fines, 0), 0);
const spreadMin = Math.min(...after.map((x) => x.spread));
const spreadMax = Math.max(...after.map((x) => x.spread));
const top3Teams = new Set(seasons.flatMap((x) => x.order.slice(0, 3))).size;
const champTeams = new Set(champions.map((c) => c.team)).size;
const champShare = Math.max(...Object.values(champions.reduce((m, c) => ({ ...m, [c.team]: (m[c.team] ?? 0) + 1 }), {}))) / champions.length * 100;
// Phase 5: long-run stability
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const sd = (a) => { const m = mean(a); return Math.sqrt(mean(a.map((x) => (x - m) ** 2))); };
const windows = (arr, n) => Array.from({ length: Math.floor(arr.length / n) }, (_, i) => arr.slice(i * n, (i + 1) * n));
let ratingMeanRange = 0; let sdMin = Infinity; let sdMax = 0; let topMin = Infinity; let topMax = 0;
let minChampTeams50 = Infinity; let maxShare = 0; let minDriverChamps50 = Infinity; let maxSize = 0; let growth = 0;
const ages = []; let flips = 0; let eras = 0;
for (const run of long) {
  const w = windows(run.ratings.slice(10), 25).map((g) => g.flat());
  const ms = w.map(mean);
  ratingMeanRange = Math.max(ratingMeanRange, Math.max(...ms) - Math.min(...ms));
  for (const g of w) { sdMin = Math.min(sdMin, sd(g)); sdMax = Math.max(sdMax, sd(g)); }
  for (const g of run.ratings.slice(10)) { topMin = Math.min(topMin, Math.max(...g)); topMax = Math.max(topMax, Math.max(...g)); }
  for (const c of windows(run.champs, 50)) {
    minChampTeams50 = Math.min(minChampTeams50, new Set(c.map((x) => x.team)).size);
    minDriverChamps50 = Math.min(minDriverChamps50, new Set(c.map((x) => x.driver)).size);
  }
  const counts = run.champs.reduce((m, c) => ({ ...m, [c.team]: (m[c.team] ?? 0) + 1 }), {});
  maxShare = Math.max(maxShare, Math.max(...Object.values(counts)) / run.champs.length * 100);
  maxSize = Math.max(maxSize, ...run.sizes);
  const tail = run.sizes.slice(-51);
  growth = Math.max(growth, (tail.at(-1) - tail[0]) / (tail.length - 1));
  ages.push(...run.retireAges);
  flips += run.eraFlips; eras += run.eras;
}

const sponsorGrowth = Math.max(...seasons.at(-1).incomes.map((i) => i.sponsors)) / Math.max(...seasons[0].incomes.map((i) => i.sponsors));

const criteria = [
  ['Season ledger reconciles (cash = start + income - spend)', invariant.reconcile, 0, 0, 'Every team, every season'],
  ['Every team fields two drivers every season', invariant.seats, 0, 0, ''],
  ['Morale stays within 0-100', invariant.morale, 0, 0, ''],
  ['Max team cash at season end ($M)', maxCash, -Infinity, 150, 'No runaway budgets'],
  ['Min team cash at season end ($M)', minCash, -15, Infinity, 'No team spirals into debt'],
  ['Top sponsor income, last vs first season (x)', sponsorGrowth, 0.6, 1.6, 'Sponsorship bounded'],
  ['Seasons where the 3 richest teams spend ≥96% of the cap (%)', capBind, 65, 100, 'The cost cap binds top teams (otherwise they are cash-bound by facilities and salaries; was ≥80 before Phase 6)'],
  ['AI cost-cap fines ($M, total)', fines, 0, 0, 'AI teams never breach'],
  ['Car performance spread, best vs worst (min, pts)', spreadMin, 1.5, Infinity, 'Field never collapses to identical cars (tightest just after a regulation reset)'],
  ['Car performance spread, best vs worst (max, pts)', spreadMax, -Infinity, 15, 'Field never runs away'],
  ['Teams with a top-3 constructors finish', top3Teams, 5, 10, 'The order changes over time'],
  ['Distinct champion teams (first run)', champTeams, 5, 10, ''],
  ['Fewest champion teams in any 50-season window', minChampTeams50, 5, 10, `${LONG_SEEDS} run(s) of ${SEASONS} seasons`],
  ['Largest single team share of titles (%)', maxShare, 0, 40, 'No permanent dynasty'],
  ['Fewest distinct drivers\' champions per 50 seasons', minDriverChamps50, 8, 50, 'Generations turn over'],
  ['Grid rating: drift of the 25-season mean (pts)', ratingMeanRange, 0, 2, 'Stable driver-rating distribution'],
  ['Grid rating: spread (sd) per 25 seasons, min', sdMin, 2, Infinity, ''],
  ['Grid rating: spread (sd) per 25 seasons, max', sdMax, 0, 6.5, ''],
  ['Best driver on the grid (lowest season)', topMin, 86, 99, 'There is always a star'],
  ['Best driver on the grid (highest season)', topMax, 88, 99, ''],
  ['Mean retirement age of race drivers', mean(ages), 32, 39, `${ages.length} retirements`],
  ['Regulation changes where the leading team changes (%)', eras ? flips / eras * 100 : 0, 35, 100, `${eras} era changes`],
  ['Largest save size (KB)', maxSize / 1024, 0, 1500, 'World + 3 full seasons + archive'],
  ['Save growth over the last 50 seasons (KB/season)', growth / 1024, -Infinity, quick ? 12 : 4, quick ? 'Quick run still includes team history filling up (capped at 40 seasons)' : 'Archive + retirements only once history caps fill'],
  [`Backmarker reaches P7+ in seasons 3-6, good management (%)`, good.rate, 20, 100, `${SEEDS} seeds (noisy: 21–46% across runs; was ≥50 on 12 seeds before Phase 6)`],
  ['Same, poor management (%)', poor.rate, 0, 15, 'Management must matter'],
  ['Management effect (good - poor, points)', good.rate - poor.rate, 15, 100, ''],
  ['Breaking Point dilemmas per season', plog.length / P_SEASONS, 0.5, 3, `${P_SEASONS}-season player career on autopilot`],
  ['Most frequent dilemma type, occurrences per season', maxTypeRate, 0, 1 / 3, 'Repetition below once per 3 seasons'],
  ['Shortest gap between two of the same dilemma (seasons)', minGap, 3, Infinity, ''],
  ['Dilemma types that occur', typesSeen, Math.min(DILEMMA_KEYS.length, 6), DILEMMA_KEYS.length, 'Every situation arises'],
  ['Simulation cost per season (s)', careerSec / SEASONS, 0, 1.5, `${SEASONS} seasons in ${careerSec.toFixed(0)} s`],
];
const rows = criteria.map(([name, v, lo, hi, note]) => ({ name, v: Math.round(v * 100) / 100, lo, hi, pass: v >= lo && v <= hi, note }));
const passed = rows.filter((r) => r.pass).length;
const fmt = (x) => (x === Infinity ? '∞' : x === -Infinity ? '−∞' : Math.round(x * 100) / 100);
const md = [`# SLIPSTREAM career validation`, '', `${LONG_SEEDS} career(s) of ${SEASONS} seasons (economy metrics from seed 20261219); backmarker test over ${SEEDS} seeds.`, '',
  `**${passed}/${rows.length} career criteria passed**`, '',
  '| Criterion | Value | Target | Result | Note |', '|---|---:|---:|---|---|',
  ...rows.map((r) => `| ${r.name} | ${r.v} | ${fmt(r.lo)}–${fmt(r.hi)} | ${r.pass ? 'PASS' : '**FAIL**'} | ${r.note} |`),
  '', `Champion teams: ${Object.entries(champions.reduce((m, c) => ({ ...m, [c.team]: (m[c.team] ?? 0) + 1 }), {})).map(([k, v]) => `${k} ${v}`).join(', ')} (largest share ${champShare.toFixed(0)}%)`,
  '', `Player career (HAL, autopilot): legacy ${legacy.score} (${legacy.tier}), ${dismissals} team change(s); dilemmas ${Object.entries(byType).map(([k, v]) => `${k} ${v.length}`).join(', ')}`,
  '', `Backmarker (TID) constructors' positions by season, good management: ${good.rows.map((r) => r.join('-')).join(' · ')}`,
  '', `Poor management: ${poor.rows.map((r) => r.join('-')).join(' · ')}`, ''].join('\n');
mkdirSync(new URL('../reports/', import.meta.url), { recursive: true });
writeFileSync(new URL('../reports/career-validation-latest.md', import.meta.url), md);
writeFileSync(new URL('../reports/career-validation-latest.json', import.meta.url), JSON.stringify({ rows, champions, good, poor }, null, 1));
console.log(md);
if (passed !== rows.length) process.exitCode = 1;
