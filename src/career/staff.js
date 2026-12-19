// Key staff: who they are, what they cost and exactly what they change.
// Every effect is a visible multiplier so the player can see why staff matter.
import { rand, gauss, P } from '../sim/rng.js';
import { personName, nationality } from './names.js';

export const ROLES = {
  td: { label: 'Technical Director', short: 'TD', blurb: 'Quality and predictability of car development.' },
  cd: { label: 'Chief Designer', short: 'Design', blurb: 'Speed and cost of projects; softens trade-offs.' },
  re: { label: 'Head of Race Engineering', short: 'Engineering', blurb: 'Practice learning and set-up quality.' },
  sd: { label: 'Sporting Director', short: 'Sporting', blurb: 'Race strategy calls and pit crew standards.' },
};
export const ROLE_KEYS = Object.keys(ROLES);

const r1 = (x) => Math.round(x * 10) / 10;

/** Salary demand ($M per season) for a staff member of this rating. */
export const staffSalary = (rating) => r1(0.4 + Math.max(0, rating - 40) ** 2 / 500);

export function makeStaff(seed, k, role, rating, { years = 2, age } = {}) {
  const r = Math.round(Math.max(35, Math.min(97, rating)));
  return {
    id: `S${k}`, role, name: personName(seed, k), nationality: nationality(seed, k),
    age: age ?? 34 + Math.floor(rand(seed, P.STAFF, k, 9) * 26), rating: r, salary: staffSalary(r), years,
  };
}

/** Free-agent staff available this off-season: three per role, of varying quality. */
export function staffPool(seed, season, startK) {
  const out = [];
  let k = startK;
  for (const role of ROLE_KEYS) {
    for (let i = 0; i < 3; i++) {
      const rating = 62 + gauss(seed, P.STAFF, season * 100 + k, 1) * 11 + i * 2;
      out.push(makeStaff(seed, k, role, rating, { years: 1 + Math.floor(rand(seed, P.STAFF, k, 2) * 3) }));
      k++;
    }
  }
  return out;
}

/**
 * Effects of a team's staff and facilities.
 * devQuality: mean gain multiplier; devSpread: outcome uncertainty multiplier;
 * duration/cost: project time and price; tradeOff: how much of a package's downside survives;
 * learn/setup: practice learning rate and set-up deficit (weekend); competence: strategy calls.
 */
export function staffEffects(team) {
  const s = team.staff;
  const f = team.facilities;
  const td = s.td?.rating ?? 55;
  const cd = s.cd?.rating ?? 55;
  const re = s.re?.rating ?? 55;
  const sd = s.sd?.rating ?? 55;
  return {
    devQuality: 0.55 + td / 100 * 0.75,
    devSpread: 1.5 - td / 100,
    duration: (1.3 - cd / 100 * 0.45) * (1.12 - 0.04 * f.factory),
    cost: (1.2 - cd / 100 * 0.3) * (1.08 - 0.04 * f.factory),
    tradeOff: 1.25 - cd / 100 * 0.5,
    learn: (0.85 + re / 100 * 0.3) * (0.92 + 0.03 * f.simulator),
    setup: (1.15 - re / 100 * 0.25) * (1.08 - 0.03 * f.simulator),
    competence: sd,
  };
}
