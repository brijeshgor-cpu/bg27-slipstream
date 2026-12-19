// The persistent, mutable career world: teams (car, facilities, staff, money, sponsors,
// projects) and drivers (contracts, morale). worldView() turns it into the plain
// {teams, drivers, circuits, regs} shape the simulation consumes.
import { TEAMS } from '../data/teams.js';
import { DRIVERS, FREE_AGENTS } from '../data/drivers.js';
import { CIRCUITS, DEFAULT_CALENDAR } from '../data/circuits.js';
import { defaultRegulations } from '../sim/regulations.js';
import { rand, deriveSeed, P } from '../sim/rng.js';
import { CAR_KEYS } from './development.js';
import { makeStaff, staffPool, staffEffects } from './staff.js';
import { blankLedger, sponsorOffer, FACILITY_KEYS } from './finance.js';
import { baseSalary } from './market.js';
import { initEra } from './eras.js';
import { initPrincipal } from './principal.js';

export const WORLD_VERSION = 2;

const lvl = (x) => Math.max(1, Math.min(5, Math.round((x - 58) / 8)));

export function createCareerWorld(seed, { playerTeamId = null, identity = null, principal = true, sponsors = null } = {}) {
  const s = deriveSeed(seed, 900);
  let k = 1;
  const teams = TEAMS.map((t, i) => {
    const base = playerTeamId === t.id && identity ? { ...t, ...identity } : t;
    const facLevel = lvl(t.facilities);
    const facilities = {};
    FACILITY_KEYS.forEach((f, j) => { facilities[f] = Math.max(1, Math.min(5, facLevel + (rand(s, P.CAREER, i, j) < 0.3 ? -1 : 0))); });
    const staff = {
      td: makeStaff(s, k++, 'td', t.development + 2, { years: 1 + (i % 3) }),
      cd: makeStaff(s, k++, 'cd', t.development - 2, { years: 1 + ((i + 1) % 3) }),
      re: makeStaff(s, k++, 're', (t.facilities + t.strategy.competence) / 2, { years: 1 + ((i + 2) % 3) }),
      sd: makeStaff(s, k++, 'sd', t.strategy.competence, { years: 1 + (i % 2) }),
    };
    return {
      id: t.id, name: base.name, short: base.short ?? t.id, color: base.color, tier: t.tier, philosophy: base.philosophy,
      reputation: base.reputation ?? t.reputation, expectation: t.expectation,
      car: { ...t.car }, pitCrew: t.pitCrew, aggression: t.strategy.aggression,
      facilities, upgrades: [], staff, projects: [], devLog: [],
      cash: 20, ledger: blankLedger(), history: [], sponsors: [],
      lastPos: t.expectation, aeroPenalty: 1,
      // AI management quality (the player's team ignores this).
      mgmt: Math.round(55 + rand(s, P.CAREER, i, 9) * 40),
    };
  });
  let sp = 1;
  for (const t of teams) {
    t.sponsors = ['title', 'major', 'minor'].map((tier) => {
      const o = sponsorOffer(s, sp++, tier, t.reputation, t.expectation);
      o.target = t.expectation; o.years = 1 + (sp % 3);
      return o;
    });
    // The player's own picks from the new-career sponsor offers replace the defaults.
    if (t.id === playerTeamId && sponsors?.length) {
      t.sponsors = sponsors.map((o) => ({ id: `SP${sp++}`, name: o.name, tier: o.tier, value: o.value, target: o.target, bonus: o.bonus, years: o.years, satisfaction: 60 }));
    }
  }
  const drivers = [...DRIVERS, ...FREE_AGENTS].map((d, i) => {
    const out = { ...d, morale: 62, baseConfidence: d.confidence };
    out.contract = d.teamId ? { salary: baseSalary(d), years: 1 + Math.floor(rand(s, P.CAREER, 50 + i, 1) * 3) } : null;
    return out;
  });
  const baseline = {};
  for (const key of CAR_KEYS) baseline[key] = TEAMS.reduce((a, t) => a + t.car[key], 0) / TEAMS.length;
  const cw = {
    version: WORLD_VERSION, seed: s, nextId: 1000, sponsorK: sp,
    teams, drivers, baseline, retired: [],
    staffPool: staffPool(s, 0, 500),
    news: [], offseason: null, expectedPos: {},
  };
  upgradeWorld(cw, principal ? playerTeamId : null);
  return cw;
}

/** Phase 5 additions (eras, principal, retirements), also used to migrate older worlds. */
export function upgradeWorld(cw, playerTeamId) {
  if (!cw.era) initEra(cw);
  if (!cw.principal && playerTeamId) initPrincipal(cw, playerTeamId);
  cw.retired ??= [];
  for (const t of cw.teams) { t.eraBank ??= 0; t.board ??= 65; t.principalSeasons ??= 3; }
  for (const d of cw.drivers) { d.peak ??= null; d.experience ??= 50; d.potential ??= Math.round(d.pace); }
  cw.version = WORLD_VERSION;
  return cw;
}

/** Plain objects in the shape the race simulation expects. */
export function worldView(cw) {
  const regs = defaultRegulations();
  const teams = cw.teams.map((t) => {
    const fx = staffEffects(t);
    const facAvg = (t.facilities.windTunnel + t.facilities.simulator + t.facilities.factory) / 3;
    return {
      id: t.id, name: t.name, short: t.short, color: t.color, tier: t.tier, philosophy: t.philosophy,
      car: tempCar(t), pitCrew: t.pitCrew, strategy: { competence: Math.round(fx.competence), aggression: t.aggression },
      facilities: Math.round(58 + 8 * facAvg), reputation: Math.round(t.reputation), expectation: t.expectation,
      budget: Math.round(t.cash), ops: { learn: fx.learn * tempMul(t, 'learn'), setup: fx.setup * tempMul(t, 'setup') },
    };
  });
  return { teams, drivers: cw.drivers, circuits: CIRCUITS, regs, calendar: DEFAULT_CALENDAR };
}

// Temporary effects from decisions (e.g. an engine turned up for three races).
const tempMul = (t, k) => (t.temp ?? []).reduce((m, e) => m * (e[k] ?? 1), 1);
function tempCar(t) {
  if (!t.temp?.length) return t.car;
  const car = { ...t.car };
  for (const e of t.temp) for (const [k, v] of Object.entries(e.car ?? {})) car[k] = Math.max(40, Math.min(99.5, car[k] + v));
  return car;
}

export const teamState = (cw, id) => cw.teams.find((t) => t.id === id);
export const driverState = (cw, id) => cw.drivers.find((d) => d.id === id);
export const teamDrivers = (cw, id) => cw.drivers.filter((d) => d.teamId === id);

export function news(cw, season, round, text, teamId = null) {
  cw.news.unshift({ season, round, text, teamId });
  if (cw.news.length > 80) cw.news.length = 80;
}
