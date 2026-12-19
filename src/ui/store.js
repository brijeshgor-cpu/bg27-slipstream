// App state: settings (localStorage) + careers in IndexedDB save slots with autosave.
import { TEAMS } from '../data/teams.js';
import { DRIVERS, FREE_AGENTS } from '../data/drivers.js';
import { CIRCUITS, DEFAULT_CALENDAR } from '../data/circuits.js';
import { defaultRegulations } from '../sim/regulations.js';
import { createWeekend } from '../sim/weekend-session.js';
import { deriveSeed } from '../sim/rng.js';
import { buildRoundRecord } from '../career/season.js';
import { standings as computeStandings, champions as computeChampions } from '../career/stats.js';
import { createCareerWorld, worldView } from '../career/world.js';
import { startSeason, afterRound, endSeason, finaliseOffseason, acceptJob, resolveDilemma } from '../career/manager.js';
import { compactCareer } from '../career/archive.js';
import {
  idbAdapter, memoryAdapter, migrateCareer, exportCareer, importCareer, summarise, SLOTS,
} from '../store/saves.js';

const SETTINGS_KEY = 'slipstream.settings';
const LEGACY_KEY = 'slipstream.v1';

export const state = {
  settings: { theme: 'dark', autoPause: true, autoEngineer: false, slot: null },
  career: null,
  slots: [],
  saveStatus: 'saved',
};
let db = null;
let timer = null;

export async function init(adapter) {
  try { Object.assign(state.settings, JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}')); } catch { /* defaults */ }
  try { db = adapter ?? (typeof indexedDB !== 'undefined' ? idbAdapter() : memoryAdapter()); await db.list(); } catch { db = memoryAdapter(); }
  // Migrate a Phase 2 save (single career in localStorage) into slot 1.
  try {
    const legacy = JSON.parse(localStorage.getItem(LEGACY_KEY) ?? 'null');
    if (legacy) {
      Object.assign(state.settings, legacy.settings ?? {});
      if (legacy.career && !(await db.get('slot1'))) {
        const career = migrateCareer(legacy.career);
        await db.put('slot1', { meta: summarise(career, teamName(career)), career });
        state.settings.slot = 'slot1';
      }
      localStorage.removeItem(LEGACY_KEY);
    }
  } catch (e) { console.warn('Legacy migration skipped', e); }
  if (state.settings.slot) {
    const rec = await db.get(state.settings.slot);
    state.career = rec ? migrateCareer(rec.career) : null;
    if (!rec) state.settings.slot = null;
  }
  await refreshSlots();
  saveSettings();
}

function teamName(career) {
  const wt = career.world?.teams.find((t) => t.id === career.playerTeamId);
  if (wt) return wt.name;
  return career.identity?.name ?? TEAMS.find((t) => t.id === career.playerTeamId)?.name ?? career.playerTeamId;
}

export async function refreshSlots() {
  const listed = await db.list();
  state.slots = SLOTS.map((id) => listed.find((x) => x.id === id) ?? { id, empty: true });
  return state.slots;
}

function saveSettings() {
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(state.settings)); } catch { /* private mode */ }
}

/** Persist settings now and the active career shortly (debounced autosave). */
export function save() {
  saveSettings();
  if (!state.career || !state.settings.slot) return;
  state.saveStatus = 'saving';
  clearTimeout(timer);
  timer = setTimeout(flush, 400);
}

export async function flush() {
  clearTimeout(timer);
  if (!state.career || !state.settings.slot) return;
  const career = state.career;
  await db.put(state.settings.slot, { meta: summarise(career, teamName(career)), career: JSON.parse(JSON.stringify(career)) });
  state.saveStatus = 'saved';
  await refreshSlots();
}

export async function loadSlot(id) {
  await flush();
  const rec = await db.get(id);
  if (!rec) return false;
  state.career = migrateCareer(rec.career);
  state.settings.slot = id;
  saveSettings();
  return true;
}

export async function deleteSlot(id) {
  await db.delete(id);
  if (state.settings.slot === id) { state.settings.slot = null; state.career = null; }
  saveSettings();
  await refreshSlots();
}

export async function exportSlot(id) {
  if (id === state.settings.slot) await flush();
  const rec = await db.get(id);
  return rec ? { text: exportCareer(rec.career), name: fileName(rec.career) } : null;
}

const fileName = (c) => `slipstream-${teamName(c).toLowerCase().replace(/[^a-z0-9]+/g, '-')}-s${c.season}r${c.round}.json`;

export async function importIntoSlot(id, text) {
  const career = importCareer(text); // throws with a readable message
  await db.put(id, { meta: summarise(career, teamName(career)), career });
  await refreshSlots();
  return career;
}

/** Leave the current career without deleting it (back to the slot picker). */
export async function closeCareer() {
  await flush();
  state.career = null;
  state.settings.slot = null;
  saveSettings();
}

export function firstFreeSlot() {
  return state.slots.find((s) => s.empty)?.id ?? null;
}

// ---------------------------------------------------------------------------- world & career

