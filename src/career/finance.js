// Finances and the cost cap. All figures in $M.
//
// Inside the cost cap: staff salaries, race operations, facility upkeep, development projects.
// Outside the cap: driver salaries, facility construction (capital spend), fines.
// Income: prize money (previous constructors' position), sponsors, owner backing.
import { rand, P } from '../sim/rng.js';
import { sponsorName } from './names.js';

export const PRIZE = [92, 87, 82, 78, 74, 70, 67, 64, 61, 58];
export const OPS_PER_ROUND = 1.05;
export const UPKEEP_PER_LEVEL = 0.5; // per facility level per season
export const OWNER = { contender: 55, established: 40, midfield: 30, struggling: 25 };
export const RESERVE = 8;            // cash a sensible team keeps back
export const FACILITY_KEYS = ['windTunnel', 'simulator', 'factory'];
export const FACILITIES = {
  windTunnel: { label: 'Wind tunnel & CFD', blurb: 'Gains from aerodynamics and aero-efficiency projects.' },
  simulator: { label: 'Driver-in-loop simulator', blurb: 'Chassis and tyre project gains; practice learning and set-up.' },
  factory: { label: 'Design office & factory', blurb: 'Project slots, build speed, project cost; power unit and reliability gains.' },
};
export const upgradeCost = (level) => 4 + 3 * level;   // to go from level -> level+1
export const UPGRADE_ROUNDS = 10;

const r1 = (x) => Math.round(x * 10) / 10;
export const cap = (regs) => regs.costCap / 1e6;

export function blankLedger() {
  return {
    capSpend: 0,
    income: { prize: 0, sponsors: 0, bonus: 0, owner: 0 },
    spend: { staff: 0, ops: 0, dev: 0, drivers: 0, capex: 0, fines: 0, severance: 0 },
  };
}

/** Per-round recurring costs inside the cap. */
export function capRunRate(team, rounds) {
  const staff = Object.values(team.staff).reduce((s, x) => s + (x?.salary ?? 0), 0);
  const upkeep = Object.values(team.facilities).reduce((s, l) => s + l, 0) * UPKEEP_PER_LEVEL;
  return OPS_PER_ROUND + (staff + upkeep) / rounds;
}

/** Cap room left for development this season, after committed running costs. */
export function capHeadroom(team, regs, roundsLeft, rounds) {
  return cap(regs) - team.ledger.capSpend - roundsLeft * capRunRate(team, rounds);
}

// Money is kept unrounded so the ledger reconciles exactly; the UI rounds for display.
export function spend(team, kind, amount, inCap) {
  team.cash -= amount;
  team.ledger.spend[kind] += amount;
  if (inCap) team.ledger.capSpend += amount;
}
export function earn(team, kind, amount) {
  team.cash += amount;
  team.ledger.income[kind] += amount;
}

/** Start-of-season income: prize money and owner backing. */
export function seasonIncome(team) {
  // Owners top the budget up, but contribute less to a team already sitting on cash.
  const backing = OWNER[team.tier] ?? 25;
  const contribution = team.cash > 40 ? Math.max(0, backing - (team.cash - 40)) : backing;
  earn(team, 'prize', PRIZE[Math.max(1, Math.min(10, team.lastPos ?? 10)) - 1]);
  earn(team, 'owner', contribution);
  if (team.cash > 120) { team.ledger.income.owner -= team.cash - 120; team.cash = 120; }
}

/** One round's running costs and sponsor income. */
export function roundFinance(team, drivers, rounds) {
  const staff = Object.values(team.staff).reduce((s, x) => s + (x?.salary ?? 0), 0);
  const upkeep = Object.values(team.facilities).reduce((s, l) => s + l, 0) * UPKEEP_PER_LEVEL;
  spend(team, 'ops', OPS_PER_ROUND + upkeep / rounds, true);
  spend(team, 'staff', staff / rounds, true);
  spend(team, 'drivers', drivers.reduce((s, d) => s + (d.contract?.salary ?? 0), 0) / rounds, false);
  earn(team, 'sponsors', team.sponsors.reduce((s, x) => s + x.value, 0) / rounds);
}

// ---------------------------------------------------------------------------- sponsors

export const SPONSOR_TIERS = {
  title: { label: 'Title partner', scale: 40 },
  major: { label: 'Major partner', scale: 14 },
  minor: { label: 'Official supplier', scale: 5 },
};

/** A sponsor offer: value scales with reputation squared; a target position earns a bonus. */
export function sponsorOffer(seed, k, tier, reputation, expectedPos) {
  const base = SPONSOR_TIERS[tier].scale * (reputation / 100) ** 2;
  const u = rand(seed, P.SPONSOR, k, 1);
  const ambitious = u > 0.5; // higher value, harder target
  const value = r1(base * (0.85 + rand(seed, P.SPONSOR, k, 2) * 0.3) * (ambitious ? 1.12 : 1));
  const target = Math.max(1, Math.min(10, Math.round(expectedPos + (ambitious ? -1 : 1))));
  return {
    id: `SP${k}`, name: sponsorName(seed, k), tier, value, target,
    bonus: r1(value * 0.25), years: 1 + Math.floor(rand(seed, P.SPONSOR, k, 3) * 3), satisfaction: 60,
  };
}

/** Bonuses for sponsors whose target was met; satisfaction drives renewal. */
export function settleSponsors(team, pos) {
  const out = [];
  for (const s of team.sponsors) {
    const met = pos <= s.target;
    if (met) earn(team, 'bonus', s.bonus);
    s.satisfaction = Math.max(0, Math.min(100, s.satisfaction + (met ? 15 : -10 * (pos - s.target))));
    s.years -= 1;
    out.push({ ...s, met });
  }
  return out;
}

/** Prize-money and reputation consequences of a constructors' finishing position. */
export function reputationTarget(pos) {
  return 98 - 5.5 * (pos - 1);
}
