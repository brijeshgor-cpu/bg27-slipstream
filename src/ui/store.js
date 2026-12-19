// App state: settings + career (Phase 2 minimal career; full save slots/IndexedDB in Phase 3).
import { TEAMS } from '../data/teams.js';
import { DRIVERS } from '../data/drivers.js';
import { CIRCUITS, DEFAULT_CALENDAR } from '../data/circuits.js';
import { defaultRegulations } from '../sim/regulations.js';
import { createWeekend } from '../sim/weekend-session.js';
import { deriveSeed } from '../sim/rng.js';

const KEY = 'slipstream.v1';

export const state = load();

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return JSON.parse(raw);
  } catch { /* ignore corrupt saves */ }
  return { settings: { theme: 'dark', autoPause: true, autoEngineer: false }, career: null };
}

export function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { console.warn('Save failed', e); }
}

export function resetCareer() {
  state.career = null;
  save();
}

/** World with the player's identity overrides applied. */
export function getWorld() {
  const c = state.career;
  const teams = TEAMS.map((t) => (c?.identity && t.id === c.playerTeamId ? { ...t, ...c.identity } : t));
  return { teams, drivers: DRIVERS, circuits: CIRCUITS, regs: defaultRegulations() };
}

export const calendar = () => DEFAULT_CALENDAR.map((id) => CIRCUITS.find((c) => c.id === id));
export const teamById = (id) => getWorld().teams.find((t) => t.id === id);
export const driverById = (id) => DRIVERS.find((d) => d.id === id);
export const playerTeam = () => (state.career ? teamById(state.career.playerTeamId) : null);
export const currentCircuit = () => calendar()[(state.career.round - 1) % calendar().length];

export function startCareer({ option, teamId, identity }) {
  const seed = (Date.now() ^ Math.floor(Math.random() * 1e9)) | 0;
  state.career = {
    created: new Date().toISOString(), option, playerTeamId: teamId, identity: identity ?? null,
    seed, season: 1, round: 1,
    points: { drivers: {}, teams: {} },
    results: [],
  };
  state.career.weekend = newWeekend();
  save();
}

export function newWeekend() {
  const c = state.career;
  const circuit = currentCircuit();
  return createWeekend({
    seed: deriveSeed(c.seed, c.season * 100 + c.round), circuit, world: getWorld(),
    playerTeamId: c.playerTeamId, round: c.round,
  });
}

/** Bank the finished race into the championship and move to the next round. */
export function completeRound() {
  const c = state.career;
  const ws = c.weekend;
  const res = ws.result;
  for (const row of res.rows) {
    c.points.drivers[row.id] = (c.points.drivers[row.id] ?? 0) + row.points;
    c.points.teams[row.teamId] = (c.points.teams[row.teamId] ?? 0) + row.points;
  }
  c.results.push({
    season: c.season, round: c.round, circuitId: ws.circuitId,
    grid: ws.quali.times.map((q) => q.id),
    rows: res.rows.map((r) => ({ pos: r.pos, id: r.id, teamId: r.teamId, grid: r.grid, status: r.status, reason: r.reason ?? null, points: r.points, stops: r.stops, gap: r.gap, lapsDown: r.lapsDown ?? 0 })),
    fastest: res.fastest,
  });
  const cal = calendar();
  if (c.round >= cal.length) {
    c.season += 1;
    c.round = 1;
    c.history = c.history ?? [];
    c.history.push(standings());
    c.points = { drivers: {}, teams: {} };
  } else {
    c.round += 1;
  }
  c.weekend = newWeekend();
  save();
}

export function standings() {
  const c = state.career;
  const drivers = DRIVERS.map((d) => ({ id: d.id, teamId: d.teamId, pts: c.points.drivers[d.id] ?? 0 }))
    .sort((a, b) => b.pts - a.pts || winsOf(b.id) - winsOf(a.id));
  const teams = getWorld().teams.map((t) => ({ id: t.id, pts: c.points.teams[t.id] ?? 0 })).sort((a, b) => b.pts - a.pts);
  return { season: c.season, drivers, teams };
}

function winsOf(id) {
  return state.career.results.filter((r) => r.season === state.career.season && r.rows[0]?.id === id).length;
}
