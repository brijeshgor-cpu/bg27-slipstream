// Headless career: whole seasons with development, money, staff and the driver market,
// using the same weekend simulation as the app. Used by validation and tests.
import { CIRCUITS, DEFAULT_CALENDAR } from '../data/circuits.js';
import { deriveSeed } from '../sim/rng.js';
import { createWeekend, autoComplete } from '../sim/weekend-session.js';
import { createCareerWorld, worldView } from './world.js';
import { startSeason, afterRound, endSeason, finaliseOffseason } from './manager.js';
import { buildRoundRecord } from './season.js';
import { standings } from './stats.js';

const CAL = DEFAULT_CALENDAR.map((id) => CIRCUITS.find((c) => c.id === id));

export function runCareer({ seed, seasons, playerTeamId = null, autoPlayer = true, onSeason, onRound, playerPolicy, weekendPlayer }) {
  const cw = createCareerWorld(seed, { playerTeamId });
  startSeason(cw, 1);
  const rounds = CAL.length;
  const champions = [];
  for (let season = 1; season <= seasons; season++) {
    const results = [];
    for (let round = 1; round <= rounds; round++) {
      const circuit = CAL[round - 1];
      const world = worldView(cw);
      const ws = createWeekend({ seed: deriveSeed(seed, season * 100 + round), circuit, world, playerTeamId: weekendPlayer ?? playerTeamId ?? world.teams[0].id, round });
      autoComplete(ws, world, circuit);
      const rec = buildRoundRecord(ws, season);
      results.push(rec);
      const ctx = { season, round, rounds, playerTeamId, autoPlayer };
      playerPolicy?.(cw, ctx);
      afterRound(cw, rec, ctx);
      onRound?.(cw, rec, ctx);
    }
    const w = worldView(cw);
    const st = standings(results, season, w.drivers, w.teams);
    endSeason(cw, season, st.teams.map((t) => t.id), Object.fromEntries(st.teams.map((t) => [t.id, t.pts])));
    champions.push({ season, driver: st.drivers[0].id, team: st.teams[0].id });
    onSeason?.(cw, st, season, results);
    finaliseOffseason(cw, { playerTeamId, autoPlayer, rounds });
  }
  return { cw, champions };
}
