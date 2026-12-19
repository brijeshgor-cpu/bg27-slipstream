// App state: settings (localStorage) + careers in IndexedDB save slots with autosave.
import { TEAMS } from '../data/teams.js';
import { DRIVERS } from '../data/drivers.js';
import { CIRCUITS, DEFAULT_CALENDAR } from '../data/circuits.js';
import { defaultRegulations } from '../sim/regulations.js';
import { createWeekend } from '../sim/weekend-session.js';
import { deriveSeed } from '../sim/rng.js';
import { buildRoundRecord } from '../career/season.js';
import { standings as computeStandings, champions as computeChampions } from '../career/stats.js';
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

export async function startCareer({ option, teamId, identity, slot }) {
  const seed = (Date.now() ^ Math.floor(Math.random() * 1e9)) | 0;
  state.career = {
    version: 3, created: new Date().toISOString(), option, playerTeamId: teamId, identity: identity ?? null,
    seed, season: 1, round: 1, results: [], champions: [],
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

/** Bank the finished weekend into the championship and move to the next round. */
export function completeRound() {
  const c = state.career;
  c.results.push(buildRoundRecord(c.weekend, c.season));
  if (c.round >= calendar().length) {
    const w = getWorld();
    const champ = computeChampions(c.results, c.season, w.drivers, w.teams).find((x) => x.season === c.season);
    if (champ) c.champions.push(champ);
    c.season += 1;
    c.round = 1;
  } else {
    c.round += 1;
  }
  c.weekend = newWeekend();
  save();
}

export function standings(season = state.career.season) {
  const w = getWorld();
  return computeStandings(state.career.results, season, w.drivers, w.teams);
}
