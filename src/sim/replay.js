// Deterministic race resume: rebuild a race in progress from its config and the player's
// commands ({at, driverId, cmd}, `at` = engine lap the command was applied on).
import { RaceEngine } from './race.js';

export function applyCommands(engine, commands, lap) {
  for (const c of commands) if (c.at === lap) engine.command(c.driverId, { ...c.cmd });
}

/** Returns the engine positioned at lap `upto`, plus per-lap {snap, events} for the UI. */
export function replayRace(cfg, commands = [], upto = 0, { collect = true } = {}) {
  const engine = new RaceEngine(cfg);
  const items = collect ? [{ snap: engine.snapshot(), events: engine.events.slice() }] : [];
  while (engine.lap < upto && !engine.finished) {
    const n = engine.events.length;
    applyCommands(engine, commands, engine.lap);
    engine.step();
    if (collect) items.push({ snap: engine.snapshot(), events: engine.events.slice(n) });
  }
  if (!engine.finished) {
    const n = engine.events.length;
    applyCommands(engine, commands, engine.lap);
    if (collect && engine.events.length > n) items[items.length - 1].events.push(...engine.events.slice(n));
  }
  return { engine, items };
}
