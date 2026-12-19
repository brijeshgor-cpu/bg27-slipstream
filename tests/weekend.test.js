import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaultWorld } from '../src/sim/weekend.js';
import {
  createWeekend, runPractice, runQualifying, raceBriefing, raceConfig, setupDeficit, planRate, PROGRAMMES,
} from '../src/sim/weekend-session.js';
import { simulateRace } from '../src/sim/race.js';

const world = defaultWorld();
const circuit = world.circuits.find((c) => c.id === 'SUZ');
const fresh = () => createWeekend({ seed: 4242, circuit, world, playerTeamId: 'KES' });

test('weekend state is JSON-serialisable and survives a round-trip', () => {
  const ws = fresh();
  runPractice(ws, world, circuit, 'race');
  const copy = JSON.parse(JSON.stringify(ws));
  runPractice(ws, world, circuit, 'setup');
  runPractice(copy, world, circuit, 'setup');
  assert.deepEqual(ws.practice[1], copy.practice[1]);
});

test('set-up programme removes more deficit than balanced', () => {
  const a = fresh(); const b = fresh();
  for (let i = 0; i < 3; i++) { runPractice(a, world, circuit, 'setup'); runPractice(b, world, circuit, 'balanced'); }
  assert.ok(setupDeficit(a, circuit, 'KES') < setupDeficit(b, circuit, 'KES') - 0.03);
});

test('tyre programme sharpens the degradation estimate', () => {
  const a = fresh(); const b = fresh();
  for (let i = 0; i < 3; i++) { runPractice(a, world, circuit, 'tyres'); runPractice(b, world, circuit, 'quali'); }
  assert.ok(Math.abs(planRate(a, world, 'KES') - 1) <= Math.abs(planRate(b, world, 'KES') - 1));
  assert.ok(a.knowledge.KES.tyres > b.knowledge.KES.tyres);
});

test('AI teams follow the same practice rules regardless of the player', () => {
  const a = fresh(); const b = fresh();
  for (let i = 0; i < 3; i++) { runPractice(a, world, circuit, 'setup'); runPractice(b, world, circuit, 'quali'); }
  assert.deepEqual(a.knowledge.VAL, b.knowledge.VAL);
});

test('briefing offers strategies and the chosen one is raced', () => {
  const ws = fresh();
  for (const p of Object.keys(PROGRAMMES).slice(0, 3)) runPractice(ws, world, circuit, p);
  runQualifying(ws, world, circuit);
  const br = raceBriefing(ws, world, circuit);
  assert.equal(br.drivers.length, 2);
  const d = br.drivers[0];
  assert.ok(d.options.length >= 2);
  const pick = d.options[d.options.length - 1];
  const { result } = simulateRace(raceConfig(ws, world, circuit, { [d.driverId]: pick }));
  const row = result.rows.find((r) => r.id === d.driverId);
  assert.equal(row.stints[0].compound, pick.startCompound);
});
