// Phase 4+ career validation: long headless careers with development, finance, staff and the
// driver market. Usage: node tools/validate-career.js [--quick]
import { writeFileSync, mkdirSync } from 'node:fs';
import { runCareer } from '../src/career/headless.js';
import { carCircuitScore } from '../src/sim/performance.js';
import { CIRCUITS } from '../src/data/circuits.js';
import { defaultRegulations } from '../src/sim/regulations.js';

const quick = process.argv.includes('--quick');
const SEASONS = quick ? 30 : 100;
const SEEDS = quick ? 6 : 12;
const CAP = defaultRegulations().costCap / 1e6;
const perf = (car) => CIRCUITS.reduce((a, c) => a + carCircuitScore(car, c), 0) / CIRCUITS.length;
const t0 = Date.now();

// ---- 1. Long career
const seasons = [];
let invariant = { reconcile: 0, seats: 0, morale: 0 };
const { champions } = runCareer({
  seed: 20261219, seasons: SEASONS,
  onSeason: (cw, st, s) => {
    const cars = cw.teams.map((t) => perf(t.car));
    const incomes = cw.teams.map((t) => {
      const h = t.history.at(-1);
      const inc = Object.values(h.income).reduce((a, b) => a + b, 0);
      const out = Object.values(h.spend).reduce((a, b) => a + b, 0);
      if (h.startCash != null && Math.abs(h.startCash + inc - out - h.cash) > 0.6) invariant.reconcile++;
      return { id: t.id, inc, capSpend: h.capSpend, fines: h.spend.fines, cash: t.cash, sponsors: h.income.sponsors };
    });
    for (const t of cw.teams) if (cw.drivers.filter((d) => d.teamId === t.id).length !== 2) invariant.seats++;
    for (const d of cw.drivers) if (!(d.morale >= 0 && d.morale <= 100)) invariant.morale++;
    seasons.push({ s, order: st.teams.map((t) => t.id), spread: Math.max(...cars) - Math.min(...cars), incomes });
  },
});
const careerSec = (Date.now() - t0) / 1000;

// ---- 2. Backmarker climb: good vs poor management of the last-placed team
function climb(mgmt) {
  let ok = 0;
  const rows = [];
  for (let seed = 1; seed <= SEEDS; seed++) {
    const pos = [];
    runCareer({
      seed: 7000 + seed, seasons: 6, playerTeamId: 'TID', autoPlayer: true,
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
const sponsorGrowth = Math.max(...seasons.at(-1).incomes.map((i) => i.sponsors)) / Math.max(...seasons[0].incomes.map((i) => i.sponsors));

const criteria = [
  ['Season ledger reconciles (cash = start + income - spend)', invariant.reconcile, 0, 0, 'Every team, every season'],
  ['Every team fields two drivers every season', invariant.seats, 0, 0, ''],
  ['Morale stays within 0-100', invariant.morale, 0, 0, ''],
  ['Max team cash at season end ($M)', maxCash, -Infinity, 150, 'No runaway budgets'],
  ['Min team cash at season end ($M)', minCash, -15, Infinity, 'No team spirals into debt'],
  ['Top sponsor income, last vs first season (x)', sponsorGrowth, 0.6, 1.6, 'Sponsorship bounded'],
  ['Seasons where the 3 richest teams spend ≥96% of the cap (%)', capBind, 80, 100, 'The cost cap binds top teams'],
  ['AI cost-cap fines ($M, total)', fines, 0, 0, 'AI teams never breach'],
  ['Car performance spread, best vs worst (min, pts)', spreadMin, 2.5, Infinity, 'Field never collapses to identical cars'],
  ['Car performance spread, best vs worst (max, pts)', spreadMax, -Infinity, 15, 'Field never runs away'],
  ['Teams with a top-3 constructors finish', top3Teams, 5, 10, 'The order changes over time'],
  ['Distinct champion teams', champTeams, 3, 10, 'Phase 5 adds ageing and regulation changes'],
  [`Backmarker reaches P7+ in seasons 3-6, good management (%)`, good.rate, 50, 100, `${SEEDS} seeds`],
  ['Same, poor management (%)', poor.rate, 0, 40, 'Management must matter'],
  ['Management effect (good - poor, points)', good.rate - poor.rate, 25, 100, ''],
  ['Simulation cost per season (s)', careerSec / SEASONS, 0, 1.5, `${SEASONS} seasons in ${careerSec.toFixed(0)} s`],
];
const rows = criteria.map(([name, v, lo, hi, note]) => ({ name, v: Math.round(v * 100) / 100, lo, hi, pass: v >= lo && v <= hi, note }));
const passed = rows.filter((r) => r.pass).length;
const fmt = (x) => (x === Infinity ? '∞' : x === -Infinity ? '−∞' : x);
const md = [`# SLIPSTREAM career validation`, '', `${SEASONS} seasons (seed 20261219); backmarker test over ${SEEDS} seeds.`, '',
  `**${passed}/${rows.length} career criteria passed**`, '',
  '| Criterion | Value | Target | Result | Note |', '|---|---:|---:|---|---|',
  ...rows.map((r) => `| ${r.name} | ${r.v} | ${fmt(r.lo)}–${fmt(r.hi)} | ${r.pass ? 'PASS' : '**FAIL**'} | ${r.note} |`),
  '', `Champion teams: ${Object.entries(champions.reduce((m, c) => ({ ...m, [c.team]: (m[c.team] ?? 0) + 1 }), {})).map(([k, v]) => `${k} ${v}`).join(', ')} (largest share ${champShare.toFixed(0)}%)`,
  '', `Backmarker (TID) constructors' positions by season, good management: ${good.rows.map((r) => r.join('-')).join(' · ')}`,
  '', `Poor management: ${poor.rows.map((r) => r.join('-')).join(' · ')}`, ''].join('\n');
mkdirSync(new URL('../reports/', import.meta.url), { recursive: true });
writeFileSync(new URL('../reports/career-validation-latest.md', import.meta.url), md);
writeFileSync(new URL('../reports/career-validation-latest.json', import.meta.url), JSON.stringify({ rows, champions, good, poor }, null, 1));
console.log(md);
if (passed !== rows.length) process.exitCode = 1;
