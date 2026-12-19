// Headless validation harness: runs thousands of weekends and many seasons, measures
// outcome distributions, and checks them against acceptance bands derived from public
// aggregate statistics of modern-era Grand Prix racing (approximate, see docs/DESIGN.md).
//
// Usage: node tools/validate.js [--races N] [--seasons N] [--seed S] [--json]

import { writeFileSync, mkdirSync } from 'node:fs';
import { runWeekend, runSeason, buildEntries, defaultWorld } from '../src/sim/weekend.js';
import { deriveSeed } from '../src/sim/rng.js';

const argv = process.argv.slice(2);
const arg = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? Number(argv[i + 1]) : d; };
const N_RACES = arg('--races', 2400);
const N_SEASONS = arg('--seasons', 40);
const BASE = arg('--seed', 20261219);

const world = defaultWorld();
const entries = buildEntries(world.teams, world.drivers);
const circuits = world.circuits;

const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : NaN);
const median = (a) => { if (!a.length) return NaN; const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const pct = (n, d) => (d ? n / d : NaN);
function spearman(xs, ys) {
  const rank = (a) => { const idx = a.map((v, i) => [v, i]).sort((p, q) => p[0] - q[0]); const r = new Array(a.length); idx.forEach(([, i], k) => { r[i] = k + 1; }); return r; };
  const rx = rank(xs), ry = rank(ys); const n = xs.length;
  let d2 = 0; for (let i = 0; i < n; i++) d2 += (rx[i] - ry[i]) ** 2;
  return 1 - (6 * d2) / (n * (n * n - 1));
}
function pearson(xs, ys) {
  const mx = mean(xs), my = mean(ys);
  let a = 0, b = 0, c = 0;
  for (let i = 0; i < xs.length; i++) { a += (xs[i] - mx) * (ys[i] - my); b += (xs[i] - mx) ** 2; c += (ys[i] - my) ** 2; }
  return a / Math.sqrt(b * c);
}

// ---------------------------------------------------------------------------------------
const t0 = performance.now();
const M = {
  qualiSpreadPct: [], tmQualiGap: [], poleWins: 0, frontRowWins: 0, top3Wins: 0, outsideTop10Wins: 0,
  spearman: [], overtakes: [], ovtByCircuit: new Map(), stopsDry: [], stopsByCircuit: new Map(),
  scRaces: 0, vscRaces: 0, redRaces: 0, dnfs: [], mechDnfs: [], accDnfs: [], margins: [],
  lapped: [], wetRaces: 0, wetWeatherStops: [], invariants: 0, raceMs: [], raceMinutes: [],
  posByTeamCircuit: new Map(), h2h: new Map(), finishers: [], penalties: [], fastestGapToPole: [],
  oneStopShare: [], races: 0, weatherSync: [], unlapRaces: 0, scWithLapped: 0, blueLoss: [],
};
const teamOf = Object.fromEntries(world.drivers.map((d) => [d.id, d.teamId]));

for (let r = 0; r < N_RACES; r++) {
  const circuit = circuits[r % circuits.length];
  const seed = deriveSeed(BASE, r);
  const rs = performance.now();
  const wk = runWeekend({ seed, circuit, entries, regs: world.regs, options: { check: true } });
  M.raceMs.push(performance.now() - rs);
  M.races++;
  const { quali, race } = wk;
  const st = race.stats;

  // Qualifying (dry sessions only for pace metrics)
  if (!wk.qualiWetness) {
    const q1 = quali.segments[0].times.filter((x) => x.time).map((x) => x.time);
    if (q1.length >= 18) M.qualiSpreadPct.push((Math.max(...q1) - Math.min(...q1)) / Math.min(...q1) * 100);
    const byTeam = new Map();
    for (const x of quali.segments[0].times) if (x.time) { const tm = teamOf[x.id]; if (!byTeam.has(tm)) byTeam.set(tm, []); byTeam.get(tm).push(x.time); }
    for (const v of byTeam.values()) if (v.length === 2) M.tmQualiGap.push(Math.abs(v[0] - v[1]));
  }

  // Race
  const win = race.rows[0];
  if (win.grid === 1) M.poleWins++;
  if (win.grid <= 2) M.frontRowWins++;
  if (win.grid <= 3) M.top3Wins++;
  if (win.grid > 10) M.outsideTop10Wins++;
  const fin = race.rows.filter((x) => x.status === 'finished');
  M.finishers.push(fin.length);
  if (fin.length > 5) M.spearman.push(spearman(fin.map((x) => x.grid), fin.map((x) => x.pos)));
  M.overtakes.push(st.overtakes);
  if (!M.ovtByCircuit.has(circuit.id)) M.ovtByCircuit.set(circuit.id, []);
  M.ovtByCircuit.get(circuit.id).push(st.overtakes);
  const wet = st.maxWetness > 0.15 || wk.weather.events.length > 0 && st.weatherStops > 0;
  if (wet) {
    M.wetRaces++; M.wetWeatherStops.push(st.weatherStops);
    // Synchronisation: share of weather stops made on the single busiest lap (±0).
    if (st.weatherStopLaps.length >= 6) {
      const by = st.weatherStopLaps.reduce((m, l) => ({ ...m, [l]: (m[l] ?? 0) + 1 }), {});
      M.weatherSync.push(Math.max(...Object.values(by)) / st.weatherStopLaps.length);
    }
  }
  else {
    const s = mean(fin.map((x) => x.stops));
    M.stopsDry.push(s);
    if (!M.stopsByCircuit.has(circuit.id)) M.stopsByCircuit.set(circuit.id, []);
    M.stopsByCircuit.get(circuit.id).push(s);
    M.oneStopShare.push(pct(fin.filter((x) => x.stops === 1).length, fin.length));
  }
  if (st.unlapped > 0) M.unlapRaces++;
  if (st.sc > 0 && race.stats.lapped + st.unlapped > 0) M.scWithLapped++;
  if (race.stats.lapped > 0) M.blueLoss.push(st.blueFlagLoss / race.stats.lapped);
  if (st.sc > 0) M.scRaces++;
  if (st.vsc > 0) M.vscRaces++;
  if (st.redFlags > 0) M.redRaces++;
  const d = race.rows.filter((x) => x.status === 'dnf');
  M.dnfs.push(d.length);
  M.mechDnfs.push(d.filter((x) => x.reason === 'mechanical').length);
  M.accDnfs.push(d.filter((x) => x.reason !== 'mechanical').length);
  if (st.winMargin != null) M.margins.push(st.winMargin);
  M.lapped.push(st.lapped);
  M.penalties.push(st.penalties);
  M.invariants += st.invariantViolations;
  M.raceMinutes.push(race.raceTime / 60);
  const pole = quali.times[0].time;
  if (race.fastest && pole && !wet && !wk.qualiWetness) M.fastestGapToPole.push((race.fastest.time - pole) / pole * 100);

  for (const row of race.rows) {
    const key = `${row.teamId}|${circuit.id}`;
    if (!M.posByTeamCircuit.has(key)) M.posByTeamCircuit.set(key, []);
    M.posByTeamCircuit.get(key).push(row.status === 'finished' ? row.pos : 21);
  }
  // teammate head-to-head (both finished)
  const byTeam = new Map();
  for (const row of fin) { if (!byTeam.has(row.teamId)) byTeam.set(row.teamId, []); byTeam.get(row.teamId).push(row); }
  for (const [tm, rows] of byTeam) if (rows.length === 2) {
    if (!M.h2h.has(tm)) M.h2h.set(tm, new Map());
    const h = M.h2h.get(tm); const w = rows[0].id; h.set(w, (h.get(w) ?? 0) + 1);
  }
}
const raceWall = performance.now() - t0;

// Determinism
const det = (() => {
  const a = runWeekend({ seed: 777, circuit: circuits[3], entries, regs: world.regs });
  const b = runWeekend({ seed: 777, circuit: circuits[3], entries, regs: world.regs });
  const c = runWeekend({ seed: 778, circuit: circuits[3], entries, regs: world.regs });
  const ja = JSON.stringify(a.race.rows), jb = JSON.stringify(b.race.rows), jc = JSON.stringify(c.race.rows);
  return { same: ja === jb && JSON.stringify(a.events) === JSON.stringify(b.events), differs: ja !== jc };
})();

// Seasons
const S = { titleTeams: new Map(), distinctWinners: [], titleMargins: [], topTwoCarTitles: 0, champs: new Map(), titleDecidedFinalRound: 0 };
const ts = performance.now();
for (let s = 0; s < N_SEASONS; s++) {
  const res = runSeason({ seed: deriveSeed(BASE + 1, s), world });
  const [champ, pts] = res.drivers[0];
  const tm = teamOf[champ];
  S.titleTeams.set(tm, (S.titleTeams.get(tm) ?? 0) + 1);
  S.champs.set(champ, (S.champs.get(champ) ?? 0) + 1);
  if (tm === 'VAL' || tm === 'AUR') S.topTwoCarTitles++;
  S.distinctWinners.push(res.wins.size);
  S.titleMargins.push(pts - res.drivers[1][1]);
  if (pts - res.drivers[1][1] <= 25) S.titleDecidedFinalRound++;
}
const seasonWall = performance.now() - ts;

// Circuit-specific car performance: AUR (low drag) relative to VAL/MER (downforce)
const avgPos = (team, ids) => mean(ids.flatMap((id) => M.posByTeamCircuit.get(`${team}|${id}`) ?? []));
const fastTracks = ['PAR', 'NEO', 'CAP'];
const twistyTracks = ['AZU', 'DNB', 'LCN'];
const swing = (avgPos('AUR', twistyTracks) - avgPos('VAL', twistyTracks)) - (avgPos('AUR', fastTracks) - avgPos('VAL', fastTracks));

// Overtaking by circuit difficulty
const ovtRows = circuits.map((c) => ({ id: c.id, diff: c.overtaking, ovt: mean(M.ovtByCircuit.get(c.id) ?? []) }));
const ovtCorr = pearson(ovtRows.map((x) => x.diff), ovtRows.map((x) => x.ovt));
const easiest = [...ovtRows].sort((a, b) => a.diff - b.diff).slice(0, 4);
const hardest = [...ovtRows].sort((a, b) => b.diff - a.diff).slice(0, 4);
const stopRows = circuits.map((c) => ({ id: c.id, deg: c.deg * c.laps * c.baseLap / 90, stops: mean(M.stopsByCircuit.get(c.id) ?? []) })).filter((x) => Number.isFinite(x.stops));
const degStopCorr = pearson(stopRows.map((x) => x.deg), stopRows.map((x) => x.stops));

// Teammate head-to-head: stronger driver's share
const h2hShares = [];
for (const [tm, h] of M.h2h) { const v = [...h.values()]; const tot = v.reduce((a, b) => a + b, 0); h2hShares.push({ team: tm, share: Math.max(...v) / tot, leader: [...h.entries()].sort((a, b) => b[1] - a[1])[0][0] }); }

// ---------------------------------------------------------------------------------------
// Acceptance criteria
const n = M.races;
const C = [
  ['Determinism: identical seed → identical race', det.same ? 1 : 0, 1, 1, 'Must be exact'],
  ['Different seed → different race', det.differs ? 1 : 0, 1, 1, ''],
  ['Gap/order invariant violations', M.invariants, 0, 0, 'Order must equal cumulative time order every lap'],
  ['Q1 spread, fastest→slowest (% of lap)', median(M.qualiSpreadPct), 0.9, 2.6, 'Modern era typically ~1.2–2.0%'],
  ['Teammate quali gap, median (s)', median(M.tmQualiGap), 0.10, 0.40, 'Typically ~0.15–0.30s'],
  ['Pole sitter wins (%)', pct(M.poleWins, n) * 100, 35, 60, 'Hybrid/ground-effect eras ~40–55%'],
  ['Winner from front row (%)', pct(M.frontRowWins, n) * 100, 55, 85, ''],
  ['Winner from top 3 (%)', pct(M.top3Wins, n) * 100, 70, 93, ''],
  ['Winner from outside top 10 (%)', pct(M.outsideTop10Wins, n) * 100, 0, 3, 'Rare; mostly chaotic/wet races'],
  ['Grid vs finish Spearman (finishers)', median(M.spearman), 0.55, 0.88, ''],
  ['On-track overtakes per race (excl. lap 1)', mean(M.overtakes), 15, 55, 'Era averages ~25–45'],
  ['Overtakes vs circuit difficulty (Pearson)', ovtCorr, -1, -0.6, 'Harder circuits must produce fewer passes'],
  ['Easiest/hardest circuit overtake ratio', mean(easiest.map((x) => x.ovt)) / Math.max(0.5, mean(hardest.map((x) => x.ovt))), 3, 100, ''],
  ['Pit stops per finisher (dry races)', mean(M.stopsDry), 1.1, 2.1, 'Typically ~1.3–1.8'],
  ['Stops vs race tyre-wear load (Pearson)', degStopCorr, 0.45, 1, 'Wear load = deg × race distance; traffic cost lowers stops at tight tracks'],
  ['Races with ≥1 safety car (%)', pct(M.scRaces, n) * 100, 30, 60, '~40–50% across a modern calendar'],
  ['Races with ≥1 VSC (%)', pct(M.vscRaces, n) * 100, 15, 45, ''],
  ['Races with a red flag (%)', pct(M.redRaces, n) * 100, 2, 12, ''],
  ['Retirements per race', mean(M.dnfs), 1.2, 3.5, '~1.5–3 in recent seasons'],
  ['Mechanical retirements per race', mean(M.mechDnfs), 0.3, 1.4, ''],
  ['Winning margin, median (s)', median(M.margins), 2, 12, ''],
  ['Lapped finishers per race', mean(M.lapped), 1, 10, ''],
  ['Race duration, mean (min)', mean(M.raceMinutes), 80, 115, 'Approx. 1h20–1h50 incl. SCs'],
  ['Race fastest lap vs pole (% slower)', median(M.fastestGapToPole), 1.0, 4.0, 'Race laps carry fuel & race modes'],
  ['Wet races (%)', pct(M.wetRaces, n) * 100, 5, 20, 'Calendar-weighted rain chance'],
  ['Weather-related stops per wet race', mean(M.wetWeatherStops), 5, 60, 'Teams must react to rain'],
  ['Weather stops on the busiest lap (% of the race\'s weather stops, median)', median(M.weatherSync) * 100, 10, 40, 'Teams must not all react on the same lap'],
  ['SC races with lapped cars where cars unlap (%)', pct(M.unlapRaces, M.scWithLapped) * 100, 30, 100, 'Lapped cars are waved past before restarts'],
  ['Blue-flag time lost per lapped finisher (s)', median(M.blueLoss), 1, 30, 'Being lapped costs time'],
  ['Circuit-specific car swing, AUR vs VAL (positions)', swing, 0.8, 10, 'Low-drag car must gain at fast tracks'],
  ['Teammate race H2H, stronger driver share (mean)', mean(h2hShares.map((x) => x.share)), 0.52, 0.85, 'Better driver usually, not always, ahead'],
  ['Distinct winners per season (mean)', mean(S.distinctWinners), 3, 9, ''],
  ['Best car (VAL) title share (%)', pct(S.titleTeams.get('VAL') ?? 0, N_SEASONS) * 100, 40, 95, 'Static cars: favoured, not guaranteed'],
  ['Distinct champion teams across seasons', S.titleTeams.size, 2, 10, 'Upsets must be possible'],
  ['Title margin, median (pts)', median(S.titleMargins), 10, 150, ''],
  ['Race sim time, mean (ms, qualifying+race)', mean(M.raceMs), 0, 25, 'Must support thousands of races'],
];

const rows = C.map(([name, v, lo, hi, note]) => ({ name, value: v, lo, hi, pass: Number.isFinite(v) && v >= lo && v <= hi, note }));
const fmt = (v) => (Number.isInteger(v) ? String(v) : Math.abs(v) >= 100 ? v.toFixed(0) : v.toFixed(2));
const passCount = rows.filter((r) => r.pass).length;

let md = `# SLIPSTREAM simulation validation report\n\n`;
md += `Races: ${n} (${circuits.length} circuits) · Seasons: ${N_SEASONS} × 22 rounds · Base seed: ${BASE}\n`;
md += `Wall time: races ${(raceWall / 1000).toFixed(1)}s, seasons ${(seasonWall / 1000).toFixed(1)}s\n\n`;
md += `**${passCount}/${rows.length} acceptance criteria passed**\n\n`;
md += `| Metric | Value | Target | Result | Note |\n|---|---:|---:|:---:|---|\n`;
for (const r of rows) md += `| ${r.name} | ${fmt(r.value)} | ${fmt(r.lo)}–${fmt(r.hi)} | ${r.pass ? 'PASS' : '**FAIL**'} | ${r.note} |\n`;
md += `\n## Overtakes and stops by circuit\n\n| Circuit | Difficulty | Overtakes/race | Deg | Stops/finisher (dry) |\n|---|---:|---:|---:|---:|\n`;
for (const c of circuits) md += `| ${c.name} | ${c.overtaking.toFixed(2)} | ${mean(M.ovtByCircuit.get(c.id) ?? []).toFixed(1)} | ${c.deg.toFixed(2)} | ${mean(M.stopsByCircuit.get(c.id) ?? []).toFixed(2)} |\n`;
md += `\n## Season outcomes (${N_SEASONS} seasons, static cars)\n\n| Team | Drivers' titles |\n|---|---:|\n`;
for (const [tm, k] of [...S.titleTeams.entries()].sort((a, b) => b[1] - a[1])) md += `| ${tm} | ${k} |\n`;
md += `\n## Teammate head-to-head (race, both finished)\n\n| Team | Leader | Share |\n|---|---|---:|\n`;
for (const h of h2hShares) md += `| ${h.team} | ${h.leader} | ${(h.share * 100).toFixed(0)}% |\n`;

mkdirSync(new URL('../reports/', import.meta.url), { recursive: true });
writeFileSync(new URL('../reports/validation-latest.md', import.meta.url), md);
writeFileSync(new URL('../reports/validation-latest.json', import.meta.url), JSON.stringify({ base: BASE, races: n, seasons: N_SEASONS, criteria: rows }, null, 2));
console.log(md);
process.exitCode = passCount === rows.length ? 0 : 1;
