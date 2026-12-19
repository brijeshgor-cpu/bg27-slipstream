// People over time: drivers develop towards their potential, peak, decline and retire; new
// juniors arrive every year; staff age and retire. Deterministic per career seed and season.
import { rand, gauss, P } from '../sim/rng.js';
import { personName, nationality } from './names.js';
import { driverRating, baseSalary, syncConfidence } from './market.js';
import { makeStaff } from './staff.js';
import { news } from './world.js';

const SKILLS = ['pace', 'quali', 'overtaking', 'defending', 'consistency', 'tyreMgmt', 'wet', 'awareness'];
// Craft skills keep improving with experience into the early thirties.
const CRAFT = new Set(['consistency', 'tyreMgmt', 'awareness', 'defending']);
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const h = (s) => [...String(s)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 100003, 7);
export const TARGET_DRIVERS = 32; // race seats (20) + reserves and free agents

/** One year older: growth towards potential when young, decline when old. */
export function ageDriver(d, seed, season, raced) {
  d.age += 1;
  d.experience = clamp((d.experience ?? 0) + (raced ? 11 : 4), 0, 100);
  const k = h(d.id);
  SKILLS.forEach((s, i) => {
    const noise = gauss(seed, P.AGE, season * 7 + i, k, 1) * 0.6;
    const peakAge = CRAFT.has(s) ? 31 : 28;
    let change;
    if (d.age <= peakAge) {
      const gap = Math.max(0, d.potential - d[s]);
      change = gap * (raced ? 0.24 : 0.16) + noise;
    } else {
      const over = d.age - peakAge;
      change = -0.25 * over - 0.04 * over * over + noise;
    }
    d[s] = Math.round(clamp(d[s] + change, 45, Math.min(99, Math.max(d.potential + 1, d[s]))) * 10) / 10;
  });
  d.aggression = Math.round(clamp(d.aggression - (d.age > 28 ? 0.6 : 0) + gauss(seed, P.AGE, season, k, 2) * 0.8, 30, 95));
  d.morale = Math.round((d.morale ?? 60) * 0.6 + 60 * 0.4);
  d.peak = Math.max(d.peak ?? 0, Math.round(driverRating(d) * 10) / 10);
  syncConfidence(d);
}

export function retireChance(d) {
  const rating = driverRating(d);
  let p = 1 / (1 + Math.exp(-(d.age - 37.5) / 1.4));
  if (!d.teamId && d.age >= 29) p += 0.25 + (d.age - 29) * 0.05;
  if (rating < 76 && d.age >= 27) p += 0.15;
  return d.age >= 43 ? 1 : clamp(p, 0, 1);
}

/** Generate a junior driver (18-21) with a hidden-ish potential. */
export function makeJunior(seed, season, k, id) {
  const age = 18 + Math.floor(rand(seed, P.AGE, season, k, 3) * 4);
  const potential = Math.round(clamp(85.5 + gauss(seed, P.AGE, season, k, 4) * 4.6, 72, 98));
  const gap = 15 - (age - 18) * 2.2;
  const d = {
    id, name: personName(seed, 30000 + k + season * 50), nationality: nationality(seed, 30000 + k + season * 50),
    age, teamId: null, potential, experience: 0, aggression: Math.round(55 + gauss(seed, P.AGE, season, k, 5) * 10),
    confidence: 60, morale: 60, contract: null, junior: true, debut: season,
  };
  SKILLS.forEach((s, i) => { d[s] = Math.round(clamp(potential - gap * (CRAFT.has(s) ? 1.25 : 0.9) + gauss(seed, P.AGE, season * 13 + i, k, 6) * 2.5, 50, 95)); });
  d.baseConfidence = 60;
  return d;
}

/**
 * Off-season people update: ageing, retirements (seats open up), juniors to keep the
 * population steady, and staff ageing. Returns a short report for the player.
 */
export function ageWorld(cw, season, playerTeamId) {
  const seed = cw.seed;
  const report = { retired: [], juniors: [], improved: [], declined: [] };
  for (const d of cw.drivers) {
    const before = driverRating(d);
    ageDriver(d, seed, season, !!d.teamId);
    const delta = driverRating(d) - before;
    if (d.teamId === playerTeamId) (delta >= 0 ? report.improved : report.declined).push({ id: d.id, name: d.name, delta });
  }
  // Retirements.
  for (const d of [...cw.drivers]) {
    if (rand(seed, P.AGE, season, h(d.id), 8) < retireChance(d)) {
      cw.drivers.splice(cw.drivers.indexOf(d), 1);
      cw.retired.unshift({ id: d.id, name: d.name, nationality: d.nationality, age: d.age, season, peak: d.peak ?? Math.round(driverRating(d)), lastTeam: d.teamId });
      report.retired.push(d.name);
      if (d.teamId) news(cw, season, 24, `${d.name} retires at ${d.age}.`, d.teamId);
    }
  }
  // Free agents nobody wants drift out of the sport (keeps the pool at a steady size).
  const spare = cw.drivers.filter((d) => !d.teamId && !(d.junior && d.age <= 22))
    .sort((a, b) => driverRating(a) - driverRating(b));
  while (cw.drivers.length > TARGET_DRIVERS + 4 && spare.length) {
    const d = spare.shift();
    cw.drivers.splice(cw.drivers.indexOf(d), 1);
    cw.retired.unshift({ id: d.id, name: d.name, nationality: d.nationality, age: d.age, season, peak: d.peak ?? Math.round(driverRating(d)), lastTeam: null });
  }
  if (cw.retired.length > 2000) cw.retired.length = 2000;
  // Juniors keep the field supplied.
  const need = Math.max(3, TARGET_DRIVERS - cw.drivers.length);
  for (let i = 0; i < need; i++) {
    const j = makeJunior(seed, season, i, `J${cw.nextId++}`);
    j.contract = null;
    cw.drivers.push(j);
    report.juniors.push(j.name);
  }
  // Staff: experience improves younger staff, age erodes the oldest; retirements at 66+.
  for (const t of cw.teams) {
    for (const role of Object.keys(t.staff)) {
      const s = t.staff[role];
      s.age += 1;
      const drift = s.age < 45 ? 1.2 : s.age < 58 ? 0.2 : -1.2;
      s.rating = Math.round(clamp(s.rating + drift + gauss(seed, P.STAFF, season, h(s.id), 3) * 1.2, 35, 97));
      if (s.age >= 66) {
        const k = cw.nextId++;
        t.staff[role] = makeStaff(seed, k, role, s.rating - 6, { years: 2, age: 38 + Math.floor(rand(seed, P.STAFF, k, 4) * 10) });
        t.staff[role].id = `S${k}`;
        if (t.id === playerTeamId) news(cw, season, 24, `${s.name} retires; ${t.staff[role].name} promoted to replace them.`, t.id);
      }
    }
  }
  for (const s of cw.staffPool) s.age += 1;
  cw.staffPool = cw.staffPool.filter((s) => s.age < 66);
  return report;
}

export { baseSalary };
