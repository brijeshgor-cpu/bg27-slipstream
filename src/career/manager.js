// Career orchestration between races and seasons. Pure functions over the career world.
// The player's team and AI teams go through exactly the same functions; AI teams additionally
// get decisions from ai.js (and so does the player's team when it is set to "auto").
import { CIRCUITS, DEFAULT_CALENDAR } from '../data/circuits.js';
import { defaultRegulations } from '../sim/regulations.js';
import { carCircuitScore } from '../sim/performance.js';
import { deriveSeed } from '../sim/rng.js';
import { teamDrivers, news, teamState } from './world.js';
import {
  AREAS, SIZES, quote, realise, applyGains, capacity, normaliseField,
} from './development.js';
import {
  roundFinance, seasonIncome, settleSponsors, spend, cap, capHeadroom, blankLedger, reputationTarget,
  sponsorOffer, upgradeCost, UPGRADE_ROUNDS, FACILITIES,
} from './finance.js';
import { updateMorale, driverRating, salaryDemand, decideOffer, sign, attractiveness } from './market.js';
import { staffPool, ROLES } from './staff.js';
import { researchOpen, eraSeasonEnd } from './eras.js';
import { ageWorld } from './ageing.js';
import { boardsSeasonEnd, jobOffers, takeJob } from './principal.js';
import { maybeDilemma, resolveDilemma, expireTemps, auditGreyArea } from './dilemmas.js';
import { rand, P } from '../sim/rng.js';
import { aiRound, aiOffseason, aiDriverMarket, aiPickSponsors, staffAccepts } from './ai.js';

const regsOf = () => defaultRegulations();
const calendarCircuits = () => DEFAULT_CALENDAR.map((id) => CIRCUITS.find((c) => c.id === id));
const r1 = (x) => Math.round(x * 10) / 10;

// ---------------------------------------------------------------------------- season start

export function startSeason(cw, season) {
  const cal = calendarCircuits();
  const ranked = cw.teams.map((t) => ({ t, s: cal.reduce((a, c) => a + carCircuitScore(t.car, c), 0) / cal.length }))
    .sort((a, b) => b.s - a.s);
  ranked.forEach(({ t }, i) => {
    cw.expectedPos[t.id] = 2 * (i + 1) - 0.5;
    t.expectation = i + 1; // board target: where the car should finish
  });
  for (const t of cw.teams) {
    t.ledger = blankLedger();
    t.ledger.startCash = t.cash;
    seasonIncome(t);
  }
  cw.season = season;
}

// ---------------------------------------------------------------------------- projects

export function startProject(cw, teamId, area, size, { season, round, rounds }) {
  const t = teamState(cw, teamId);
  const regs = regsOf();
  if (!AREAS[area] || !SIZES[size]) return { ok: false, reason: 'Unknown project' };
  if (AREAS[area].future && !researchOpen(cw, season)) return { ok: false, reason: 'Research for new regulations opens the season before they arrive.' };
  if (t.projects.length >= capacity(t)) return { ok: false, reason: 'No free project slot. Upgrade the factory for more.' };
  const q = quote(t, area, size, regs);
  if (AREAS[area].future && q.rounds > rounds - round) return { ok: false, reason: 'Not enough races left this season to finish that research.' };
  const room = capHeadroom(t, regs, rounds - round, rounds);
  if (q.cost > room + 1e-9) return { ok: false, reason: `Over the cost cap: only $${Math.max(0, room).toFixed(1)}M of cap room left this season.` };
  if (q.cost > t.cash) return { ok: false, reason: `Not enough cash ($${t.cash.toFixed(1)}M).` };
  spend(t, 'dev', q.cost, true);
  if (AREAS[area].future) t.ledger.futureSpend = (t.ledger.futureSpend ?? 0) + q.cost;
  const p = { ...q, uid: cw.nextId++, roundsLeft: q.rounds, started: { season, round } };
  t.projects.push(p);
  return { ok: true, project: p };
}

