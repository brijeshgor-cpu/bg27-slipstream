// Strategy Replay: counterfactual races on the same seeds.
//
// The RNG is counter-based (every draw is keyed by purpose, car and lap), so re-running a race
// with the same seed and the same commands reproduces it exactly, and changing one driver's
// strategy changes only what that change causes: other cars' luck (mistakes, failures, lap
// noise, weather) is the same draw in both runs. Differences elsewhere in the field come only
// from interactions (traffic, battles, safety-car timing relative to a stop).
//
// One replay answers "what would have happened this time". To separate the decision from this
// race's luck, both plans are also compared over alternative race seeds (same weekend: grid,
// weather and car form) with the engineers making every call.
import { RaceEngine } from './race.js';
import { applyCommands } from './replay.js';
import { deriveSeed } from './rng.js';

export function runToEnd(cfg, commands = []) {
  const engine = new RaceEngine(cfg);
  while (!engine.finished) {
    applyCommands(engine, commands, engine.lap);
    engine.step();
  }
  return engine.result;
}

const planOf = (o) => ({ seq: o.seq, startCompound: o.startCompound ?? o.seq[0], stops: o.stops.map((x) => ({ ...x })) });

export function withStrategy(cfg, driverId, strategy) {
  return { ...cfg, options: { ...cfg.options, strategies: { ...(cfg.options?.strategies ?? {}), [driverId]: planOf(strategy) } } };
}

/** The driver's own in-race calls belong to the old plan; team orders stay. */
export function dropDriverCommands(commands, driverId) {
  return commands
    .map((c) => (c.driverId !== driverId ? c : (c.cmd.teamOrder !== undefined ? { ...c, cmd: { teamOrder: c.cmd.teamOrder } } : null)))
    .filter(Boolean);
}

const rowOf = (res, id) => res.rows.find((r) => r.id === id);
const score = (r) => (r?.pos ?? 25);
/** Finishing positions of everyone else that differ between two results. */
export function fieldChanges(a, b, exceptId) {
  return a.rows.filter((r) => r.id !== exceptId && (rowOf(b, r.id)?.pos ?? null) !== r.pos).length;
}

/**
 * cfg/commands: the race as run. driverId: whose plan changes. alternative: a strategy option.
 * samples: alternative seeds for the luck check (0 to skip).
 */
export function strategyReplay({ cfg, commands = [], driverId, alternative, samples = 12, stored = null }) {
  const actual = runToEnd(cfg, commands);
  const exact = stored ? stored.rows.every((r) => rowOf(actual, r.id)?.pos === r.pos) : true;
  const altRes = runToEnd(withStrategy(cfg, driverId, alternative), dropDriverCommands(commands, driverId));
  const a = rowOf(actual, driverId);
  const b = rowOf(altRes, driverId);
  const chosen = cfg.options?.strategies?.[driverId];
  const luck = { samples, chosen: [], alternative: [] };
  for (let k = 0; k < samples && chosen; k++) {
    const seed = deriveSeed(cfg.seed, 7000 + k);
    const base = { ...cfg, seed, options: { ...cfg.options, autoEngineer: true } };
    luck.chosen.push(score(rowOf(runToEnd(withStrategy(base, driverId, chosen)), driverId)));
    luck.alternative.push(score(rowOf(runToEnd(withStrategy(base, driverId, alternative)), driverId)));
  }
  const avg = (x) => (x.length ? x.reduce((s, v) => s + v, 0) / x.length : null);
  return {
    exact,
    actual: { pos: a?.pos ?? null, status: a?.status, time: a?.time ?? null, points: a?.points ?? 0, stints: a?.stints },
    alternative: { pos: b?.pos ?? null, status: b?.status, time: b?.time ?? null, points: b?.points ?? 0, stints: b?.stints },
    timeDelta: a?.time != null && b?.time != null && !a.lapsDown && !b.lapsDown ? b.time - a.time : null,
    fieldChanged: fieldChanges(actual, altRes, driverId),
    luck: {
      samples,
      chosenAvg: avg(luck.chosen),
      alternativeAvg: avg(luck.alternative),
      alternativeBetter: luck.chosen.filter((v, i) => luck.alternative[i] < v).length,
      same: luck.chosen.filter((v, i) => luck.alternative[i] === v).length,
    },
  };
}
