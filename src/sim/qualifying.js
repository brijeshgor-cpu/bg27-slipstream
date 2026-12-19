// Knockout qualifying (Q1/Q2/Q3). Each car does a number of flying-lap runs spread
// through each segment. Results emerge from car/driver pace, track evolution, traffic,
// mistakes, track-limits deletions and weather. Nothing is predetermined.

import { rand, gauss, P } from './rng.js';
import { carDelta, driverDelta, lapSigma, wetPenalty, scale } from './performance.js';

export function simulateQualifying({ seed, circuit, entries, regs, qualiWetness = 0 }) {
  const segs = regs.qualifying.segments;
  const s = scale(circuit);
  const events = [];
  const totalMin = segs.reduce((a, x) => a + x.minutes, 0) + 2 * 8; // includes breaks
  let clock = 0;
  let active = entries.map((e, i) => ({ i, e, best: Infinity, crashed: false }));
  const eliminated = [];
  const segResults = [];
  const bestCompoundPen = (w, wet) => Math.min(wetPenalty('S', w, wet), wetPenalty('I', w, wet) + 0.3, wetPenalty('W', w, wet) + 0.3);

  segs.forEach((seg, si) => {
    for (const a of active) a.segBest = Infinity;
    for (let run = 0; run < seg.runs; run++) {
      // Most runs happen late in a segment, when the track is fastest.
      const frac = (run + 1) / seg.runs * 0.85 + 0.1;
      for (const a of active) {
        if (a.crashed) continue;
        const { e } = a;
        const key = si * 10 + run;
        const runClock = clock + seg.minutes * Math.min(1, frac + rand(seed, P.QUALI, a.i, key, 5) * 0.08);
        const evo = circuit.evo * 0.5 * Math.min(1, runClock / totalMin);
        // Wetness drifts a little within the session.
        const w = Math.max(0, qualiWetness + (rand(seed, P.QUALI, 999, key) - 0.5) * 0.1 * (qualiWetness > 0 ? 1 : 0));
        let lap = circuit.baseLap + carDelta(e.team.car, circuit) + driverDelta(e.driver, circuit, true)
          + (e.form?.car ?? 0) + (e.form?.driver ?? 0)
          - evo + bestCompoundPen(w, e.driver.wet)
          + gauss(seed, P.QUALI, a.i, key) * lapSigma(e.driver, circuit) * 0.75 * (1 + w);
        // Traffic on the out-lap / flying lap.
        const pt = 0.10 * (circuit.street ? 1.5 : 1) * (si === 0 ? 1.3 : 1);
        if (rand(seed, P.QUALI_TRAFFIC, a.i, key) < pt) lap += (0.1 + rand(seed, P.QUALI_TRAFFIC, a.i, key, 1) * 0.6) * s;
        // Mistakes: aborted lap, slow lap, or crash.
        const pm = 0.05 * Math.max(0.4, 1 + (85 - e.driver.consistency) / 20) * (1 + 3 * w) * circuit.incident;
        const rm = rand(seed, P.QUALI_ERR, a.i, key);
        if (rm < pm) {
          const k = rand(seed, P.QUALI_ERR, a.i, key, 1);
          if (k < 0.08 * (circuit.street ? 1.8 : 1)) {
            a.crashed = true;
            events.push({ session: seg.name, type: 'crash', car: e.driver.id, message: `${e.driver.name} crashes in ${seg.name}` });
            continue;
          } else if (k < 0.65) {
            events.push({ session: seg.name, type: 'aborted', car: e.driver.id, message: `${e.driver.name} aborts the lap after a mistake`, minor: true });
            continue;
          }
          lap += 0.3 + rand(seed, P.QUALI_ERR, a.i, key, 2) * 1.0;
        }
        // Track limits deletion.
        if (rand(seed, P.QUALI_ERR, a.i, key, 3) < 0.03 * circuit.trackLimits) {
          events.push({ session: seg.name, type: 'deleted', car: e.driver.id, message: `${e.driver.name}'s lap deleted for track limits`, minor: true });
          continue;
        }
        a.segBest = Math.min(a.segBest, lap);
      }
    }
    clock += seg.minutes + 8;
    // Order: best time; no time -> by previous segment best, then entry index.
    const ranked = [...active].sort((x, y) => x.segBest - y.segBest || x.best - y.best || x.i - y.i);
    segResults.push({ name: seg.name, times: ranked.map((a) => ({ id: a.e.driver.id, time: Number.isFinite(a.segBest) ? a.segBest : null })) });
    for (const a of ranked) a.best = Math.min(a.best, a.segBest);
    if (seg.advance != null) {
      const out = ranked.slice(seg.advance);
      eliminated.unshift(...out);
      active = ranked.slice(0, seg.advance);
    } else {
      active = ranked;
    }
  });

  const finalOrder = [...active, ...eliminated];
  const grid = finalOrder.map((a) => a.i);
  const times = finalOrder.map((a, pos) => ({
    pos: pos + 1, id: a.e.driver.id, teamId: a.e.team.id,
    time: Number.isFinite(a.segBest) ? a.segBest : null,
    bestAny: Number.isFinite(a.best) ? a.best : null,
  }));
  return { grid, times, segments: segResults, events };
}
