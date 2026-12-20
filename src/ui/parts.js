// When development parts reach the car: the round a project will be fitted after, and the parts
// that arrived after the last race (shown on Home and on the Factory car ratings).
import { state, calendar, ROUNDS } from './store.js';

/** The next race still to run: { season, round }. */
function nextRace(c = state.career) {
  return c.phase === 'offseason' ? { season: c.season + 1, round: 1 } : { season: c.season, round: c.round };
}

/** The race a project is fitted after, and the first race it is used at (ready). */
export function fittedAfter(p, c = state.career) {
  const n = nextRace(c);
  let round = n.round + p.roundsLeft - 1;
  let season = n.season;
  while (round > ROUNDS) { round -= ROUNDS; season += 1; }
  const circ = calendar()[(round - 1) % calendar().length];
  let rRound = round + 1, rSeason = season;
  if (rRound > ROUNDS) { rRound = 1; rSeason += 1; }
  const rCirc = calendar()[(rRound - 1) % calendar().length];
  return { season, round, name: circ?.name ?? '', ready: { season: rSeason, round: rRound, name: rCirc?.name ?? '' } };
}

/** Projects delivered after the most recent race (empty before the first race of a season). */
export function freshParts(ts, c = state.career) {
  const last = c.phase === 'offseason' ? ROUNDS : c.round - 1;
  if (last < 1) return [];
  return (ts.devLog ?? []).filter((e) => e.season === c.season && e.round === last);
}

/** Sum of the gains from a list of delivered projects, per attribute. */
export function partsTotals(entries) {
  const out = {};
  for (const e of entries) for (const [k, v] of Object.entries(e.gains)) out[k] = (out[k] ?? 0) + v;
  return out;
}