// The simulation view of the career world is rebuilt only when the world changes.
let viewCache = { key: null, view: null };
export function getWorld() {
  const c = state.career;
  if (c?.world) {
    const key = `${state.settings.slot}|${c.season}|${c.round}|${c.world.mutations ?? 0}`;
    if (viewCache.key !== key || viewCache.world !== c.world) viewCache = { key, world: c.world, view: worldView(c.world) };
    return viewCache.view;
  }
  const teams = TEAMS.map((t) => (c?.identity && t.id === c.playerTeamId ? { ...t, ...c.identity } : t));
  return { teams, drivers: DRIVERS, circuits: CIRCUITS, regs: defaultRegulations() };
}
/** Call after any change to the career world (development, staff, contracts...). */
export function touchWorld() {
  if (state.career?.world) state.career.world.mutations = (state.career.world.mutations ?? 0) + 1;
}

export const calendar = () => DEFAULT_CALENDAR.map((id) => CIRCUITS.find((c) => c.id === id));
export const teamById = (id) => getWorld().teams.find((t) => t.id === id);
const ALL_DRIVERS = [...DRIVERS, ...FREE_AGENTS];
export const driverById = (id) => state.career?.world?.drivers.find((d) => d.id === id)
  ?? state.career?.world?.retired?.find((d) => d.id === id)
  ?? ALL_DRIVERS.find((d) => d.id === id) ?? { id, name: id, retired: true };
export const ROUNDS = DEFAULT_CALENDAR.length;
/** Context for career actions: completed rounds so far this season. */
export const careerCtx = () => ({ season: state.career.season, round: state.career.round - 1, rounds: ROUNDS, playerTeamId: state.career.playerTeamId });
export const playerTeam = () => (state.career ? teamById(state.career.playerTeamId) : null);
export const currentCircuit = () => calendar()[(state.career.round - 1) % calendar().length];

export async function startCareer({ option, teamId, identity, slot, sponsors = null }) {
  const seed = (Date.now() ^ Math.floor(Math.random() * 1e9)) | 0;
  const world = createCareerWorld(seed, { playerTeamId: teamId, identity, sponsors });
  startSeason(world, 1);
  state.career = {
    version: 5, created: new Date().toISOString(), option, playerTeamId: teamId, identity: identity ?? null,
    seed, season: 1, round: 1, results: [], archive: [], champions: [], world, phase: 'season',
  };
  state.career.weekend = newWeekend();
  state.settings.slot = slot ?? firstFreeSlot() ?? 'slot1';
  await flush();
  saveSettings();
}

export function newWeekend() {
  const c = state.career;
  const circuit = currentCircuit();
  return createWeekend({
    seed: deriveSeed(c.seed, c.season * 100 + c.round), circuit, world: getWorld(),
    playerTeamId: c.playerTeamId, round: c.round,
  });
}

/**
 * Bank the finished weekend: championship record, then money, morale, development and AI
 * decisions for every team. After the final round the career enters the off-season.
 */
export function completeRound() {
  const c = state.career;
  const rec = buildRoundRecord(c.weekend, c.season);
  c.results.push(rec);
  afterRound(c.world, rec, { season: c.season, round: c.round, rounds: ROUNDS, playerTeamId: c.playerTeamId, autoPlayer: false });
  if (c.round >= ROUNDS) {
    const w = getWorld();
    const st = computeStandings(c.results, c.season, w.drivers, w.teams);
    const champ = computeChampions(c.results, c.season, w.drivers, w.teams).find((x) => x.season === c.season);
    if (champ) c.champions.push(champ);
    endSeason(c.world, c.season, st.teams.map((t) => t.id), Object.fromEntries(st.teams.map((t) => [t.id, t.pts])), { championTeam: st.drivers[0]?.teamId });
    compactCareer(c, w.drivers, w.teams);
    c.phase = 'offseason';
    c.weekend = null;
  } else {
    c.round += 1;
    c.weekend = newWeekend();
  }
  touchWorld();
  save();
}

/** Leave the off-season: AI market moves, unfilled seats are filled, and the new season starts. */
export function beginSeason() {
  const c = state.career;
  if (c.phase !== 'offseason') return;
  const r = finaliseOffseason(c.world, { playerTeamId: c.playerTeamId, autoPlayer: false, rounds: ROUNDS });
  c.playerTeamId = r.playerTeamId;
  c.season += 1;
  c.round = 1;
  c.phase = 'season';
  touchWorld();
  c.weekend = newWeekend();
  save();
}

export function standings(season = state.career.season) {
  const w = getWorld();
  return computeStandings(state.career.results, season, w.drivers, w.teams, state.career.archive);
}

/** Answer the open Breaking Point dilemma. */
export function decideDilemma(choice) {
  const r = resolveDilemma(state.career.world, choice, careerCtx());
  if (r.ok) { touchWorld(); save(); }
  return r;
}

/** Take a job offer at another team (off-season only). The career follows the principal. */
export function takeJobOffer(teamId) {
  const c = state.career;
  const r = acceptJob(c.world, teamId);
  if (r.ok) { c.playerTeamId = r.teamId; touchWorld(); save(); }
  return r;
}
