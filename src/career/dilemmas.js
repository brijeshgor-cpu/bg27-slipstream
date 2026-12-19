// Breaking Point: occasional decisions with no right answer. Each dilemma is raised by the state
// of the team (never at random out of nowhere), offers two or three options with concrete,
// visible consequences through the normal systems (money, cap, morale, board, reputation,
// development), and cannot recur within four seasons (so no situation repeats more than once per three seasons). At most one is open at a time, and
// there is a quiet spell of several races after each.
import { rand, P } from '../sim/rng.js';
import { teamState, teamDrivers, news } from './world.js';
import { spend, earn, cap } from './finance.js';
import { driverRating, syncConfidence } from './market.js';
import { makeStaff } from './staff.js';
import { defaultRegulations } from '../sim/regulations.js';

const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const r1 = (x) => Math.round(x * 10) / 10;
export const COOLDOWN_SEASONS = 4;
const QUIET_ROUNDS = 7;
const CHANCE = 0.18; // per eligible round, once the quiet spell has passed

const morale = (d, delta) => { d.morale = clamp((d.morale ?? 60) + delta, 0, 100); syncConfidence(d); };
const board = (cw, delta) => { if (cw.principal) cw.principal.confidence = clamp(cw.principal.confidence + delta, 0, 100); };
const until = (ctx, n) => ({ season: ctx.season, round: ctx.round + n });

