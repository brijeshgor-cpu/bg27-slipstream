// Web Worker host for the race engine. The UI never computes race outcomes: it sends
// commands and renders the snapshots this worker returns.
import { RaceEngine } from './race.js';

let engine = null;

self.onmessage = ({ data }) => {
  try {
    if (data.type === 'init') {
      engine = new RaceEngine(data.cfg);
      self.postMessage({ type: 'snap', snap: engine.snapshot(), events: engine.events.slice(), result: null });
    } else if (data.type === 'step') {
      const events = engine.step();
      self.postMessage({ type: 'snap', snap: engine.snapshot(), events, result: engine.finished ? engine.result : null });
    } else if (data.type === 'command') {
      const n = engine.events.length;
      engine.command(data.driverId, data.cmd);
      self.postMessage({ type: 'ack', snap: engine.snapshot(), events: engine.events.slice(n) });
    }
  } catch (err) {
    self.postMessage({ type: 'error', message: String(err && err.stack || err) });
  }
};