export function cancelProject(cw, teamId, uid) {
  const t = teamState(cw, teamId);
  const i = t.projects.findIndex((p) => p.uid === uid);
  if (i < 0) return false;
  t.projects.splice(i, 1); // money already spent is gone
  return true;
}

function advanceProjects(cw, t, { season, round, playerTeamId }) {
  const done = [];
  for (const p of t.projects) {
    p.roundsLeft -= 1;
    if (p.roundsLeft <= 0) done.push(p);
  }
  for (const p of done) {
    t.projects.splice(t.projects.indexOf(p), 1);
    const { gains, factor } = realise(p, cw.seed);
    applyGains(t.car, gains);
    if (gains.future) t.eraBank = (t.eraBank ?? 0) + gains.future;
    const r2 = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, Math.round(v * 100) / 100]));
    const entry = { season, round, area: p.area, size: p.size, cost: p.cost, expected: r2(p.expected), gains: r2(gains), factor: Math.round(factor * 100) / 100 };
    t.devLog.unshift(entry);
    if (t.devLog.length > 30) t.devLog.length = 30;
    const verdict = factor >= 1.15 ? 'exceeded expectations' : factor >= 0.85 ? 'delivered as expected' : factor >= 0.4 ? 'underdelivered' : 'failed to work';
    if (t.id === playerTeamId || factor > 1.5 || p.size === 'concept') {
      news(cw, season, round, `${t.name}: ${AREAS[p.area].label.toLowerCase()} ${SIZES[p.size].label.toLowerCase()} ${verdict}.`, t.id);
    }
  }
}

// ---------------------------------------------------------------------------- facilities

export function startUpgrade(cw, teamId, facility, { season, round }) {
  const t = teamState(cw, teamId);
  const level = t.facilities[facility];
  if (!FACILITIES[facility]) return { ok: false, reason: 'Unknown facility' };
  if (level >= 5) return { ok: false, reason: 'Already at the maximum level.' };
  if (t.upgrades.some((u) => u.facility === facility)) return { ok: false, reason: 'Already being upgraded.' };
  const cost = upgradeCost(level);
  if (cost > t.cash) return { ok: false, reason: `Not enough cash ($${t.cash.toFixed(1)}M of $${cost}M).` };
  spend(t, 'capex', cost, false);
  t.upgrades.push({ facility, to: level + 1, roundsLeft: UPGRADE_ROUNDS, started: { season, round } });
  return { ok: true };
}

function advanceUpgrades(cw, t, { season, round, playerTeamId }) {
  for (const u of [...t.upgrades]) {
    u.roundsLeft -= 1;
    if (u.roundsLeft <= 0) {
      t.facilities[u.facility] = u.to;
      t.upgrades.splice(t.upgrades.indexOf(u), 1);
      if (t.id === playerTeamId) news(cw, season, round, `${FACILITIES[u.facility].label} upgraded to level ${u.to}.`, t.id);
    }
  }
}

// ---------------------------------------------------------------------------- staff

export function hireStaff(cw, teamId, staffId, { season, round, rounds, attempt = 0, premium = 1 }) {
  const t = teamState(cw, teamId);
  const pool = cw.offseason?.staffPool ?? cw.staffPool;
  const s = pool.find((x) => x.id === staffId);
  if (!s) return { ok: false, reason: 'Not available.' };
  const current = t.staff[s.role];
  if (!cw.offseason) {
    // Mid-season: the extra salary for the rest of the year must fit under the cap.
    const extra = (s.salary * premium - (current?.salary ?? 0)) * (rounds - round) / rounds;
    if (extra > 0 && capHeadroom(t, regsOf(), rounds - round, rounds) - extra < 0) {
      return { ok: false, reason: 'Hiring would breach the cost cap this season.' };
    }
  }
  if (!staffAccepts(cw.seed, season, s, t, attempt, premium)) return { ok: false, refused: true, reason: `${s.name} turned the offer down.` };
  pool.splice(pool.indexOf(s), 1);
  if (current) {
    if (current.years > 0 && !cw.offseason) spend(t, 'severance', r1(current.salary * 0.5), false);
    pool.push({ ...current, years: 2 });
  }
  t.staff[s.role] = { ...s, salary: r1(s.salary * premium), years: Math.max(1, s.years) };
  news(cw, season, round, `${t.name} appoint ${s.name} as ${ROLES[s.role].label}.`, t.id);
  return { ok: true };
}