/** Each type: when it can arise (with the data it needs), its options, and what each does. */
export const DILEMMAS = {
  numberOne: {
    title: 'Number one status',
    when(cw, t) {
      const [a, b] = teamDrivers(cw, t.id);
      if (!a || !b) return null;
      const star = driverRating(a) >= driverRating(b) ? a : b;
      const other = star === a ? b : a;
      if (driverRating(star) - driverRating(other) < 2.5 || star.morale > 62) return null;
      return { star: star.id, other: other.id };
    },
    text: (cw, d, name) => `${name(d.star)} wants to be your clear number one: first call on strategy and upgrades, and team orders in their favour.`,
    options: [
      { label: 'Grant it', detail: 'Star morale +15, teammate morale −15.', apply(cw, t, d) { morale(byId(cw, d.star), 15); morale(byId(cw, d.other), -15); } },
      { label: 'Equal treatment', detail: 'Star morale −10. Teammate morale +5. The board likes the principle (+3).', apply(cw, t, d) { morale(byId(cw, d.star), -10); morale(byId(cw, d.other), 5); board(cw, 3); } },
    ],
  },
  poach: {
    title: 'A rival wants your Technical Director',
    when(cw, t) {
      const td = t.staff.td;
      if (!td || td.rating < 72) return null;
      const rival = [...cw.teams].filter((x) => x.id !== t.id && x.lastPos < (t.lastPos ?? 10)).sort((a, b) => a.lastPos - b.lastPos)[0];
      return rival ? { rival: rival.id, salary: r1(td.salary * 0.5) } : null;
    },
    text: (cw, d) => `${teamState(cw, d.rival).name} have offered your Technical Director a bigger role. Match it, or let them go?`,
    options: [
      { label: 'Match the offer', detail: 'TD salary rises by 50% (counts against the cost cap).', apply(cw, t, d) { t.staff.td.salary = r1(t.staff.td.salary + d.salary); t.staff.td.years = Math.max(t.staff.td.years, 2); } },
      { label: 'Let them go', detail: 'Receive $3M compensation; the deputy (about 10 points weaker) steps up.', apply(cw, t, d, ctx) {
        const old = t.staff.td;
        const rival = teamState(cw, d.rival);
        if (rival.staff.td.rating < old.rating) rival.staff.td = { ...old, years: 3 };
        t.staff.td = makeStaff(cw.seed, cw.nextId++, 'td', old.rating - 10, { years: 2, age: 40 });
        earn(t, 'bonus', 3);
        news(cw, ctx.season, ctx.round, `${old.name} leaves ${t.name} for ${rival.name}.`, t.id);
      } },
    ],
  },
  greyArea: {
    title: 'A creative reading of the cost cap',
    when(cw, t, ctx) {
      const regs = defaultRegulations();
      if (ctx.round < 8 || t.ledger.capSpend < cap(regs) * 0.6 || t.capGrey) return null;
      return { amount: 4 };
    },
    text: () => 'Your finance team has found a way to book $4M of development spending outside the cost cap. It is arguable, not clearly legal. The governing body audits every team at the end of the season.',
    options: [
      { label: 'Use it', detail: '$4M of cap room now. About a 35% chance the audit rules against it: $10M fine, 20% less aero testing next year, reputation −8, and the board will not like it.', apply(cw, t, d, ctx) { t.ledger.capSpend -= d.amount; t.capGrey = { season: ctx.season, amount: d.amount }; } },
      { label: 'Stay clean', detail: 'Nothing changes. The board appreciates it (+2).', apply(cw) { board(cw, 2); } },
    ],
  },
  rushUpgrade: {
    title: 'Rush the upgrade?',
    when(cw, t) {
      const p = t.projects.find((x) => x.roundsLeft >= 3 && x.area !== 'future');
      return p ? { uid: p.uid } : null;
    },
    text: (cw, d, name, t) => { const p = t.projects.find((x) => x.uid === d.uid); return p ? `The ${p.area} project could be brought forward to the next race with less validation. It might work brilliantly, or not at all.` : 'An upgrade could be rushed.'; },
    options: [
      { label: 'Rush it', detail: 'Arrives after the next race for $1M extra (cap). Outcome uncertainty +70%.', apply(cw, t, d) { const p = t.projects.find((x) => x.uid === d.uid); if (p) { p.roundsLeft = 1; p.spread *= 1.7; spend(t, 'dev', 1, true); } } },
      { label: 'Keep the schedule', detail: 'Nothing changes.', apply() {} },
    ],
  },
  engineMode: {
    title: 'Turn the engine up?',
    when(cw, t) { return t.car.reliability >= 78 ? {} : null; },
    text: () => 'Engineers believe there is more power available for the next three races, at the cost of the engines\' safety margin.',
    options: [
      { label: 'Turn it up', detail: 'Power +2, reliability −8 for three races.', apply(cw, t, d, ctx) { addTemp(t, { until: until(ctx, 3), car: { power: 2, reliability: -8 }, label: 'Engine turned up' }); } },
      { label: 'Stay safe', detail: 'Nothing changes.', apply() {} },
    ],
  },
  mediaStorm: {
    title: 'Criticism in the press',
    when(cw, t) {
      const d = teamDrivers(cw, t.id).find((x) => x.morale < 42);
      return d ? { driver: d.id } : null;
    },
    text: (cw, d, name) => `${name(d.driver)} has criticised the team in an interview.`,
    options: [
      { label: 'Fine them publicly', detail: 'Driver morale −10; the board approves (+4).', apply(cw, t, d) { morale(byId(cw, d.driver), -10); board(cw, 4); } },
      { label: 'Talk in private', detail: 'Driver morale +8; the board thinks you are soft (−3).', apply(cw, t, d) { morale(byId(cw, d.driver), 8); board(cw, -3); } },
      { label: 'Ignore it', detail: 'Team reputation −2.', apply(cw, t) { t.reputation = clamp(t.reputation - 2, 0, 100); } },
    ],
  },
  sponsorEvent: {
    title: 'A sponsor\'s request',
    when(cw, t) { const s = t.sponsors.find((x) => x.tier === 'title' || x.tier === 'major'); return s ? { sponsor: s.id, name: s.name } : null; },
    text: (cw, d) => `${d.name} want both drivers at a marketing event in race week, which means less time in practice.`,
    options: [
      { label: 'Agree', detail: '+$2M; practice learning −25% at the next race.', apply(cw, t, d, ctx) { earn(t, 'bonus', 2); addTemp(t, { until: until(ctx, 1), learn: 0.75, label: 'Sponsor event' }); } },
      { label: 'Decline', detail: 'Sponsor satisfaction −15 (renewal less likely).', apply(cw, t, d) { const s = t.sponsors.find((x) => x.id === d.sponsor); if (s) s.satisfaction = clamp(s.satisfaction - 15, 0, 100); } },
    ],
  },
  ordersFeud: {
    title: 'Team orders fallout',
    when(cw, t, ctx, record) {
      const o = (record?.orders ?? []).find((x) => x.teamId === t.id && !x.refused);
      return o ? { gave: o.gave, gained: o.gained } : null;
    },
    text: (cw, d, name) => `${name(d.gave)} is furious about giving the place to ${name(d.gained)} and wants assurances.`,
    options: [
      { label: 'Promise it was a one-off', detail: `Morale +6 for the driver who yielded; −3 for the teammate.`, apply(cw, t, d) { morale(byId(cw, d.gave), 6); morale(byId(cw, d.gained), -3); } },
      { label: 'Team first', detail: 'The board approves (+3); morale −4 for the driver who yielded.', apply(cw, t, d) { board(cw, 3); morale(byId(cw, d.gave), -4); } },
    ],
  },
  tunnelFailure: {
    title: 'Wind tunnel failure',
    when(cw, t) { return t.projects.some((p) => p.area === 'aero' || p.area === 'efficiency') ? {} : null; },
    text: () => 'A fan has failed in the wind tunnel. An express repair is expensive; otherwise aero projects slip.',
    options: [
      { label: 'Express repair', detail: '$3M (capital spend, outside the cap).', apply(cw, t) { spend(t, 'capex', 3, false); } },
      { label: 'Normal repair', detail: 'Aero projects are delayed by two races.', apply(cw, t) { for (const p of t.projects) if (p.area === 'aero' || p.area === 'efficiency') p.roundsLeft += 2; } },
    ],
  },
};
export const DILEMMA_KEYS = Object.keys(DILEMMAS);

