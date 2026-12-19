// Phase 4: development, cost cap, staff, facilities, contracts, morale, AI parity.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCareerWorld, worldView, teamState, teamDrivers } from '../src/career/world.js';
import {
  startSeason, startProject, afterRound, endSeason, finaliseOffseason, startUpgrade, hireStaff,
  offerContract, releaseDriver,
} from '../src/career/manager.js';
import { quote, headroom, realise } from '../src/career/development.js';
import { cap, capHeadroom, UPGRADE_ROUNDS, upgradeCost } from '../src/career/finance.js';
import { acceptChance, salaryDemand, updateMorale } from '../src/career/market.js';
import { runCareer } from '../src/career/headless.js';
import { migrateCareer, exportCareer, importCareer } from '../src/store/saves.js';
import { defaultRegulations } from '../src/sim/regulations.js';
import { RaceEngine } from '../src/sim/race.js';
import { defaultWorld } from '../src/sim/weekend.js';
import { createWeekend, runQualifying, raceConfig, raceBriefing } from '../src/sim/weekend-session.js';

const regs = defaultRegulations();
const fresh = () => { const cw = createCareerWorld(42, { playerTeamId: 'TID' }); startSeason(cw, 1); return cw; };
const ctx = (round = 0) => ({ season: 1, round, rounds: 24, playerTeamId: 'TID', autoPlayer: false });
const emptyRecord = (cw) => ({ race: [], orders: [] });

test('a project costs cash and cap room now, and delivers seeded gains after its duration', () => {
  const cw = fresh();
  const t = teamState(cw, 'TID');
  const cash = t.cash;
  const before = { ...t.car };
  const r = startProject(cw, 'TID', 'aero', 'major', ctx(0));
  assert.ok(r.ok, r.reason);
  assert.ok(Math.abs(t.cash - (cash - r.project.cost)) < 1e-9);
  assert.ok(t.ledger.capSpend >= r.project.cost);
  for (let i = 1; i <= r.project.rounds; i++) afterRound(cw, emptyRecord(cw), { ...ctx(i), playerTeamId: 'TID' });
  assert.equal(t.projects.length, 0);
  assert.equal(t.devLog[0].area, 'aero');
  const { gains } = realise(r.project, cw.seed);
  assert.ok(Math.abs(t.car.downforce - before.downforce - gains.downforce) < 1e-6, 'gain applied exactly as realised');
});

test('diminishing returns: the same project finds less on a car near the limit', () => {
  assert.ok(headroom(95) < headroom(88) && headroom(88) < headroom(78));
  const cw = fresh();
  const t = teamState(cw, 'TID');
  const low = quote(t, 'aero', 'major', regs).expected.downforce;
  t.car.downforce = 94;
  const high = quote(t, 'aero', 'major', regs).expected.downforce;
  assert.ok(high < low * 0.3);
});

test('better technical staff and facilities raise expected gains; the cap limits spending', () => {
  const cw = fresh();
  const t = teamState(cw, 'TID');
  const base = quote(t, 'chassis', 'major', regs).expected.mechGrip;
  t.staff.td.rating = 92;
  t.facilities.simulator = 5;
  assert.ok(quote(t, 'chassis', 'major', regs).expected.mechGrip > base * 1.25);
  // Exhaust the cap: a project that does not fit is refused.
  t.cash = 500;
  t.facilities.factory = 5;
  let refused = null;
  for (let i = 0; i < 30 && !refused; i++) {
    const r = startProject(cw, 'TID', ['aero', 'efficiency', 'power', 'chassis', 'tyres', 'reliability'][i % 6], 'concept', ctx(0));
    if (!r.ok) refused = r.reason;
    t.projects.length = 0; // free the slot, keep the spend
  }
  assert.match(refused, /cost cap/);
  assert.ok(t.ledger.capSpend <= cap(regs) + 1e-9);
  assert.ok(capHeadroom(t, regs, 24, 24) < quote(t, 'aero', 'concept', regs).cost);
});

test('facility construction is paid from cash outside the cap and completes after its build time', () => {
  const cw = fresh();
  const t = teamState(cw, 'TID');
  t.cash = 100;
  const lvl = t.facilities.windTunnel;
  const capBefore = t.ledger.capSpend;
  assert.ok(startUpgrade(cw, 'TID', 'windTunnel', ctx(0)).ok);
  assert.ok(Math.abs(t.cash - (100 - upgradeCost(lvl))) < 1e-9);
  assert.equal(t.ledger.capSpend, capBefore);
  for (let i = 1; i <= UPGRADE_ROUNDS; i++) afterRound(cw, emptyRecord(cw), { ...ctx(i) });
  assert.equal(t.facilities.windTunnel, lvl + 1);
});

