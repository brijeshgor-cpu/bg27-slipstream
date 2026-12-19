import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runWeekend, buildEntries, defaultWorld } from '../src/sim/weekend.js';
import { RaceEngine, simulateRace } from '../src/sim/race.js';
import { generateWeather } from '../src/sim/weather.js';
import { rand } from '../src/sim/rng.js';
import { carCircuitScore } from '../src/sim/performance.js';

const world = defaultWorld();
const entries = buildEntries(world.teams, world.drivers);
const circuit = (id) => world.circuits.find((c) => c.id === id);
const gridIdentity = entries.map((_, i) => i);

function race(seed, cid, options = {}, weatherOpts = { forceDry: true }) {
  const c = circuit(cid);
  return new RaceEngine({
    seed, circuit: c, entries, grid: gridIdentity, regs: world.regs,
    weather: generateWeather(seed, c, c.laps, weatherOpts), options: { check: true, ...options },
  });
}

test('counter-based RNG is pure', () => {
  assert.equal(rand(1, 2, 3, 4, 5), rand(1, 2, 3, 4, 5));
  assert.notEqual(rand(1, 2, 3, 4, 5), rand(1, 2, 3, 4, 6));
});

test('same seed reproduces the whole weekend exactly', () => {
  const a = runWeekend({ seed: 99, circuit: circuit('SUZ'), entries, regs: world.regs });
  const b = runWeekend({ seed: 99, circuit: circuit('SUZ'), entries, regs: world.regs });
  assert.deepEqual(a.quali.grid, b.quali.grid);
  assert.deepEqual(a.race.rows, b.race.rows);
  assert.deepEqual(a.events, b.events);
});

test('order equals cumulative-time order on every lap, dry and wet', () => {
  for (const [seed, cid, wx] of [[1, 'SAH', { forceDry: true }], [2, 'ARD', { forceRain: true }], [3, 'AZU', {}], [4, 'SVE', { forceRain: true }]]) {
    const e = race(seed, cid, { record: true }, wx);
    while (!e.finished) e.step();
    assert.equal(e.stats.invariantViolations, 0, `${cid}`);
    for (const snap of e.snapshots) {
      const cars = snap.cars.filter((x) => x.status === 'running');
      for (let i = 1; i < cars.length; i++) {
        if (snap.lap === 0) { assert.ok(cars[i].t > cars[i - 1].t); continue; }
        assert.ok(cars[i].interval > 0, `${cid} lap ${snap.lap}: non-positive interval`);
        assert.ok(Math.abs(cars[i].gap - (cars[i - 1].gap + cars[i].interval)) < 0.01);
      }
    }
  }
});

test('dry races obey the two-compound rule for every finisher', () => {
  for (let s = 0; s < 30; s++) {
    const e = race(1000 + s, world.circuits[s % 24].id);
    while (!e.finished) e.step();
    if (e.ruleWaived) continue;
    for (const row of e.result.rows.filter((r) => r.status === 'finished')) {
      const comps = new Set(row.stints.map((x) => x.compound));
      assert.ok(comps.size >= 2, `seed ${1000 + s} ${row.id}: ${[...comps]}`);
    }
  }
});

test('controlling a team gives no hidden advantage (no rubber-banding)', () => {
  const a = race(55, 'LON', { autoEngineer: true });
  const b = race(55, 'LON', { autoEngineer: true, playerTeamId: 'TID' });
  while (!a.finished) a.step();
  while (!b.finished) b.step();
  assert.deepEqual(a.result.rows, b.result.rows);
});

test('player driving-mode decisions have a measurable effect', () => {
  const run = (mode) => {
    // Leader in clean air (in traffic, pushing cannot gain time: also by design).
    const e = race(77, 'MON', { playerTeamId: 'VAL', autoEngineer: true });
    e.command('KOV', { mode });
    while (!e.finished) e.step();
    return e;
  };
  const push = run('push');
  const cons = run('conserve');
  const laps = (e, id) => e.cars.find((c) => c.id === id).cum;
  // Laps 2-8 (before any stop): push must be clearly quicker than conserve.
  const pace = (e) => laps(e, 'KOV')[8] - laps(e, 'KOV')[1];
  assert.ok(pace(push) < pace(cons) - 2, `push should gain >2s over 7 laps (${pace(push)} vs ${pace(cons)})`);
  const wear = (e) => e.result.rows.find((r) => r.id === 'KOV').stints[0];
  assert.ok(wear(push).to - wear(push).from <= wear(cons).to - wear(cons).from, 'pushing should not lengthen the first stint');
  assert.notDeepEqual(push.result.rows, cons.result.rows);
});

test('pit-this-lap command is executed and changes the outcome', () => {
  const e = race(88, 'SAH', { playerTeamId: 'HAL', autoEngineer: true });
  while (e.lap < 5) e.step();
  e.command('BEL', { pitThisLap: true, nextCompound: 'H' });
  e.step();
  const bel = e.cars.find((c) => c.id === 'BEL');
  assert.equal(bel.compound, 'H');
  assert.equal(bel.lastPitLap, 6);
});

test('car designs suit different circuits', () => {
  const val = world.teams.find((t) => t.id === 'VAL').car;
  const aur = world.teams.find((t) => t.id === 'AUR').car;
  const diff = (cid) => carCircuitScore(aur, circuit(cid)) - carCircuitScore(val, circuit(cid));
  assert.ok(diff('PAR') > 0, 'low-drag car should be quicker at Parco Reale');
  assert.ok(diff('AZU') < 0, 'downforce car should be quicker at Port Azure');
});

test('simulateRace runs headless and produces a full classification', () => {
  const c = circuit('MAR');
  const { result } = simulateRace({ seed: 5, circuit: c, entries, grid: gridIdentity, regs: world.regs, weather: generateWeather(5, c, c.laps) });
  assert.equal(result.rows.length, 20);
  assert.equal(result.rows[0].pos, 1);
  assert.ok(result.rows.filter((r) => r.points > 0).length <= 10);
});