const byId = (cw, id) => cw.drivers.find((d) => d.id === id) ?? { morale: 60 };

export function addTemp(t, effect) {
  t.temp = [...(t.temp ?? []), effect];
}

/** Drop expired temporary effects (called after each round). */
export function expireTemps(cw, ctx) {
  for (const t of cw.teams) {
    if (!t.temp?.length) continue;
    t.temp = t.temp.filter((e) => e.until.season > ctx.season || (e.until.season === ctx.season && e.until.round > ctx.round));
  }
}

/**
 * After a round: maybe raise a dilemma for the player's team. If one is still open from an
 * earlier round, its last option (the cautious one) is applied: no answer is an answer.
 */
export function maybeDilemma(cw, ctx, record) {
  const p = cw.principal;
  if (!p || p.dismissed) return null;
  const t = teamState(cw, p.teamId);
  if (cw.dilemma) resolveDilemma(cw, cw.dilemma.options.length - 1, ctx, true);
  cw.dilemmaLog ??= [];
  const last = cw.dilemmaLog.at(-1);
  const roundsSince = last ? (ctx.season - last.season) * ctx.rounds + ctx.round - last.round : Infinity;
  if (roundsSince < QUIET_ROUNDS || ctx.round >= ctx.rounds) return null;
  if (rand(cw.seed, P.DILEMMA, ctx.season, ctx.round) > CHANCE) return null;
  const eligible = DILEMMA_KEYS.filter((k) => !cw.dilemmaLog.some((x) => x.type === k && ctx.season - x.season < COOLDOWN_SEASONS))
    .map((k) => ({ k, data: DILEMMAS[k].when(cw, t, ctx, record) })).filter((x) => x.data);
  if (!eligible.length) return null;
  const pick = eligible[Math.floor(rand(cw.seed, P.DILEMMA, ctx.season, ctx.round, 1) * eligible.length)];
  const D = DILEMMAS[pick.k];
  const name = (id) => byId(cw, id).name ?? id;
  cw.dilemma = {
    type: pick.k, season: ctx.season, round: ctx.round, teamId: t.id, data: pick.data, title: D.title,
    text: D.text(cw, pick.data, name, t),
    options: D.options.map((o) => ({ label: o.label, detail: o.detail })),
  };
  cw.dilemmaLog.push({ type: pick.k, title: D.title, season: ctx.season, round: ctx.round, choice: null });
  if (cw.dilemmaLog.length > 200) cw.dilemmaLog.shift();
  return cw.dilemma;
}

/** Apply the player's choice. `fallback` marks an unanswered dilemma resolved by default. */
export function resolveDilemma(cw, choice, ctx, fallback = false) {
  const dl = cw.dilemma;
  if (!dl) return { ok: false, reason: 'Nothing to decide.' };
  const D = DILEMMAS[dl.type];
  const o = D.options[choice];
  if (!o) return { ok: false, reason: 'Unknown option.' };
  const t = teamState(cw, dl.teamId);
  o.apply(cw, t, dl.data, { season: ctx?.season ?? dl.season, round: ctx?.round ?? dl.round });
  const log = cw.dilemmaLog.findLast((x) => x.type === dl.type && x.season === dl.season && x.round === dl.round);
  if (log) { log.choice = choice; log.label = o.label; log.fallback = fallback; }
  news(cw, dl.season, dl.round, `${D.title}: ${o.label.toLowerCase()}${fallback ? ' (no decision taken)' : ''}.`, dl.teamId);
  cw.dilemma = null;
  return { ok: true };
}

/** Season-end audit of any creative cost-cap accounting. Returns true if caught. */
export function auditGreyArea(cw, t, season) {
  if (!t.capGrey || t.capGrey.season !== season) return false;
  t.capGrey = null;
  if (rand(cw.seed, P.DILEMMA, season, 99) >= 0.35) return false;
  spend(t, 'fines', 10, false);
  t.aeroPenalty = Math.min(t.aeroPenalty ?? 1, 0.8);
  t.reputation = clamp(t.reputation - 8, 0, 100);
  news(cw, season, 24, `Audit: ${t.name}'s cost-cap accounting is rejected. $10M fine and reduced aero testing.`, t.id);
  return true;
}