test('contracts: more money raises acceptance; offers are deterministic; seats are always filled', () => {
  const cw = fresh();
  const t = teamState(cw, 'TID');
  const d = cw.drivers.find((x) => x.id === 'KAH');
  const demand = salaryDemand(d, t);
  assert.ok(acceptChance(d, t, { salary: demand * 1.4, years: 2 }) > acceptChance(d, t, { salary: demand, years: 2 }));
  assert.ok(acceptChance(d, t, { salary: demand, years: 2 }) > acceptChance(d, t, { salary: demand * 0.6, years: 2 }));
  // Off-season market.
  endSeason(cw, 1, cw.teams.map((x) => x.id));
  const a = JSON.parse(JSON.stringify(cw));
  const r1 = offerContract(cw, 'TID', 'KAH', { salary: demand, years: 2 }, { season: 2 });
  assert.match(r1.reason ?? '', /Both seats|rejected|signs|^$/);
  const r2 = offerContract(a, 'TID', 'KAH', { salary: demand, years: 2 }, { season: 2 });
  assert.equal(r1.ok, r2.ok);
  const mine = teamDrivers(cw, 'TID');
  const rel = releaseDriver(cw, 'TID', mine[0].id, { season: 2 });
  assert.ok(rel.ok);
  finaliseOffseason(cw, { playerTeamId: 'TID' });
  for (const team of cw.teams) assert.equal(teamDrivers(cw, team.id).length, 2, team.id);
});

test('morale: giving up a place under team orders hurts, and confidence follows morale', () => {
  const cw = fresh();
  const [a, b] = teamDrivers(cw, 'KES');
  const conf = a.confidence;
  const rec = {
    race: [{ id: b.id, teamId: 'KES', pos: 5, points: 10 }, { id: a.id, teamId: 'KES', pos: 6, points: 8 }],
    orders: [{ teamId: 'KES', gave: a.id, gained: b.id, refused: false }],
  };
  const m0 = a.morale;
  updateMorale(cw.drivers, rec, { KES: 7.5 });
  assert.ok(a.morale < m0 - 4);
  assert.ok(b.morale > m0);
  assert.ok(a.confidence < conf);
});

test('unhappy drivers are likelier to refuse a swap order (engine)', () => {
  const world = defaultWorld();
  const circuit = world.circuits.find((c) => c.id === 'MON') ?? world.circuits[0];
  let refusedHappy = 0;
  let refusedSad = 0;
  for (let seed = 1; seed <= 40; seed++) {
    for (const morale of [80, 10]) {
      const drivers = world.drivers.map((d) => ({ ...d, morale }));
      const w = { ...world, drivers };
      const ws = createWeekend({ seed, circuit, world: w, playerTeamId: 'KES' });
      runQualifying(ws, w, circuit);
      raceBriefing(ws, w, circuit);
      const e = new RaceEngine(raceConfig(ws, w, circuit, {}, { autoEngineer: true }));
      const ids = e.cars.filter((c) => c.team.id === 'KES').map((c) => c.id);
      while (!e.finished) {
        if (e.lap % 6 === 3) e.command(ids[0], { teamOrder: 'swap' });
        e.step();
      }
      const n = e.stats.orders.filter((o) => o.refused).length;
      if (morale === 80) refusedHappy += n; else refusedSad += n;
    }
  }
  assert.ok(refusedSad > refusedHappy, `${refusedSad} vs ${refusedHappy}`);
});

test('AI parity: an auto-managed player team evolves exactly like an AI team', () => {
  // Same race weekends (the weekend's player team is held fixed), management differs only in
  // who is labelled the player: the career layer must not care.
  const a = runCareer({ seed: 5, seasons: 2, playerTeamId: null, weekendPlayer: 'COR' });
  const b = runCareer({ seed: 5, seasons: 2, playerTeamId: 'COR', autoPlayer: true, principal: false });
  assert.deepEqual(a.cw.teams, b.cw.teams);
  assert.deepEqual(a.champions, b.champions);
});

test('ledger reconciles every season; the world survives export/import and migration', () => {
  const { cw } = runCareer({ seed: 9, seasons: 3 });
  for (const t of cw.teams) {
    for (const h of t.history) {
      const inc = Object.values(h.income).reduce((x, y) => x + y, 0);
      const out = Object.values(h.spend).reduce((x, y) => x + y, 0);
      assert.ok(Math.abs(h.startCash + inc - out - h.cash) < 0.06, `${t.id} S${h.season}`);
    }
  }
  const career = { version: 5, playerTeamId: 'KES', seed: 9, season: 4, round: 1, results: [], archive: [], champions: [], world: cw, phase: 'season', weekend: { stage: 'FP1', format: 'standard' } };
  assert.deepEqual(importCareer(exportCareer(career)), career);
  const v3 = migrateCareer({ version: 3, playerTeamId: 'COR', seed: 3, season: 2, round: 5, results: [], champions: [], weekend: { stage: 'FP1', format: 'standard' } });
  assert.equal(v3.version, 5);
  assert.ok(v3.world.era && v3.world.principal && Array.isArray(v3.world.retired));
  assert.equal(v3.world.teams.length, 10);
  assert.equal(v3.phase, 'season');
  assert.ok(worldView(v3.world).teams.every((t) => t.ops.learn > 0));
});
