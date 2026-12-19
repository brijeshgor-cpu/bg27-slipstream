// Web Worker host for the race engine. The UI never computes race outcomes: it sends
// commands and renders the snapshots this worker returns.
//
// Resume: the engine is deterministic, so a race in progress is saved as its config plus
// the player's commands (with the lap each was applied on). Replaying them reproduces the
// exact same race state, with no need to serialise engine internals.
import { RaceEngine } from './race.js';
import { replayRace } from './replay.js';

let engine = null;

self.onmessage = ({ data }) => {
  try {
    if (data.type === 'init') {
      if (data.replay) {
        const r = replayRace(data.cfg, data.replay.commands, data.replay.upto);
        engine = r.engine;
        self.postMessage({ type: 'batch', items: r.items, result: engine.finished ? engine.result : null });
      } else {
        engine = new RaceEngine(data.cfg);
        self.postMessage({ type: 'snap', snap: engine.snapshot(), events: engine.events.slice(), result: null });
      }
    } else if (data.type === 'step') {
      const events = engine.step();
      self.postMessage({ type: 'snap', snap: engine.snapshot(), events, result: engine.finished ? engine.result : null });
    } else if (data.type === 'command') {
      const n = engine.events.length;
      engine.command(data.driverId, { ...data.cmd }); // command() may consume fields
      // Echo the lap the command was actually applied at, so a saved replay is exact even
      // if a step request was already in flight when the player issued it.
      self.postMessage({ type: 'ack', snap: engine.snapshot(), events: engine.events.slice(n), applied: { at: engine.lap, driverId: data.driverId, cmd: data.cmd } });
    }
  } catch (err) {
    self.postMessage({ type: 'error', message: String(err && err.stack || err) });
  }
};