// ---------------------------------------------------------------------------- after each round

/**
 * Bank a completed round into the career world: money, morale, development and AI decisions.
 * ctx: { season, round, rounds, playerTeamId, autoPlayer }
 */
export function afterRound(cw, record, ctx) {
  const regs = regsOf();
  for (const t of cw.teams) {
    roundFinance(t, teamDrivers(cw, t.id), ctx.rounds);
    advanceProjects(cw, t, ctx);
    advanceUpgrades(cw, t, ctx);
  }
  updateMorale(cw.drivers, record, cw.expectedPos);
  for (const t of cw.teams) {
    if (t.id === ctx.playerTeamId && !ctx.autoPlayer) continue;
    aiRound(cw, t, { ...ctx, regs, startProject, startUpgrade });
  }
  expireTemps(cw, ctx);
  maybeDilemma(cw, ctx, record);
  // A player team on autopilot answers at once (a seeded choice), so headless runs exercise them.
  if (cw.dilemma && ctx.autoPlayer) resolveDilemma(cw, Math.floor(rand(cw.seed, P.DILEMMA, ctx.season, ctx.round, 2) * cw.dilemma.options.length), ctx);
}

export { resolveDilemma };

// ---------------------------------------------------------------------------- season end

/**
 * Close a season: prize positions, sponsors, reputation, cost-cap check, contracts, and the
 * off-season market. teamOrder: team ids in constructors' order.
 */
