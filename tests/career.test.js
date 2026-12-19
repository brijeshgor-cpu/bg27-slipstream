// Phase 3: sprint weekends, season records, statistics, saves and race resume.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaultWorld } from '../src/sim/weekend.js';
import { createWeekend, autoComplete, runQualifying, raceBriefing, raceConfig } from '../src/sim/weekend-session.js';
import { sprintLaps, sprintRegs } from '../src/sim/regulations.js';
import { RaceEngine } from '../src/sim/race.js';
import { replayRace } from '../src/sim/replay.js';
import { buildRoundRecord, normaliseRecord } from '../src/career/season.js';
import { standings, careerStats, champions } from '../src/career/stats.js';
import { exportCareer, importCareer, migrateCareer, memoryAdapter } from '../src/store/saves.js';
import { deriveSeed } from '../src/sim/rng.js';
import { DEFAULT_CALENDAR } from '../src/data/circuits.js';
import * as store from '../src/ui/store.js';

const world = defaultWorld();
const byId = (id) => world.circuits.find((c) => c.id === id);
const sprintCircuit = world.circuits.find((c) => c.sprint);

function runRounds(n, seed = 77) {
  const results = [];
  for (let i = 0; i < n; i++) {
    const circuit = byId(DEFAULT_CALENDAR[i % DEFAULT_CALENDAR.length]);
    const ws = createWeekend({ seed: deriveSeed(seed, i), circuit, world, playerTeamId: 'KES', round: i + 1 });
    autoComplete(ws, world, circuit);
    results.push(buildRoundRecord(ws, 1));
  }
  return results;
}

test('sprint weekends: sprint distance, sprint points to the top eight, no two-compound rule', () => {
  assert.ok(sprintCircuit, 'calendar has sprint rounds');
  const ws = createWeekend({ seed: 99, circuit: sprintCircuit, world, playerTeamId: 'KES' });
  assert.equal(ws.format, 'sprint');
  autoComplete(ws, world, sprintCircuit);
  const sp = ws.sprintResult;
  assert.ok(sp && ws.result, 'both sprint and Grand Prix were run');
  const laps = sprintLaps(world.regs, sprintCircuit);
  assert.ok(laps * sprintCircuit.lengthKm >= 100 && laps < sprintCircuit.laps / 2);
  assert.equal(sprintRegs(world.regs, sprintCircuit).mandatoryTwoCompounds, false);
  // Dry sprint: nobody needs to stop, and nobody is penalised for not doing so.
  if (!ws.sprintWeather.rain.some((r) => r > 0.2)) {
    const finishers = sp.rows.filter((r) => r.pos);
    assert.ok(finishers.filter((r) => r.stops === 0).length >= finishers.length * 0.7, 'most sprint finishers run without stopping');
  }
  const pts = world.regs.sprintPoints;
  for (const r of sp.rows) assert.equal(r.points, r.pos && r.pos <= pts.length ? pts[r.pos - 1] : 0);
  assert.equal(pts.length, 8);
  assert.equal(sp.rows.filter((r) => r.points > 0).length, Math.min(8, sp.rows.filter((r) => r.pos).length));
  // The Grand Prix carries full points and its own grid from Sunday-format qualifying.
  assert.ok(ws.result.rows[0].points >= world.regs.points[0]);
  assert.notDeepEqual(ws.sq.grid, ws.quali.grid);
  const rec = buildRoundRecord(ws, 1);
  assert.equal(rec.format, 'sprint');
  assert.equal(rec.sprint.length, 20);
});

test('season standings and statistics reconcile exactly with race results', () => {
  const results = runRounds(8); // includes sprint rounds 5 and 6
  assert.ok(results.some((r) => r.sprint));
  const st = standings(results, 1, world.drivers, world.teams);
  const allRows = results.flatMap((r) => [...r.race, ...(r.sprint ?? [])]);
  const total = allRows.reduce((s, r) => s + r.points, 0);
  assert.equal(st.drivers.reduce((s, d) => s + d.pts, 0), total);
  assert.equal(st.teams.reduce((s, t) => s + t.pts, 0), total);
  for (const t of st.teams) {
    assert.equal(t.pts, st.drivers.filter((d) => d.teamId === t.id).reduce((s, d) => s + d.pts, 0), `team ${t.id}`);
  }
  for (const d of st.drivers) {
    assert.equal(d.pts, allRows.filter((r) => r.id === d.id).reduce((s, r) => s + r.points, 0), `driver ${d.id}`);
    assert.equal(d.wins, results.filter((r) => r.race[0].id === d.id && r.race[0].pos === 1).length);
  }
  // Sorted with countback.
  for (let i = 1; i < st.drivers.length; i++) assert.ok(st.drivers[i - 1].pts >= st.drivers[i].pts);
  const stats = careerStats(results, { season: 1 });
  for (const d of st.drivers) assert.equal(stats.find((x) => x.id === d.id)?.points ?? 0, d.pts);
  assert.equal(stats.reduce((s, x) => s + x.wins, 0), results.length);
  assert.equal(stats.reduce((s, x) => s + x.poles, 0), results.length);
  assert.equal(stats.reduce((s, x) => s + x.starts, 0), results.length * 20);
  const ch = champions(results, 1, world.drivers, world.teams);
  assert.equal(ch[0].driver, st.drivers[0].id);
});

test('countback breaks a points tie on Grand Prix finishes', () => {
  const row = (id, teamId, pos, points) => ({ id, teamId, pos, points, status: 'finished', grid: pos, stops: 1 });
  const results = [
    { season: 1, round: 1, race: [row('A', 'T1', 1, 25), row('B', 'T2', 2, 18)], sprint: null },
    { season: 1, round: 2, race: [row('B', 'T2', 1, 25), row('A', 'T1', 3, 15)], sprint: [row('A', 'T1', 1, 3)] },
  ];
  const st = standings(results, 1, [], []);
  assert.equal(st.drivers[0].pts, st.drivers[1].pts); // 43 v 43
  // Both have one win; B has a 2nd place, A a 3rd -> B ahead.
  assert.equal(st.drivers[0].id, 'B');
});

