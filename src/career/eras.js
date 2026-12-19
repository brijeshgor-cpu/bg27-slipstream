// Regulation eras. Every 5-8 seasons the technical rules are rewritten. The change is announced
// a full season ahead; teams can divert part of that season's (cost-capped) development into
// "next regulations" research, which is banked. At the reset, most of the old car's advantage
// is wiped and each team's new car depends on its banked research, its Technical Director,
// its facilities and some luck. Same rules for every team.
import { rand, gauss, P } from '../sim/rng.js';
import { CAR_KEYS, normaliseField } from './development.js';
import { news } from './world.js';

const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const h = (s) => [...String(s)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 100003, 7);

/** Fraction of each team's advantage over the field average that survives a reset. */
export const CARRY_OVER = 0.3;
/** Car points per unit of banked research. */
export const BANK_VALUE = 0.55;

export function nextEraStart(seed, from) {
  return from + 5 + Math.floor(rand(seed, P.ERA, from, 1) * 4);
}

export function initEra(cw) {
  const from = cw.season ?? 1;
  cw.era = { n: 1, since: from, next: nextEraStart(cw.seed, from), history: [] };
  for (const t of cw.teams) t.eraBank = 0;
  return cw.era;
}

/** True during the season before new regulations (research for next year is open). */
export const researchOpen = (cw, season) => !!cw.era && cw.era.next === season + 1;

/** Called at season end: announce next year's change, or apply it before the new season. */
export function eraSeasonEnd(cw, season) {
  if (!cw.era) initEra(cw);
  const era = cw.era;
  if (era.next <= season) era.next = nextEraStart(cw.seed, season); // older saves joining late
  if (era.next === season + 2) {
    news(cw, season, 24, `New technical regulations confirmed for season ${era.next}. Research for the new cars opens next season.`);
  }
  if (era.next !== season + 1) return null;
  const out = applyReset(cw, season + 1);
  era.history.push({ n: era.n, from: era.since, to: season });
  era.n += 1;
  era.since = season + 1;
  era.next = nextEraStart(cw.seed, season + 1);
  return out;
}

function applyReset(cw, season) {
  const mean = {};
  for (const k of CAR_KEYS) mean[k] = cw.teams.reduce((s, t) => s + t.car[k], 0) / cw.teams.length;
  const report = [];
  for (const t of cw.teams) {
    const td = t.staff.td?.rating ?? 60;
    const fac = (t.facilities.windTunnel + t.facilities.simulator + t.facilities.factory) / 3;
    const luck = gauss(cw.seed, P.ERA, season, h(t.id), 1) * 1.8;
    const concept = (t.eraBank ?? 0) * BANK_VALUE + (td - 65) * 0.08 + (fac - 3) * 0.5 + luck;
    for (const [i, k] of CAR_KEYS.entries()) {
      const tilt = 0.6 + 0.8 * rand(cw.seed, P.ERA, season, h(t.id), 10 + i);
      t.car[k] = clamp(mean[k] + (t.car[k] - mean[k]) * CARRY_OVER + concept * tilt + gauss(cw.seed, P.ERA, season * 10 + i, h(t.id), 2) * 1.1, 40, 99.5);
    }
    report.push({ id: t.id, bank: t.eraBank ?? 0, concept: Math.round(concept * 10) / 10 });
    t.eraBank = 0;
    if (t.projects.length) news(cw, season, 0, `${t.name} scrap ${t.projects.length} unfinished project${t.projects.length > 1 ? 's' : ''} designed for the old rules.`, t.id);
    t.projects = []; // old-rules projects are worthless
  }
  normaliseField(cw.teams, cw.baseline);
  news(cw, season, 0, `A new technical era begins: the order is reshuffled.`);
  return report;
}
