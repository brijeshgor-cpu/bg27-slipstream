// AI team management. AI teams use the same actions as the player (start projects, upgrade
// facilities, hire staff, sign sponsors and drivers) through the same functions and rules.
// Quality varies by each team's management rating: weaker management misjudges value more often.
import { CIRCUITS, DEFAULT_CALENDAR } from '../data/circuits.js';
import { rand, gauss, P } from '../sim/rng.js';
import { quotes, quote, quoteValue, capacity } from './development.js';
import { researchOpen } from './eras.js';
import { capHeadroom, capRunRate, RESERVE, upgradeCost, FACILITY_KEYS, PRIZE, OWNER } from './finance.js';
import { teamDrivers, news } from './world.js';
import { driverRating, salaryDemand, decideOffer, sign, attractiveness } from './market.js';

const cal = DEFAULT_CALENDAR.map((id) => CIRCUITS.find((c) => c.id === id));
const sigmoid = (x) => 1 / (1 + Math.exp(-x));
const h = (s) => [...String(s)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 100003, 7);
const isAuto = (t, ctx) => t.id !== ctx.playerTeamId || ctx.autoPlayer;
const CAP_MARGIN = 1; // $M kept under the cap for mid-season surprises (e.g. upkeep after an upgrade)

/** Staff decide on offers too: the better they are, the more they want a competitive team. */
export function staffAccepts(seed, season, s, team, attempt = 0, premium = 1) {
  const p = sigmoid((attractiveness(team) - s.rating + 16) / 9 + (premium - 1) * 6);
  return rand(seed, P.STAFF, season * 10 + attempt, h(s.id), h(team.id)) < p;
}

/**
 * Points at stake (0.2..1): reliability protects points, so it is worth more to a team that
 * scores them. Good managers account for this; weaker ones value reliability naively.
 */
export function stakes(cw, t) {
  const exp = cw.expectedPos?.[t.id] ?? 10;
  return Math.max(0.2, Math.min(1, (12 - exp) / 9));
}

/** Money a team can put into development for the rest of this season. */
export function devBudget(t, regs, round, rounds, drivers) {
  const left = rounds - round;
  const driverCommit = drivers.reduce((s, d) => s + (d.contract?.salary ?? 0), 0) * left / rounds;
  const incoming = t.sponsors.reduce((s, x) => s + x.value, 0) * left / rounds;
  const cash = t.cash + incoming - RESERVE - driverCommit - left * capRunRate(t, rounds);
  return Math.max(0, Math.min(cash, capHeadroom(t, regs, left, rounds) - CAP_MARGIN));
}

export function aiRound(cw, t, ctx) {
  const { season, round, rounds, regs, startProject, startUpgrade } = ctx;
  if (round >= rounds) return;
  if (round === 1) aiFacilities(cw, t, ctx);
  // Weaker management leaves money on the table and misjudges value more often.
  const avail = devBudget(t, regs, round, rounds, teamDrivers(cw, t.id)) * Math.min(1, 0.7 + t.mgmt / 330);
  // Spread spending through the year rather than burning it all in spring, but leave room
  // for a full-size package (small updates are the least cost-effective).
  const target = (t.ledger.spend.dev + avail) * Math.min(1, (round + 9) / rounds);
  let room = Math.min(avail, Math.max(target - t.ledger.spend.dev, t.mgmt >= 75 ? 18 : 9));
  const noise = (100 - t.mgmt) / 80;
  // The season before new regulations: part of the budget goes into research for next year's
  // car. Better managers commit more, and earlier.
  if (researchOpen(cw, season) && round >= 2 && !t.projects.some((p) => p.area === 'future')) {
    const share = 0.12 + t.mgmt / 400;
    const planned = (t.ledger.spend.dev + avail) * share;
    if ((t.ledger.futureSpend ?? 0) < planned) {
      for (const size of ['major', 'minor']) {
        const q = quote(t, 'future', size, regs);
        if (q.cost > room || q.rounds > rounds - round) continue;
        if (startProject(cw, t.id, 'future', size, ctx).ok) { room -= q.cost; break; }
      }
    }
  }
  let guard = 0;
  while (t.projects.length < capacity(t) && room > 0 && guard++ < 6) {
    const qs = quotes(t, regs).filter((q) => q.cost <= room && !t.projects.some((p) => p.area === q.area));
    if (!qs.length) break;
    const scored = qs.map((q, i) => ({
      q,
      s: quoteValue(q, t.car, cal, t.mgmt >= 70 ? stakes(cw, t) : 1) / q.cost * (1 + gauss(cw.seed, P.AI, season * 1000 + round, h(t.id), i) * noise),
    })).sort((a, b) => b.s - a.s);
    const pick = scored[0].q;
    const r = startProject(cw, t.id, pick.area, pick.size, ctx);
    if (!r.ok) break;
    room -= pick.cost;
  }
}

/** Off-season: facilities and staff. */
/**
 * Facilities are capital spend (outside the cost cap), decided once the season's income is in.
 * Good managers invest part of the budget while facilities are weak; others build only from
 * genuinely spare cash.
 */