test('save export/import round-trips exactly and rejects tampering', () => {
  const career = { version: 4, playerTeamId: 'KES', identity: null, seed: 5, season: 1, round: 3, results: runRounds(2), champions: [], weekend: { stage: 'FP1', format: 'standard' } };
  const text = exportCareer(career);
  assert.deepEqual(importCareer(text), career);
  const doc = JSON.parse(text);
  doc.career.results[0].race[0].points = 99;
  assert.throws(() => importCareer(JSON.stringify(doc)), /checksum/);
  assert.throws(() => importCareer('not json'), /not valid JSON/);
  assert.throws(() => importCareer('{"format":"other"}'), /not a SLIPSTREAM save/);
});

test('Phase 2 careers migrate: results normalised, stored points dropped', () => {
  const old = {
    playerTeamId: 'COR', season: 1, round: 2, seed: 1, points: { drivers: { X: 25 } },
    results: [{ season: 1, round: 1, circuitId: 'KOV', rows: [{ pos: 1, id: 'X', teamId: 'COR', points: 25, status: 'finished' }] }],
    weekend: { stage: 'FP1' },
  };
  const m = migrateCareer(old);
  assert.equal(m.version, 4);
  assert.equal(m.world.teams.length, 10);
  assert.equal(m.points, undefined);
  assert.equal(m.results[0].race[0].id, 'X');
  assert.equal(m.weekend.format, 'standard');
  assert.deepEqual(m.champions, []);
  assert.equal(normaliseRecord(m.results[0]), m.results[0]);
});

test('race resume: replaying saved commands reproduces the uninterrupted race exactly', () => {
  const circuit = byId('SUZ');
  const ws = createWeekend({ seed: 3131, circuit, world, playerTeamId: 'KES' });
  runQualifying(ws, world, circuit);
  raceBriefing(ws, world, circuit);
  const cfg = () => JSON.parse(JSON.stringify(raceConfig(ws, world, circuit, {}, { autoEngineer: true })));
  const [d1, d2] = ws.briefing.drivers.map((d) => d.driverId);
  const script = { 4: [[d1, { mode: 'push' }]], 9: [[d2, { pitThisLap: true, nextCompound: 'H' }]], 14: [[d1, { teamOrder: 'hold' }], [d1, { mode: 'conserve' }]] };

  // Uninterrupted run, logging commands the way the UI does.
  const live = new RaceEngine(cfg());
  const log = [];
  while (!live.finished) {
    for (const [id, cmd] of script[live.lap] ?? []) { live.command(id, { ...cmd }); log.push({ at: live.lap, driverId: id, cmd }); }
    live.step();
  }
  // "Reload" at lap 20, then continue to the flag.
  const { engine } = replayRace(cfg(), log, 20, { collect: false });
  assert.equal(engine.lap, 20);
  while (!engine.finished) engine.step();
  assert.deepEqual(engine.result.rows, live.result.rows);
  assert.ok(engine.events.some((e) => e.type === 'team_orders'), 'team order survived the replay');
});

test('store: save slots load back identical, with derived standings and champions', async () => {
  await store.init(memoryAdapter());
  await store.startCareer({ option: 'contender', teamId: 'VAL', slot: 'slot2' });
  const { state } = store;
  for (let i = 0; i < 3; i++) {
    autoComplete(state.career.weekend, store.getWorld(), store.currentCircuit());
    store.completeRound();
  }
  assert.equal(state.career.round, 4);
  assert.equal(state.career.results.length, 3);
  await store.flush();
  const snapshot = JSON.parse(JSON.stringify(state.career));
  await store.closeCareer();
  assert.equal(state.career, null);
  assert.ok(await store.loadSlot('slot2'));
  assert.deepEqual(state.career, snapshot);
  const st = store.standings();
  assert.equal(st.drivers.reduce((s, d) => s + d.pts, 0), snapshot.results.flatMap((r) => [...r.race, ...(r.sprint ?? [])]).reduce((s, r) => s + r.points, 0));
  const slots = await store.refreshSlots();
  assert.equal(slots.find((s) => s.id === 'slot2').round, 4);
  assert.ok(slots.find((s) => s.id === 'slot1').empty);
  const exp = await store.exportSlot('slot2');
  await store.importIntoSlot('slot3', exp.text);
  assert.ok(await store.loadSlot('slot3'));
  assert.deepEqual(state.career, snapshot);
  await store.deleteSlot('slot3');
  assert.equal(state.career, null);
});

test('season rollover crowns champions and starts season 2', async () => {
  await store.init(memoryAdapter());
  await store.startCareer({ option: 'struggling', teamId: 'COR', slot: 'slot1' });
  const { state } = store;
  while (state.career.phase === 'season') {
    autoComplete(state.career.weekend, store.getWorld(), store.currentCircuit());
    store.completeRound();
  }
  assert.equal(state.career.phase, 'offseason');
  assert.equal(state.career.weekend, null);
  store.beginSeason();
  assert.equal(state.career.season, 2);
  assert.equal(state.career.round, 1);
  assert.ok(state.career.weekend);
  assert.equal(state.career.champions.length, 1);
  const st1 = store.standings(1);
  assert.equal(state.career.champions[0].driver, st1.drivers[0].id);
  assert.equal(store.standings(2).drivers.every((d) => d.pts === 0), true);
  assert.equal(state.career.results.filter((r) => r.sprint).length, 6);
});
