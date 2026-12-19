// Car development: projects in six areas with cost, duration, uncertain gains and trade-offs.
// Identical rules for every team. Balance comes from visible rules only:
//  - diminishing returns: the closer an attribute is to the technical limit, the less a
//    project finds (headroom);
//  - the sliding aero-testing allowance (better constructors' position -> less wind tunnel);
//  - the cost cap (see finance.js);
//  - season-end normalisation keeps the attribute scale stable (the whole field moves on,
//    so relative gaps are what carry over).
import { gauss, P } from '../sim/rng.js';
import { carCircuitScore } from '../sim/performance.js';
import { staffEffects } from './staff.js';

export const CAR_KEYS = ['downforce', 'aero', 'topSpeed', 'power', 'mechGrip', 'braking', 'tyreMgmt', 'reliability', 'cooling'];

export const AREAS = {
  aero: { label: 'Aerodynamics', blurb: 'More downforce for the corners. Big packages add drag.', gains: { downforce: 1, aero: 0.4 }, trade: { topSpeed: -0.35 }, facility: 'windTunnel', aeroTest: true },
  efficiency: { label: 'Aero efficiency', blurb: 'Less drag for the same grip. Big packages lose a little peak downforce.', gains: { aero: 0.8, topSpeed: 0.6 }, trade: { downforce: -0.25 }, facility: 'windTunnel', aeroTest: true },
  power: { label: 'Power unit', blurb: 'Straight-line performance. Pushing the engine costs reliability.', gains: { power: 1 }, trade: { reliability: -0.45 }, facility: 'factory' },
  chassis: { label: 'Chassis & suspension', blurb: 'Mechanical grip and braking for slow corners and kerbs.', gains: { mechGrip: 0.9, braking: 0.6 }, trade: {}, facility: 'simulator' },
  tyres: { label: 'Tyre management', blurb: 'Gentler on tyres: longer stints, more strategy options.', gains: { tyreMgmt: 1, mechGrip: 0.2 }, trade: {}, facility: 'simulator' },
  reliability: { label: 'Reliability & cooling', blurb: 'Fewer failures, safer in the heat. Slight power cost on big packages.', gains: { reliability: 1, cooling: 0.7 }, trade: { power: -0.15 }, facility: 'factory' },
  // Research for the next regulations (only open in the season before a rule change). Banked,
  // not applied to the current car; see eras.js.
  future: { label: 'Next-regulations research', blurb: 'Banked for next year\'s all-new car. No gain this season.', gains: { future: 1 }, trade: {}, facility: 'windTunnel', future: true },
};
export const AREA_KEYS = Object.keys(AREAS).filter((k) => !AREAS[k].future);

export const SIZES = {
  minor: { label: 'Update', cost: 3.5, rounds: 3, gain: 0.95, sd: 0.35, trade: 0 },
  major: { label: 'Upgrade package', cost: 9, rounds: 6, gain: 2.6, sd: 1.0, trade: 0.5 },
  concept: { label: 'New concept', cost: 18, rounds: 12, gain: 5.8, sd: 2.6, trade: 1 },
};
export const SIZE_KEYS = Object.keys(SIZES);

/** Diminishing returns towards the technical limit (97): 1.0 at 86, ~0.26 at 92, ~3.2 at 76, capped at 5. */
export const TECH_LIMIT = 97;
export const headroom = (x) => Math.max(0.05, Math.min(5, (Math.max(0, TECH_LIMIT - x) / 11) ** 1.8));
/** Facility multiplier for the area's facility (level 1..5). */
export const facilityMul = (level) => 0.8 + 0.1 * level;
/** Parallel project slots from the factory level. */
export const capacity = (team) => 1 + team.facilities.factory;

export function aeroAllowance(team, regs) {
  const pos = Math.max(1, Math.min(10, team.lastPos ?? 10));
  return regs.aeroTestingSliding[pos - 1] * (team.aeroPenalty ?? 1);
}

/** What a project would cost, how long it takes and what it is expected to deliver. */
export function quote(team, area, size, regs) {
  const A = AREAS[area];
  const S = SIZES[size];
  const fx = staffEffects(team);
  const mul = fx.devQuality * facilityMul(team.facilities[A.facility]) * (A.aeroTest ? aeroAllowance(team, regs) : 1);
  const expected = {};
  for (const [k, w] of Object.entries(A.gains)) expected[k] = S.gain * w * mul * (A.future ? 1 : headroom(team.car[k]));
  for (const [k, w] of Object.entries(A.trade)) expected[k] = (expected[k] ?? 0) + S.trade * w * fx.tradeOff * 2;
  return {
    area, size,
    cost: Math.round(S.cost * fx.cost * 10) / 10,
    rounds: Math.max(2, Math.round(S.rounds * fx.duration)),
    expected,
    spread: S.sd / S.gain * fx.devSpread, // relative 1-sigma on the gain
  };
}

export function quotes(team, regs) {
  return AREA_KEYS.flatMap((a) => SIZE_KEYS.map((s) => quote(team, a, s, regs)));
}

/** Realise a finished project (single seeded draw shared by all affected attributes). */
export function realise(project, seed) {
  const z = gauss(seed, P.DEV, project.uid, 1);
  const factor = Math.max(-0.35, 1 + z * project.spread);
  const gains = {};
  for (const [k, v] of Object.entries(project.expected)) gains[k] = v > 0 ? v * factor : v;
  return { gains, factor };
}

export function applyGains(car, gains) {
  for (const [k, v] of Object.entries(gains)) if (k in car) car[k] = Math.max(40, Math.min(99.5, car[k] + v));
}

/**
 * Engineers' value of one point in each attribute (seconds per lap, averaged over the
 * calendar). Tyre management and reliability are valued through race outcomes.
 */
export function attributeValue(car, circuits, stakes = 1) {
  const v = {};
  for (const k of CAR_KEYS) {
    const up = { ...car, [k]: car[k] + 1 };
    v[k] = circuits.reduce((s, c) => s + carCircuitScore(up, c) - carCircuitScore(car, c), 0) / circuits.length;
  }
  v.tyreMgmt = 0.22;
  // Below ~76 failures cost so many finishes that reliability matters to everyone.
  v.reliability = (car.reliability < 82 ? 0.45 : car.reliability < 88 ? 0.25 : 0.1) * (car.reliability < 77 ? 1 : stakes);
  v.cooling = (car.cooling < 80 ? 0.15 : 0.05) * stakes;
  return v;
}

/** Expected value of a quote in car-score points (for AI choices and the UI's "value" hint). */
export function quoteValue(q, car, circuits, stakes = 1) {
  const v = attributeValue(car, circuits, stakes);
  return Object.entries(q.expected).reduce((s, [k, g]) => s + g * v[k], 0);
}

/**
 * Season-end normalisation: the whole field moves forward each year, so we keep the scale
 * by shifting every team's attribute by the field's change from the baseline mean.
 */
export function normaliseField(teams, baseline) {
  for (const k of CAR_KEYS) {
    const mean = teams.reduce((s, t) => s + t.car[k], 0) / teams.length;
    const shift = baseline[k] - mean;
    for (const t of teams) t.car[k] = Math.max(40, Math.min(99.5, t.car[k] + shift));
  }
}