export function endSeason(cw, season, teamOrder, teamPoints = {}, { championTeam = null } = {}) {
  const regs = regsOf();
  const capM = cap(regs);
  const renewals = {};
  const breaches = {};
  if (cw.dilemma) resolveDilemma(cw, cw.dilemma.options.length - 1, { season, round: 24 }, true);
  for (const t of cw.teams) t.temp = [];
  for (const t of cw.teams) {
    const pos = teamOrder.indexOf(t.id) + 1;
    t.lastPos = pos;
    renewals[t.id] = settleSponsors(t, pos).filter((x) => x.years <= 0 && x.satisfaction >= 50);
    t.reputation = r1(t.reputation + (reputationTarget(pos) - t.reputation) * 0.3);
    // Cost cap: a breach is fined (2x the overspend) and costs 10% of next year's aero testing.
    const over = t.ledger.capSpend - capM;
    t.aeroPenalty = 1;
    if (auditGreyArea(cw, t, season)) { breaches[t.id] = true; if (cw.principal?.teamId === t.id) cw.principal.scandals = (cw.principal.scandals ?? 0) + 1; }
    if (over > 0.05) {
      spend(t, 'fines', r1(over * 2), false);
      t.aeroPenalty = 0.9;
      breaches[t.id] = true;
      news(cw, season, 24, `${t.name} breached the cost cap by $${over.toFixed(1)}M: fined $${(over * 2).toFixed(1)}M and lose 10% of aero testing.`, t.id);
    }
    t.history.push({
      season, pos, points: teamPoints[t.id] ?? 0, cash: Math.round(t.cash * 100) / 100, startCash: t.ledger.startCash == null ? null : Math.round(t.ledger.startCash * 100) / 100, capSpend: Math.round(t.ledger.capSpend * 100) / 100,
      income: Object.fromEntries(Object.entries(t.ledger.income).map(([k, v]) => [k, Math.round(v * 100) / 100])),
      spend: Object.fromEntries(Object.entries(t.ledger.spend).map(([k, v]) => [k, Math.round(v * 100) / 100])),
      car: Object.fromEntries(Object.entries(t.car).map(([k, v]) => [k, r1(v)])),
    });
    if (t.history.length > 40) t.history.shift();
    t.sponsors = t.sponsors.filter((s) => s.years > 0);
  }
  boardsSeasonEnd(cw, season, teamOrder, { championTeam, breaches });
  normaliseField(cw.teams, cw.baseline);
  const era = eraSeasonEnd(cw, season);
  for (const d of cw.drivers) if (d.contract) d.contract.years -= 1;
  for (const t of cw.teams) for (const s of Object.values(t.staff)) if (s) s.years -= 1;
  const people = ageWorld(cw, season, cw.principal?.teamId ?? null);

  // Off-season: sponsor offers for empty slots, renewals from satisfied sponsors, staff market.
  const s = deriveSeed(cw.seed, 5000 + season);
  const sponsorOffers = {};
  for (const t of cw.teams) {
    const tiers = ['title', 'major', 'minor'].filter((tier) => !t.sponsors.some((x) => x.tier === tier));
    sponsorOffers[t.id] = tiers.flatMap((tier) => {
      const fresh = [0, 1, 2].map(() => sponsorOffer(s, cw.sponsorK++, tier, t.reputation, t.lastPos));
      const old = renewals[t.id].find((x) => x.tier === tier);
      if (old) {
        // A satisfied partner offers to renew, valued on the team's new standing.
        const o = sponsorOffer(s, cw.sponsorK++, tier, t.reputation, t.lastPos);
        fresh.unshift({ ...o, id: `${o.id}R`, name: old.name, value: r1(Math.min(Math.max(o.value, old.value) * 1.05, o.value * 1.2)), renewal: true, satisfaction: old.satisfaction });
      }
      return fresh;
    });
  }
  cw.offseason = {
    season: season + 1, sponsorOffers, staffPool: [...cw.staffPool, ...staffPool(s, season, cw.nextId)], attempts: {},
    people, era, newEra: !!era,
  };
  if (cw.principal) cw.principal.offers = jobOffers(cw, season);
  cw.nextId += 20;
  cw.staffPool = [];
}

/** Drivers whose contracts have run out (available to anyone in the off-season). */
export const expiring = (cw) => cw.drivers.filter((d) => d.teamId && d.contract && d.contract.years <= 0);
export const freeAgents = (cw) => cw.drivers.filter((d) => !d.teamId);

/** The player (or AI) offers a contract. Returns { ok, reason }. */
export function offerContract(cw, teamId, driverId, { salary, years }, { season }) {
  const t = teamState(cw, teamId);
  const d = cw.drivers.find((x) => x.id === driverId);
  if (!d) return { ok: false, reason: 'Unknown driver.' };
  const inSeason = !cw.offseason;
  const own = d.teamId === teamId;
  if (!own && d.teamId && d.contract?.years > 0) return { ok: false, reason: `${d.name} is under contract with another team.` };
  if (!own && inSeason) return { ok: false, reason: 'New signings happen in the off-season.' };
  if (!own && teamDrivers(cw, teamId).length >= 2) return { ok: false, reason: 'Both seats are filled. Release a driver first.' };
  const key = `${teamId}:${driverId}`;
  const att = cw.offseason ? cw.offseason.attempts : (cw.inSeasonAttempts ??= {});
  const attempt = att[key] ?? 0;
  if (attempt >= 2) return { ok: false, reason: `${d.name} will not negotiate again until next year.` };
  att[key] = attempt + 1;
  if (!decideOffer(cw.seed, season, d, t, { salary, years }, attempt)) {
    return { ok: false, refused: true, reason: `${d.name} rejected the offer.` };
  }
  const from = d.teamId && !own ? d.teamId : null;
  sign(d, t, { salary, years: own && inSeason ? (d.contract?.years ?? 0) + years : years });
  news(cw, season, 0, own ? `${d.name} extends with ${t.name}.` : `${d.name} signs for ${t.name}${from ? ` from ${teamState(cw, from).name}` : ''}.`, teamId);
  return { ok: true };
}

