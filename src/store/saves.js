// Save format, migration and storage adapters (IndexedDB in the browser, memory in tests).
import { hashString } from '../sim/rng.js';
import { normaliseRecord } from '../career/season.js';
import { createCareerWorld, upgradeWorld } from '../career/world.js';
import { startSeason } from '../career/manager.js';

export const SAVE_FORMAT = 'slipstream-save';
export const SAVE_VERSION = 5;
export const SLOTS = ['slot1', 'slot2', 'slot3'];

/** Bring any older career object up to the current shape. Pure. */
export function migrateCareer(c) {
  if (!c) return c;
  const out = { ...c };
  if (!out.version || out.version < 3) {
    out.results = (out.results ?? []).map(normaliseRecord);
    delete out.points; // standings are derived from results now
    out.champions = out.champions ?? [];
    delete out.history;
    if (out.weekend && !out.weekend.format) out.weekend = { ...out.weekend, format: 'standard', version: 2 };
    out.version = 3;
  }
  if (out.version < 4) {
    // Phase 4: the career gains a persistent world (development, money, staff, contracts).
    out.world = createCareerWorld(out.seed, { playerTeamId: out.playerTeamId, identity: out.identity });
    startSeason(out.world, out.season);
    out.phase = 'season';
    out.version = 4;
  }
  if (out.version < 5) {
    // Phase 5: eras, the principal's job, ageing and the compressed results archive.
    out.world = upgradeWorld(structuredClone(out.world), out.playerTeamId);
    out.archive = out.archive ?? [];
    out.version = 5;
  }
  return out;
}

const checksum = (career) => hashString(JSON.stringify(career)).toString(16);

/** Serialise a career for download. */
export function exportCareer(career) {
  return JSON.stringify({ format: SAVE_FORMAT, version: SAVE_VERSION, exported: new Date().toISOString(), checksum: checksum(career), career });
}

/** Parse and verify an exported save. Throws a readable Error on anything wrong. */
export function importCareer(text) {
  let doc;
  try { doc = JSON.parse(text); } catch { throw new Error('This file is not a SLIPSTREAM save (not valid JSON).'); }
  if (doc?.format !== SAVE_FORMAT || !doc.career) throw new Error('This file is not a SLIPSTREAM save.');
  if (doc.version > SAVE_VERSION) throw new Error('This save comes from a newer version of SLIPSTREAM.');
  if (doc.checksum && doc.checksum !== checksum(doc.career)) throw new Error('This save file is damaged or was edited (checksum mismatch).');
  const career = migrateCareer(doc.career);
  if (!career.playerTeamId || !Array.isArray(career.results) || !career.weekend) throw new Error('This save is missing career data.');
  return career;
}

/** One-line description of a career for the slot list. */
export function summarise(career, teamName) {
  return {
    team: teamName, season: career.season, round: career.round,
    races: career.results?.length ?? 0, updated: new Date().toISOString(),
    titles: (career.champions ?? []).filter((c) => c.team === career.playerTeamId).length,
  };
}

// ---------------------------------------------------------------------------- adapters

export function memoryAdapter() {
  const m = new Map();
  return {
    async get(id) { return m.has(id) ? structuredClone(m.get(id)) : null; },
    async put(id, value) { m.set(id, structuredClone(value)); },
    async delete(id) { m.delete(id); },
    async list() { return [...m.entries()].map(([id, v]) => ({ id, ...v.meta })); },
  };
}

export function idbAdapter(dbName = 'slipstream', store = 'saves') {
  const open = () => new Promise((resolve, reject) => {
    const req = indexedDB.open(dbName, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(store);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  const tx = async (mode, fn) => {
    const db = await open();
    return new Promise((resolve, reject) => {
      const t = db.transaction(store, mode);
      const r = fn(t.objectStore(store));
      t.oncomplete = () => { db.close(); resolve(r?.result); };
      t.onerror = () => { db.close(); reject(t.error); };
      t.onabort = () => { db.close(); reject(t.error); };
    });
  };
  return {
    get: (id) => tx('readonly', (s) => s.get(id)).then((v) => v ?? null),
    put: (id, value) => tx('readwrite', (s) => s.put(value, id)),
    delete: (id) => tx('readwrite', (s) => s.delete(id)),
    async list() {
      const out = [];
      for (const id of SLOTS) { const v = await this.get(id); if (v) out.push({ id, ...v.meta }); }
      return out;
    },
  };
}
