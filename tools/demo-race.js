// Print one simulated weekend: qualifying, race classification and key events.
// Usage: node tools/demo-race.js [circuitId] [seed] [--rain]
import { runWeekend, buildEntries, defaultWorld } from '../src/sim/weekend.js';

const args = process.argv.slice(2);
const world = defaultWorld();
const cid = args.find((a) => /^[A-Z]{3}$/.test(a)) ?? 'SAH';
const seed = Number(args.find((a) => /^\d+$/.test(a)) ?? 42);
const circuit = world.circuits.find((c) => c.id === cid);
const entries = buildEntries(world.teams, world.drivers);
const wk = runWeekend({
  seed, circuit, entries, regs: world.regs, options: { check: true, record: true },
  weatherOpts: { forceRain: args.includes('--rain') },
});
const name = Object.fromEntries(world.drivers.map((d) => [d.id, d.name]));
const fmt = (t) => { const m = Math.floor(t / 60); return `${m}:${(t - m * 60).toFixed(3).padStart(6, '0')}`; };

console.log(`\n${circuit.name} — ${circuit.laps} laps — seed ${seed}${wk.qualiWetness ? ` — wet qualifying (${wk.qualiWetness.toFixed(2)})` : ''}`);
console.log('\nQUALIFYING');
for (const q of wk.quali.times) console.log(`${String(q.pos).padStart(2)}  ${name[q.id].padEnd(20)} ${q.teamId}  ${q.time ? fmt(q.time) : '  no time'}`);
console.log('\nRACE');
for (const r of wk.race.rows) {
  const res = r.status === 'dnf' ? `DNF (${r.reason}, lap ${r.laps + 1})` : r.pos === 1 ? fmt(r.time) : r.lapsDown ? `+${r.lapsDown} lap${r.lapsDown > 1 ? 's' : ''}` : `+${r.gap.toFixed(3)}s`;
  const strat = r.stints.map((s) => `${s.compound}${s.to - s.from}`).join('-');
  console.log(`${String(r.pos ?? '-').padStart(2)}  ${name[r.id].padEnd(20)} ${r.teamId}  grid ${String(r.grid).padStart(2)}  ${res.padEnd(24)} ${strat.padEnd(14)} ${r.points ? `${r.points} pts` : ''}`);
}
console.log('\nKEY EVENTS');
for (const e of wk.events.filter((x) => !x.minor && x.type !== 'pit')) console.log(`L${String(e.lap).padStart(2)}  ${e.message}`);
const st = wk.race.stats;
console.log(`\nStats: overtakes ${st.overtakes}, lap-1 gains ${st.lap1Gains}, SC ${st.sc}, VSC ${st.vsc}, red flags ${st.redFlags}, stops ${st.pitStops}, invariant violations ${st.invariantViolations}`);
if (wk.race.fastest) console.log(`Fastest lap: ${name[wk.race.fastest.car]} ${fmt(wk.race.fastest.time)} (lap ${wk.race.fastest.lap})`);
