// Driver contracts, the driver market and morale. Same rules for the player and AI teams.
import { rand, P } from '../sim/rng.js';

const r1 = (x) => Math.round(x * 10) / 10;
const sigmoid = (x) => 1 / (1 + Math.exp(-x));

/** Single overall rating used for value and salary. */
export function driverRating(d) {
  return 0.45 * d.pace + 0.2 * d.quali + 0.1 * d.consistency + 0.08 * d.overtaking + 0.07 * d.defending
    + 0.05 * d.tyreMgmt + 0.05 * d.wet;
}

/** Market salary for a driver ($M per season). */
export const baseSalary = (d) => r1(0.5 + Math.max(0, driverRating(d) - 74) ** 2 * 0.06);

/** How attractive a seat is: recent results and reputation (0-100). */
export function attractiveness(team) {
  return 0.6 * (100 - 8 * ((team.lastPos ?? 10) - 1)) + 0.4 * team.reputation;
}

/** What a driver asks from this team: stars accept less to drive for a top team. */
export function salaryDemand(d, team) {
  return r1(baseSalary(d) * (1.2 - attractiveness(team) / 100 * 0.35));
}

/**
 * Probability a driver accepts an offer. Salary relative to demand matters most; ambitious
 * (highly rated) drivers want competitive seats; a happy driver is likelier to stay.
 */
export function acceptChance(d, team, { salary, years }) {
  const demand = salaryDemand(d, team);
  const rating = driverRating(d);
  const own = d.teamId === team.id;
  const ambition = (attractiveness(team) - (rating - 6)) / 14;
  const money = (salary / Math.max(0.3, demand) - 1) * 5;
  const mood = own ? ((d.morale ?? 60) - 55) / 18 : 0;
  const security = (years - 1) * 0.15 * (d.age > 31 ? 1 : 0.3);
  const desperate = d.teamId == null ? 1.2 : 0;
  return Math.max(0.02, Math.min(0.98, sigmoid(0.4 + money + ambition + mood + security + desperate)));
}

/** Seeded decision for one offer (attempt number varies the draw, never re-rolls it freely). */
export function decideOffer(seed, season, d, team, offer, attempt = 0) {
  const p = acceptChance(d, team, offer);
  const k = d.id.split('').reduce((s, c) => s * 31 + c.charCodeAt(0), 7) % 100000;
  return rand(seed, P.MARKET, season * 1000 + attempt, k, team.id.charCodeAt(0) * 7 + team.id.charCodeAt(1)) < p;
}

export function sign(d, team, { salary, years }) {
  d.teamId = team.id;
  d.contract = { salary: r1(salary), years };
}

// ---------------------------------------------------------------------------- morale

/**
 * Morale after a Grand Prix: results against what the car should achieve, the teammate
 * battle, team orders and reliability. Confidence (which is in the pace model) follows morale.
 */
export function updateMorale(drivers, record, expectedPos) {
  const byId = new Map(drivers.map((d) => [d.id, d]));
  const rows = record.race;
  for (const row of rows) {
    const d = byId.get(row.id);
    if (!d) continue;
    const mate = rows.find((x) => x.teamId === row.teamId && x.id !== row.id);
    let delta = 0;
    const exp = expectedPos[row.teamId] ?? 10;
    if (row.pos) delta += Math.max(-5, Math.min(5, (exp - row.pos) * 0.6));
    else delta += /mechanical|power|engine|hydraulic|gearbox|failure/i.test(row.reason ?? '') ? -1.5 : -3;
    if (mate) {
      const a = row.pos ?? 99;
      const b = mate.pos ?? 99;
      if (a < b) delta += 1.5; else if (a > b) delta -= 1.5;
    }
    if (row.points > 0) delta += 0.5;
    for (const o of record.orders ?? []) {
      if (o.gave === row.id && !o.refused) delta -= 7;
      if (o.gained === row.id && !o.refused) delta += 1;
    }
    d.morale = Math.max(0, Math.min(100, (d.morale ?? 60) + delta));
    d.morale += (60 - d.morale) * 0.06;
    d.morale = Math.round(d.morale * 10) / 10;
    syncConfidence(d);
  }
}

export function syncConfidence(d) {
  const base = d.baseConfidence ?? d.confidence;
  d.baseConfidence = base;
  d.confidence = Math.round(Math.max(base - 12, Math.min(base + 12, base + ((d.morale ?? 60) - 60) * 0.3)));
}