/** Release a driver in the off-season (pays half the remaining contract). */
export function releaseDriver(cw, teamId, driverId, { season }) {
  const t = teamState(cw, teamId);
  const d = cw.drivers.find((x) => x.id === driverId && x.teamId === teamId);
  if (!d) return { ok: false, reason: 'Not your driver.' };
  if (!cw.offseason) return { ok: false, reason: 'Drivers can only be released in the off-season.' };
  const owed = r1(Math.max(0, d.contract?.years ?? 0) * (d.contract?.salary ?? 0) * 0.5);
  if (owed) spend(t, 'severance', owed, false);
  d.teamId = null;
  d.contract = null;
  news(cw, season, 0, `${t.name} release ${d.name}${owed ? ` ($${owed}M settlement)` : ''}.`, teamId);
  return { ok: true };
}

export function acceptSponsor(cw, teamId, offerId) {
  const t = teamState(cw, teamId);
  const offers = cw.offseason?.sponsorOffers[teamId] ?? [];
  const o = offers.find((x) => x.id === offerId);
  if (!o) return { ok: false, reason: 'Offer no longer available.' };
  if (t.sponsors.some((x) => x.tier === o.tier)) return { ok: false, reason: 'That partner slot is already filled.' };
  t.sponsors.push({ ...o });
  cw.offseason.sponsorOffers[teamId] = offers.filter((x) => x.tier !== o.tier);
  return { ok: true };
}

/**
 * Finish the off-season: AI decisions, the driver market, staff renewals, then start the
 * new season. With autoPlayer, the player's team is managed by the same AI policy.
 */
export function finaliseOffseason(cw, { playerTeamId, autoPlayer = false, rounds = DEFAULT_CALENDAR.length }) {
  const season = cw.offseason.season;
  // A dismissed principal must take a job before the season starts (the best offer by default).
  if (cw.principal?.dismissed) takeJob(cw, cw.principal.offers[0].teamId, season);
  if (cw.principal) playerTeamId = cw.principal.teamId;
  const ctx = { season, round: 0, rounds, playerTeamId };
  const order = [...cw.teams].sort((a, b) => attractiveness(b) - attractiveness(a));
  for (const t of order) {
    const auto = t.id !== playerTeamId || autoPlayer;
    if (auto) { aiPickSponsors(cw, t); aiOffseason(cw, t, { ...ctx, hireStaff }); }
    // Staff whose contracts ran out renew automatically (new salary at the same rating).
    for (const s of Object.values(t.staff)) if (s && s.years <= 0) s.years = 2;
  }
  aiDriverMarket(cw, { season, playerTeamId, autoPlayer, order });
  cw.staffPool = cw.offseason.staffPool.slice(-12);
  cw.offseason = null;
  cw.inSeasonAttempts = {};
  startSeason(cw, season);
  return { playerTeamId };
}

/** The player accepts a job offer in the off-season (before contracts and sponsors are settled). */
export function acceptJob(cw, teamId) {
  if (!cw.offseason || !cw.principal) return { ok: false, reason: 'Job moves happen in the off-season.' };
  const id = takeJob(cw, teamId, cw.offseason.season);
  return id ? { ok: true, teamId: id } : { ok: false, reason: 'That offer is no longer open.' };
}

export { expiring as expiringDrivers };
export const playerNeedsDrivers = (cw, teamId) => teamDrivers(cw, teamId).filter((d) => !(d.contract?.years <= 0)).length < 2;
export { driverRating, salaryDemand };
