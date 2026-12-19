// Weekend + season orchestration (headless). Used by the validation harness now and by
// the career layer later.

import { generateWeather } from './weather.js';
import { simulateQualifying } from './qualifying.js';
import { RaceEngine, simulateRace } from './race.js';
import { deriveSeed, rand, gauss, P } from './rng.js';
import { scale } from './performance.js';
import { defaultRegulations } from './regulations.js';
import { TEAMS } from '../data/teams.js';
import { DRIVERS } from '../data/drivers.js';
import { CIRCUITS } from '../data/circuits.js';

export function buildEntries(teams = TEAMS, drivers = DRIVERS) {
  const byId = new Map(teams.map((t) => [t.id, t]));
  return drivers.filter((d) => byId.has(d.teamId)).map((d) => ({ driver: d, team: byId.get(d.teamId) }));
}

export function defaultWorld() {
  return { teams: TEAMS, drivers: DRIVERS, circuits: CIRCUITS, regs: defaultRegulations() };
}

/**
 * Weekend form: how well each car hits its set-up window and how each driver gels with the
 * track this weekend (s per lap). Shared by both cars of a team for the car part. Better
 * engineering staff/facilities will narrow the car spread (hook for Phase 4).
 */
export function weekendForm(seed, circuit, entries) {
  const s = scale(circuit);
  const teamForm = new Map();
  return entries.map((e, i) => {
    if (!teamForm.has(e.team.id)) {
      const spread = 0.17 * (1.25 - (e.team.facilities ?? 80) / 400);
      teamForm.set(e.team.id, gauss(seed, P.AI, 9000 + teamForm.size, 1) * spread * s);
    }
    const drv = gauss(seed, P.AI, 9100 + i, 2) * 0.07 * s;
    return { ...e, form: { car: teamForm.get(e.team.id), driver: drv } };
  });
}

/** Qualifying + race at a circuit. */
export function runWeekend({ seed, circuit, entries: baseEntries, regs, options = {}, weatherOpts = {} }) {
  const entries = options.noForm ? baseEntries : weekendForm(deriveSeed(seed, 4), circuit, baseEntries);
  const weather = generateWeather(deriveSeed(seed, 1), circuit, circuit.laps, weatherOpts);
  // Qualifying conditions: correlated with race-day weather, but not identical.
  const qualiWetness = rand(seed, P.WEATHER, 200) < circuit.rain * 0.7
    ? 0.2 + rand(seed, P.WEATHER, 201) * 0.7 : 0;
  const quali = simulateQualifying({ seed: deriveSeed(seed, 2), circuit, entries, regs, qualiWetness });
  const race = simulateRace({
    seed: deriveSeed(seed, 3), circuit, entries, grid: quali.grid, regs, weather, options,
  });
  return { quali, race: race.result, events: race.events, snapshots: race.snapshots, weather, qualiWetness };
}

export { RaceEngine };

/** Full season with static cars (Phase 1 diagnostics; development arrives in Phase 4). */
export function runSeason({ seed, world = defaultWorld(), calendar, options = {} }) {
  const entries = buildEntries(world.teams, world.drivers);
  const cal = calendar ?? world.circuits.slice(0, 22);
  const dPts = new Map(entries.map((e) => [e.driver.id, 0]));
  const tPts = new Map(world.teams.map((t) => [t.id, 0]));
  const wins = new Map();
  const races = [];
  cal.forEach((circuit, r) => {
    const wk = runWeekend({ seed: deriveSeed(seed, 100 + r), circuit, entries, regs: world.regs, options });
    for (const row of wk.race.rows) {
      dPts.set(row.id, dPts.get(row.id) + row.points);
      tPts.set(row.teamId, tPts.get(row.teamId) + row.points);
      if (row.pos === 1) wins.set(row.id, (wins.get(row.id) ?? 0) + 1);
    }
    races.push(wk);
  });
  const drivers = [...dPts.entries()].sort((a, b) => b[1] - a[1]);
  const teams = [...tPts.entries()].sort((a, b) => b[1] - a[1]);
  return { drivers, teams, wins, races };
}
