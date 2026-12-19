// Knockout qualifying (Q1/Q2/Q3). Each car does a number of flying-lap runs spread
// through each segment. Results emerge from car/driver pace, track evolution, traffic,
// mistakes, track-limits deletions and weather. Nothing is predetermined.

import { rand, gauss, P } from './rng.js';
import { carDelta, driverDelta, lapSigma, wetPenalty, scale } from './performance.js';
import { COMPOUNDS } from './regulations.js';
import { planFor, TRIM, APPROACH, SOFT_SETS } from './quali-plan.js';

const USED_SET_QUALI = 0.3; // s per 90 s lap on a Soft set that has already done a run
const MEDIUM_QUALI = 0.3;   // s per 90 s lap: Medium vs Soft on low fuel over one lap

export function simulateQualifying({ seed, circuit, entries, regs, qualiWetness = 0, softSets = SOFT_SETS.gp }) {
  const segs = regs.qualifying.segments;
  const s = scale(circuit);
  const events = [];
  const totalMin = segs.reduce((a, x) => a + x.minutes, 0) + 2 * 8; // includes breaks
  let clock = 0;
  let active = entries.map((e, i) => ({ i, e, best: Infinity, crashed: false, plan: planFor(e.qplan), softs: 0 }));
  const all = [...active];
  const eliminated = [];
  const segResults = [];
  // Fastest tyre for the conditions, from the dry compound the plan allows in this segment.
  const tyreFor = (dry, w, wet) => [
    { c: dry, pen: (dry === 'M' ? MEDIUM_QUALI : COMPOUNDS[dry].offset) * s + wetPenalty(dry, w, wet) },
    { c: 'I', pen: wetPenalty('I', w, wet) + 0.3 },
    { c: 'W', pen: wetPenalty('W', w, wet) + 0.3 },
  ].reduce((m, x) => (x.pen < m.pen ? x : m));

  segs.forEach((seg, si) => {
    for (const a of active) a.segBest = Infinity;
    for (let run = 0; run < seg.runs; run++) {
      // Most runs happen late in a segment, when the track is fastest.
      const frac = (run + 1) / seg.runs * 0.85 + 0.1;
      const last = run === seg.runs - 1;
      for (const a of active) {
        if (a.crashed) continue;
        // One late run: skip the earlier runs and go out at the end of the segment.
        if (a.plan.runs === 'one' && run < seg.runs - 1) continue;
        const { e } = a;
        const trim = TRIM[a.plan.trim] ?? TRIM.balanced;
        const ap = APPROACH[a.plan.approach] ?? APPROACH.normal;
        const key = si * 10 + run;
        const lateRun = a.plan.runs === 'one' && last && seg.runs > 1;
        const runClock = clock + seg.minutes * Math.min(1, (lateRun ? 1 : frac + rand(seed, P.QUALI, a.i, key, 5) * 0.08));
        const evo = circuit.evo * 0.5 * Math.min(1, runClock / totalMin);
        // Wetness drifts a little within the session.
        const w = Math.max(0, qualiWetness + (rand(seed, P.QUALI, 999, key) - 0.5) * 0.1 * (qualiWetness > 0 ? 1 : 0));
        const tyre = tyreFor(si === 0 && a.plan.q1Tyre === 'M' ? 'M' : 'S', w, e.driver.wet);
        let setPen = 0;
        if (tyre.c === 'S') { if (a.softs >= softSets) setPen = USED_SET_QUALI * s; a.softs++; }
        let lap = circuit.baseLap + carDelta(e.team.car, circuit) + driverDelta(e.driver, circuit, true)
          + (e.form?.car ?? 0) + (e.form?.driver ?? 0)
          - evo + tyre.pen + setPen + (trim.q + ap.q) * s
          + gauss(seed, P.QUALI, a.i, key) * lapSigma(e.driver, circuit) * 0.75 * (1 + w);
        // Traffic on the out-lap / flying lap.
        const pt = 0.10 * (circuit.street ? 1.5 : 1) * (si === 0 ? 1.3 : 1);
        if (rand(seed, P.QUALI_TRAFFIC, a.i, key) < pt * (lateRun ? 0.5 : 1)) lap += (0.1 + rand(seed, P.QUALI_TRAFFIC, a.i, key, 1) * 0.6) * s;
        // Mistakes: aborted lap, slow lap, or crash.
        const pm = 0.05 * Math.max(0.4, 1 + (85 - e.driver.consistency) / 20) * (1 + 3 * w) * circuit.incident * ap.err;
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
        if (rand(seed, P.QUALI_ERR, a.i, key, 3) < 0.03 * circuit.trackLimits * ap.limits) {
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
  // Soft sets left unused are new for the race that follows.
  const tyres = Object.fromEntries(all.map((a) => [a.e.driver.id, { used: a.softs, fresh: Math.max(0, softSets - a.softs) }]));
  return { grid, times, segments: segResults, events, tyres, softSets };
}
