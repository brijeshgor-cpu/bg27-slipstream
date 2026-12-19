// Strategy Replay variance study: how much of a result is the decision and how much is luck?
// For many weekends, takes one player driver's briefing options and measures:
//  - determinism: re-running the race as raced reproduces it exactly;
//  - decision effect on the same seed: |position change| when only the plan changes;
//  - butterfly effect: how many other cars finish elsewhere because of that change;
//  - luck: spread of the same plan's result across alternative race seeds.
// Usage: node tools/replay-variance.js [--races N]
import { writeFileSync, mkdirSync } from 'node:fs';
import { defaultWorld } from '../src/sim/weekend.js';
import { createWeekend, raceConfig, autoComplete } from '../src/sim/weekend-session.js';
import { runToEnd, withStrategy, fieldChanges } from '../src/sim/counterfactual.js';
import { deriveSeed } from '../src/sim/rng.js';
import { TEAMS } from '../src/data/teams.js';

const argv = process.argv.slice(2);
const N = Number(argv[argv.indexOf('--races') + 1]) || 240;
const SAMPLES = 12;
const world = defaultWorld();
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const sd = (a) => { const m = mean(a); return Math.sqrt(mean(a.map((x) => (x - m) ** 2))); };
const pos = (res, id) => res.rows.find((r) => r.id === id)?.pos ?? 21;

let exact = 0;
const decision = []; const butterfly = []; const luck = []; const planGap = []; const flips = [];
const t0 = Date.now();
for (let r = 0; r < N; r++) {
  const circuit = world.circuits[r % world.circuits.length];
  const team = TEAMS[r % TEAMS.length].id;
  const ws = createWeekend({ seed: deriveSeed(4242, r), circuit, world, playerTeamId: team, round: 1, format: 'standard' });
  autoComplete(ws, world, circuit);
  const b = ws.briefing;
  const d = b.drivers[0];
  const choices = Object.fromEntries(b.drivers.map((x) => [x.driverId, x.options[x.recommended]]));
  const cfg = raceConfig(ws, world, circuit, choices, { autoEngineer: true }, 'gp');
  const base = runToEnd(cfg);
  if (base.rows.every((row, i) => ws.result.rows[i].id === row.id && ws.result.rows[i].pos === row.pos)) exact++;
  const altIdx = d.options.findIndex((_, i) => i !== d.recommended);
  if (altIdx < 0) continue;
  const alt = runToEnd(withStrategy(cfg, d.driverId, d.options[altIdx]));
  decision.push(Math.abs(pos(alt, d.driverId) - pos(base, d.driverId)));
  butterfly.push(fieldChanges(base, alt, d.driverId));
  // Luck: the same (recommended) plan over alternative seeds, and the plan gap on average.
  const a = []; const c = [];
  for (let k = 0; k < SAMPLES; k++) {
    const s = { ...cfg, seed: deriveSeed(cfg.seed, 7000 + k) };
    a.push(pos(runToEnd(s), d.driverId));
    c.push(pos(runToEnd(withStrategy(s, d.driverId, d.options[altIdx])), d.driverId));
  }
  luck.push(sd(a));
  planGap.push(Math.abs(mean(a) - mean(c)));
  // Does the same-seed verdict agree with the average verdict?
  const same = Math.sign(pos(alt, d.driverId) - pos(base, d.driverId));
  const avg = Math.sign(mean(c) - mean(a));
  if (same !== 0 && avg !== 0) flips.push(same !== avg ? 1 : 0);
}
const sec = (Date.now() - t0) / 1000;
const rows = [
  ['Re-run of the race as raced reproduces it exactly (%)', exact / N * 100],
  ['Same seed, different plan: absolute position change of that driver (mean)', mean(decision)],
  ['Same seed, different plan: races where that driver\'s position changes (%)', decision.filter((x) => x > 0).length / decision.length * 100],
  ['Same seed, different plan: other cars finishing elsewhere (mean)', mean(butterfly)],
  ['Luck: sd of the same plan\'s position over 12 alternative seeds (mean)', mean(luck)],
  ['Decision: absolute difference of the two plans\' average positions', mean(planGap)],
  ['Same-seed verdict contradicts the 12-seed verdict (%)', mean(flips) * 100],
];
const md = ['# Strategy Replay: counterfactual variance', '',
  `${N} weekends (all circuits, every team), recommended plan vs the next-best option, ${SAMPLES} alternative seeds each. ${sec.toFixed(0)} s.`, '',
  '| Measure | Value |', '|---|---:|', ...rows.map(([k, v]) => `| ${k} | ${v.toFixed(2)} |`), '',
  'Reading: a single replay shows what a different call would have done *in that race*. Because luck (lap noise, mistakes, failures, safety-car timing) is often larger than the gap between two sensible plans, the 12-seed comparison is what judges the decision; the UI shows both.', ''].join('\n');
mkdirSync(new URL('../reports/', import.meta.url), { recursive: true });
writeFileSync(new URL('../reports/replay-variance.md', import.meta.url), md);
console.log(md);
if (exact !== N) process.exitCode = 1;