function aiFacilities(cw, t, ctx) {
  const { season, rounds, regs, startUpgrade } = ctx;
  if (t.upgrades.length) return;
  const lowest = [...FACILITY_KEYS].sort((a, b) => t.facilities[a] - t.facilities[b])[0];
  const level = t.facilities[lowest];
  if (level >= 5) return;
  const cost = upgradeCost(level);
  const capped = capHeadroom(t, regs, rounds - 1, rounds) <= devBudget(t, regs, 1, rounds, teamDrivers(cw, t.id)) + 1;
  const share = (t.mgmt >= 80 ? 0.22 : t.mgmt >= 65 ? 0.12 : 0.05) * (level <= 2 ? 1.5 : 1);
  const budget = devBudget(t, regs, 1, rounds, teamDrivers(cw, t.id));
  // A team held back by the cap has cash it cannot spend on development: that goes to buildings.
  const spare = t.cash - RESERVE - (capped ? Math.min(budget, capHeadroom(t, regs, rounds - 1, rounds)) : budget);
  if (spare > cost || budget * share >= cost * 0.8) {
    const wants = rand(cw.seed, P.AI, season, h(t.id), 77) < 0.4 + t.mgmt / 140;
    if (wants && t.cash - RESERVE > cost) startUpgrade(cw, t.id, lowest, { season, round: 1 });
  }
}

/** Off-season: staff. Hire where the rating gain is worth the extra salary. */
export function aiOffseason(cw, t, ctx) {
  const { season, hireStaff } = ctx;
  const pool = cw.offseason.staffPool;
  const premium = t.mgmt >= 80 ? 1.3 : t.mgmt >= 65 ? 1.1 : 1;
  for (const role of ['td', 'cd', 're', 'sd']) {
    const cur = t.staff[role];
    const options = pool.filter((s) => s.role === role && s.rating >= (cur?.rating ?? 0) + 4
      && (s.rating - (cur?.rating ?? 0)) * 0.35 >= s.salary * premium - (cur?.salary ?? 0))
      .sort((a, b) => b.rating - a.rating).slice(0, 2);
    for (const s of options) {
      if (hireStaff(cw, t.id, s.id, { season, round: 0, rounds: ctx.rounds, premium }).ok) break;
    }
  }
}

export function aiPickSponsors(cw, t) {
  const offers = cw.offseason.sponsorOffers[t.id] ?? [];
  for (const tier of ['title', 'major', 'minor']) {
    if (t.sponsors.some((x) => x.tier === tier)) continue;
    const best = offers.filter((o) => o.tier === tier).sort((a, b) => b.value - a.value)[0];
    if (best) t.sponsors.push({ ...best });
  }
  cw.offseason.sponsorOffers[t.id] = [];
}

/** What a team can afford to pay a new driver per season. */
function driverBudget(cw, t) {
  const income = PRIZE[(t.lastPos ?? 10) - 1] + t.sponsors.reduce((s, x) => s + x.value, 0) + (OWNER[t.tier] ?? 25);
  const others = teamDrivers(cw, t.id).reduce((s, d) => s + (d.contract?.salary ?? 0), 0);
  return Math.max(1.5, (Math.max(0, t.cash) + income) * 0.22 - others);
}

/**
 * The driver market at the end of the off-season:
 * 1) teams decide on their own expiring drivers; 2) unrenewed drivers become free agents;
 * 3) open seats are filled, most attractive teams first. Drivers decide with the same
 * acceptance model the player faces.
 */
export function aiDriverMarket(cw, { season, playerTeamId, autoPlayer, order }) {
  const ctx = { playerTeamId, autoPlayer };
  const pool = () => cw.drivers.filter((d) => !d.teamId || (d.contract && d.contract.years <= 0));
  for (const t of order) {
    for (const d of teamDrivers(cw, t.id).filter((x) => x.contract?.years <= 0)) {
      if (!isAuto(t, ctx)) continue; // the player decided in the market screen
      const alternatives = pool().filter((x) => x.id !== d.id && driverRating(x) - 6 <= attractiveness(t)
        && salaryDemand(x, t) <= driverBudget(cw, t));
      const bestAlt = Math.max(0, ...alternatives.map(driverRating));
      const keep = driverRating(d) >= bestAlt - 1.5;
      if (keep && decideOffer(cw.seed, season, d, t, { salary: salaryDemand(d, t), years: 2 }, 5)) {
        sign(d, t, { salary: salaryDemand(d, t), years: 2 });
      }
    }
  }
  for (const d of cw.drivers) {
    if (d.teamId && d.contract && d.contract.years <= 0) {
      const t = cw.teams.find((x) => x.id === d.teamId);
      news(cw, season - 1, 24, `${d.name} leaves ${t.name}.`, t.id);
      d.teamId = null; d.contract = null;
    }
  }
  for (const t of order) {
    let attempt = 10;
    while (teamDrivers(cw, t.id).length < 2) {
      const free = cw.drivers.filter((d) => !d.teamId).sort((a, b) => driverRating(b) - driverRating(a));
      if (!free.length) break;
      const budget = driverBudget(cw, t);
      let signed = false;
      // Better managers are willing to pay over the odds to land a quicker driver.
      const premiums = t.mgmt >= 80 ? [1.6, 1.3, 1] : t.mgmt >= 65 ? [1.25, 1] : [1];
      for (const d of free) {
        const years = d.age > 32 ? 1 : 2;
        for (const pr of premiums) {
          const salary = Math.round(salaryDemand(d, t) * pr * 10) / 10;
          if (salary > budget) continue;
          if (decideOffer(cw.seed, season, d, t, { salary, years }, attempt++)) {
            sign(d, t, { salary, years });
            news(cw, season, 0, `${d.name} joins ${t.name}.`, t.id);
            signed = true;
            break;
          }
        }
        if (signed) break;
      }
      if (!signed) {
        // Last resort: the cheapest available driver takes the seat.
        const d = [...free].sort((a, b) => salaryDemand(a, t) - salaryDemand(b, t))[0];
        sign(d, t, { salary: salaryDemand(d, t), years: 1 });
        news(cw, season, 0, `${d.name} joins ${t.name}.`, t.id);
      }
    }
  }
}
