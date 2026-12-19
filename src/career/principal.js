// Team principals and boards. Every team's board judges its principal against the target it
// set (where the car should finish), money and rule breaches. The player is a principal like
// any other: lose the board's confidence and you are dismissed; do well and other teams call.
// AI principals are represented by each team's management rating (mgmt): when an AI board
// loses patience, or a principal retires or is poached, a new one arrives with a new rating.
import { rand, gauss, P } from '../sim/rng.js';
import { attractiveness } from './market.js';
import { news, teamState } from './world.js';

const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const h = (s) => [...String(s)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 100003, 7);
export const DISMISS_BELOW = 25;

export function initPrincipal(cw, playerTeamId) {
  if (!playerTeamId) return null;
  cw.principal = {
    teamId: playerTeamId, reputation: 50, confidence: 70, seasonsAtTeam: 0, seasons: 0,
    titles: 0, wins: 0, dismissed: false, history: [], offers: [],
  };
  return cw.principal;
}

/** The board's verdict on one season. Same formula for the player and AI boards. */
export function boardDelta({ target, pos, cash, breached, champion, firstSeason }) {
  let d = clamp((target - pos) * 6, -30, 24);
  if (cash < 5) d -= 8;
  if (breached) d -= 10;
  if (champion) d += 12;
  if (firstSeason && d < 0) d *= 0.5; // a new principal gets some grace
  return d;
}

/**
 * Season-end boards: the player's confidence and reputation, AI principal turnover.
 * teamOrder: constructors' order; championTeam: drivers' champion's team.
 */
export function boardsSeasonEnd(cw, season, teamOrder, { championTeam, breaches = {} }) {
  for (const t of cw.teams) {
    const pos = teamOrder.indexOf(t.id) + 1;
    const input = { target: t.expectation, pos, cash: t.cash, breached: !!breaches[t.id], champion: championTeam === t.id };
    const p = cw.principal;
    if (p && t.id === p.teamId && !p.dismissed) {
      input.firstSeason = p.seasonsAtTeam === 0;
      const d = boardDelta(input);
      p.confidence = clamp(p.confidence + (65 - p.confidence) * 0.15 + d, 0, 100);
      p.reputation = clamp(p.reputation + clamp((t.expectation - pos) * 2.5, -10, 10) + (input.champion ? 8 : 0) + (pos === 1 ? 4 : 0), 0, 100);
      p.seasons += 1; p.seasonsAtTeam += 1;
      if (input.champion) p.titles += 1;
      p.history.push({ season, teamId: t.id, target: t.expectation, pos, confidence: Math.round(p.confidence), reputation: Math.round(p.reputation), title: input.champion ? 1 : 0 });
      if (p.history.length > 300) p.history.shift();
      if (p.confidence < DISMISS_BELOW) {
        p.dismissed = true;
        news(cw, season, 24, `The ${t.name} board has dismissed you after finishing P${pos} (target P${t.expectation}).`, t.id);
      } else if (p.confidence < 40) {
        news(cw, season, 24, `Warning from the ${t.name} board: results must improve next season.`, t.id);
      }
      continue;
    }
    // AI board.
    t.board = clamp((t.board ?? 65) + (65 - (t.board ?? 65)) * 0.15 + boardDelta({ ...input, firstSeason: (t.principalSeasons ?? 3) === 0 }), 0, 100);
    t.principalSeasons = (t.principalSeasons ?? 3) + 1;
    // Principals also retire or get poached now and then (more often after long tenures).
    const leaves = rand(cw.seed, P.BOARD, season, h(t.id), 1) < 0.04 + Math.max(0, t.principalSeasons - 8) * 0.015;
    if (t.board < DISMISS_BELOW || leaves) {
      const mgmt = Math.round(clamp(68 + gauss(cw.seed, P.BOARD, season, h(t.id), 2) * 13, 45, 97));
      news(cw, season, 24, t.board < DISMISS_BELOW
        ? `${t.name} replace their team principal after finishing P${pos}.`
        : `${t.name}'s team principal moves on after ${t.principalSeasons} seasons.`, t.id);
      t.mgmt = mgmt; t.board = 65; t.principalSeasons = 0;
    }
  }
}

/** Job offers for the player this off-season. Dismissed principals always get at least two. */
export function jobOffers(cw, season) {
  const p = cw.principal;
  if (!p) return [];
  const others = cw.teams.filter((t) => t.id !== p.teamId);
  const offers = [];
  for (const t of others) {
    const appeal = attractiveness(t);
    const reach = p.reputation + (p.dismissed ? 5 : 22);
    const unhappy = (t.board ?? 65) < 45;
    const roll = rand(cw.seed, P.BOARD, season, h(t.id), 3);
    if (appeal <= reach && (unhappy ? roll < 0.75 : roll < 0.18)) offers.push(t);
  }
  if (p.dismissed && offers.length < 2) {
    for (const t of [...others].sort((a, b) => attractiveness(a) - attractiveness(b))) {
      if (offers.length >= 2) break;
      if (!offers.includes(t)) offers.push(t);
    }
  }
  return offers.sort((a, b) => attractiveness(b) - attractiveness(a)).slice(0, 3)
    .map((t) => ({ teamId: t.id, name: t.name, lastPos: t.lastPos, appeal: Math.round(attractiveness(t)), cash: Math.round(t.cash) }));
}

/** Move the player to another team (from an offer). Returns the new team id. */
export function takeJob(cw, teamId, season) {
  const p = cw.principal;
  const from = teamState(cw, p.teamId);
  const to = teamState(cw, teamId);
  if (!to || to.id === p.teamId) return null;
  if (!p.offers.some((o) => o.teamId === teamId)) return null;
  // The AI principal at the new team moves to your old team.
  from.mgmt = to.mgmt; from.board = 65; from.principalSeasons = 0;
  to.board = 65;
  news(cw, season, 0, `You join ${to.name} as team principal${p.dismissed ? '' : `, leaving ${from.name}`}.`, to.id);
  p.teamId = to.id; p.confidence = 65; p.seasonsAtTeam = 0; p.dismissed = false; p.offers = [];
  return to.id;
}

/**
 * Legacy: what your career amounts to. Beating targets counts more than finishing high with a
 * car that should; titles count most; scandals cost. Same history, same score.
 */
export function legacyScore(p) {
  if (!p) return { score: 0, tier: LEGACY_TIERS[0].label, parts: {} };
  const parts = { seasons: 0, overachievement: 0, constructors: 0, drivers: 0, scandals: 0 };
  for (const h of p.history) {
    parts.seasons += 5;
    parts.overachievement += 8 * (h.target - h.pos);
    if (h.pos === 1) parts.constructors += 60;
    if (h.title) parts.drivers += 80;
  }
  parts.scandals = -25 * (p.scandals ?? 0);
  const score = Math.round(Object.values(parts).reduce((a, b) => a + b, 0));
  const tier = [...LEGACY_TIERS].reverse().find((x) => score >= x.min).label;
  return { score, tier, parts };
}
export const LEGACY_TIERS = [
  { min: -Infinity, label: 'Unproven' }, { min: 100, label: 'Respected' }, { min: 300, label: 'Race winner' },
  { min: 600, label: 'Champion maker' }, { min: 1000, label: 'Legend of the paddock' },
];
