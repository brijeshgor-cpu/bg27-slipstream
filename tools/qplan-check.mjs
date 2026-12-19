// Effect sizes of the qualifying plan options (average grid position over many seeds).
// Usage: node tools/qplan-check.mjs [teamId] [n]
import { defaultWorld } from '../src/sim/weekend.js';
import { createWeekend, runQualifying, raceConfig, raceBriefing } from '../src/sim/weekend-session.js';
import { simulateRace } from '../src/sim/race.js';
import { CIRCUITS } from '../src/data/circuits.js';

const world = defaultWorld();
const team = process.argv[2] ?? 'KES';
const N = Number(process.argv[3] ?? 200);
const ids = world.drivers.filter((d) => d.teamId === team).map((d) => d.id);
const PLANS = {
  default: {},
  qualiTrim: { trim: 'quali' }, raceTrim: { trim: 'race' },
  q1Medium: { q1Tyre: 'M' }, oneRun: { runs: 'one' },
  safe: { approach: 'safe' }, allout: { approach: 'allout' },
};
const rows = [];
for (const [name, plan] of Object.entries(PLANS)) {
  let pos = 0, q1out = 0, fresh = 0, raceFin = 0, races = 0;
  for (let i = 0; i < N; i++) {
    const circuit = CIRCUITS[i % CIRCUITS.length];
    const ws = createWeekend({ seed: 1000 + i, circuit, world, playerTeamId: team, format: 'standard' });
    ws.qplan = Object.fromEntries(ids.map((id) => [id, plan]));
    const q = runQualifying(ws, world, circuit, 'gp');
    for (const id of ids) {
      const p = q.times.find((t) => t.id === id).pos;
      pos += p; if (p > 15) q1out++;
      fresh += q.tyres[id].fresh;
    }
    if (i < N * (Number(process.argv[4] ?? 0.25))) {
      raceBriefing(ws, world, circuit, 'gp');
      const { result } = simulateRace(raceConfig(ws, world, circuit, {}, { autoEngineer: true }, 'gp'));
      for (const id of ids) { const r = result.rows.find((x) => x.id === id); raceFin += r?.pos ?? 20; races++; }
    }
  }
  rows.push({ plan: name, avgGrid: (pos / (N * ids.length)).toFixed(2), q1outPct: (q1out / (N * ids.length) * 100).toFixed(1), freshSoft: (fresh / (N * ids.length)).toFixed(2), avgFinish: (raceFin / races).toFixed(2) });
}
console.table(rows);
