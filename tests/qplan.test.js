// Qualifying plan, Soft tyre allocation, and weather calls with driver feedback.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaultWorld } from '../src/sim/weekend.js';
import { createWeekend, runQualifying, raceConfig, raceBriefing } from '../src/sim/weekend-session.js';
import { RaceEngine, weatherCall } from '../src/sim/race.js';
import { softUse, SOFT_SETS, USED_SOFT_LAPS } from '../src/sim/quali-plan.js';
import { CIRCUITS } from '../src/data/circuits.js';

const world = defaultWorld();
const dry = CIRCUITS.find((c) => c.rain === Math.min(...CIRCUITS.map((x) => x.rain)));
const segs = world.regs.qualifying.segments;

test('soft-set arithmetic for each plan', () => {
  assert.deepEqual(softUse({}, segs, 6), { used: 6, fresh: 0 });
  assert.deepEqual(softUse({ q1Tyre: 'M' }, segs, 6), { used: 4, fresh: 2 });
  assert.deepEqual(softUse({ runs: 'one' }, segs, 6), { used: 3, fresh: 3 });
  assert.deepEqual(softUse({ runs: 'one', q1Tyre: 'M' }, segs, 6), { used: 2, fresh: 4 });
});

function weekend(seed, plan) {
  const ws = createWeekend({ seed, circuit: dry, world, playerTeamId: 'KES', format: 'standard' });
  ws.qualiWetness = 0;
  const ids = world.drivers.filter((d) => d.teamId === 'KES').map((d) => d.id);
  ws.qplan = Object.fromEntries(ids.map((id) => [id, plan]));
  return { ws, ids, q: runQualifying(ws, world, dry, 'gp') };
}

test('qualifying records the Soft sets used and left for the race', () => {
  const { q, ids } = weekend(41, { q1Tyre: 'M' });
  assert.equal(q.softSets, SOFT_SETS.gp);
  for (const id of ids) {
    const t = q.tyres[id];
    assert.equal(t.used + t.fresh, SOFT_SETS.gp);
    assert.ok(t.used <= 4, 'Mediums in Q1 use no Soft sets there');
  }
});

test('a race Soft stint without new sets starts on a used set', () => {
  const { ws, ids } = weekend(42, {});
  raceBriefing(ws, world, dry, 'gp');
  const cfg = raceConfig(ws, world, dry, {}, { autoEngineer: true }, 'gp');
  const e = new RaceEngine(cfg);
  for (const car of e.cars.filter((c) => ids.includes(c.id))) {
    const fresh = ws.quali.tyres[car.id].fresh;
    if (car.compound === 'S' && fresh === 0) assert.ok(Math.abs(car.wear - USED_SOFT_LAPS * car.rate) < 1e-9);
    if (car.compound === 'S' && fresh > 0) { assert.equal(car.wear, 0); assert.equal(car.freshSoft, fresh - 1); }
  }
});

test('qualifying trim trades one-lap pace for race tyre wear', () => {
  const a = weekend(43, { trim: 'balanced' });
  const b = weekend(43, { trim: 'race' });
  raceBriefing(a.ws, world, dry, 'gp'); raceBriefing(b.ws, world, dry, 'gp');
  const ea = new RaceEngine(raceConfig(a.ws, world, dry, {}, {}, 'gp'));
  const eb = new RaceEngine(raceConfig(b.ws, world, dry, {}, {}, 'gp'));
  const id = a.ids[0];
  assert.ok(eb.cars.find((c) => c.id === id).rate < ea.cars.find((c) => c.id === id).rate);
});

test('weather calls carry the driver\'s feel and the numbers', () => {
  const w = weatherCall({ driver: { name: 'Aiden Okafor' } }, { wet: 0.65, wetSoon: 0.8, rainSoon: 0.9, from: 'I', to: 'W', perLap: 1.8, pitLoss: 23, horizon: 8 });
  assert.match(w.quote, /^Okafor: "/);
  assert.equal(w.facts.length, 3);
  assert.match(w.facts[0], /65% wet, getting wetter/);
  assert.match(w.facts[2], /pays back in about 13 laps/);
});
