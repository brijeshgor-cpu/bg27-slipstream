// Converts car/driver/circuit attributes into lap-time deltas (seconds).
// One place for every pace coefficient keeps calibration auditable.

import { COMPOUNDS } from './regulations.js';

export const K = Object.freeze({
  carSecPerPoint: 0.068,     // per car-score point, scaled to a 90s lap
  driverSecPerPoint: 0.022,  // per driver-rating point, scaled to a 90s lap
  confidenceSec: 0.10,       // +/- from confidence at the extremes
  modePace: { push: -0.28, balanced: 0, conserve: 0.38 },
  modeWear: { push: 1.30, balanced: 1.0, conserve: 0.72 },
  modeRisk: { push: 1.35, balanced: 1.0, conserve: 0.75 },
  modeReliability: { push: 1.30, balanced: 1.0, conserve: 0.70 },
  dirtyAirSec: 0.30,
  lap1Extra: 2.2,
  raceTrim: 1.3,            // race engine modes / tyre temps vs qualifying trim (s per 90s lap)
  scFactor: 1.42,
  raceFormSd: 0.2,  // s/lap, race-only pace deviation from qualifying form
  scCrashMul: 0.7,  // P(SC | crash) = circuit scBias x this
  vscFactor: 1.33,
  catchUpFactor: 1.12,
});

/** Car performance at a given circuit (0-100 scale, higher is faster). */
export function carCircuitScore(car, circuit) {
  const p = circuit.profile;
  const hs = 0.6 * car.downforce + 0.4 * car.aero;
  const ls = 0.55 * car.mechGrip + 0.45 * car.downforce;
  const st = 0.6 * car.power + 0.4 * car.topSpeed;
  const br = 0.7 * car.braking + 0.3 * car.mechGrip;
  return p.hs * hs + p.ls * ls + p.st * st + p.br * br;
}

export function scale(circuit) {
  return circuit.baseLap / 90;
}

export function carDelta(car, circuit) {
  return (100 - carCircuitScore(car, circuit)) * K.carSecPerPoint * scale(circuit);
}

export function driverDelta(driver, circuit, quali = false) {
  const rating = quali ? driver.quali : driver.pace;
  const conf = ((driver.confidence ?? 70) - 70) / 30; // ~ -1..+1
  return (100 - rating) * K.driverSecPerPoint * scale(circuit) - conf * K.confidenceSec;
}

/** Lap-time sigma (s) from driver consistency. */
export function lapSigma(driver, circuit) {
  return (0.14 + (100 - driver.consistency) * 0.0055) * scale(circuit);
}

/** Wear-rate multiplier for a car/driver at a circuit (1.0 = nominal). */
export function wearRate(car, driver, circuit, trackTemp) {
  const temp = 1 + (trackTemp - 38) * 0.012;
  const carF = 1.25 - car.tyreMgmt * 0.005;       // 90 -> 0.80, 75 -> 0.875
  const drvF = 1.22 - driver.tyreMgmt * 0.0045;   // 90 -> 0.815
  return circuit.deg * Math.max(0.6, temp) * (carF / 0.82) * (drvF / 0.83);
}

/** Time loss (s) from tyre wear. wear = accumulated effective laps. */
export function tyreLoss(compoundId, wear, circuit) {
  const c = COMPOUNDS[compoundId];
  const life = c.life;
  let loss = c.deg * wear * (circuit.baseLap / 90);
  if (wear > life) {
    const over = wear - life;
    loss += 0.045 * over * over;
  }
  return loss;
}

/**
 * Extra lap time from track wetness w (0..1) on a compound, scaled by wet skill.
 * Crossovers: slick -> inter at w~0.2, inter -> wet at w~0.75.
 */
export function wetPenalty(compoundId, w, driverWet = 80) {
  const base = w * 7.5;
  let mismatch;
  if (compoundId === 'I') mismatch = 0.4 + Math.max(0, 0.35 - w) * 10 + Math.max(0, w - 0.72) * 14;
  else if (compoundId === 'W') mismatch = 1.6 + Math.max(0, 0.68 - w) * 10;
  else mismatch = Math.max(0, w - 0.08) * 24;
  const skill = 1.15 - driverWet * 0.003; // 95 -> 0.865, 70 -> 0.94
  return (base + mismatch) * (w > 0.02 ? skill : 1);
}

/** Best compound for a given wetness, ignoring wear. */
export function bestCompoundForWetness(w) {
  const opts = ['M', 'I', 'W'];
  let best = 'M';
  let bestT = Infinity;
  for (const id of opts) {
    const t = wetPenalty(id, w, 80) + (id === 'M' ? 0.5 : 0);
    if (t < bestT) { bestT = t; best = id; }
  }
  return best === 'M' ? 'dry' : best;
}
