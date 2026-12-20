// When parts reach the car: ready round, wrap into the next season, and last-race deliveries.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { state, ROUNDS } from '../src/ui/store.js';
import { fittedAfter, freshParts, partsTotals } from '../src/ui/parts.js';

test('fittedAfter counts the next race as the first of roundsLeft', () => {
  const c = { season: 1, round: 2, phase: 'season' };
  const f = fittedAfter({ roundsLeft: 3 }, c);
  assert.equal(f.round, 4);
  assert.deepEqual([f.ready.season, f.ready.round], [1, 5]);
  const w = fittedAfter({ roundsLeft: 3 }, { season: 1, round: ROUNDS, phase: 'season' });
  assert.deepEqual([w.season, w.round, w.ready.season, w.ready.round], [2, 2, 2, 3]);
  const o = fittedAfter({ roundsLeft: 1 }, { season: 1, round: ROUNDS, phase: 'offseason' });
  assert.deepEqual([o.season, o.round, o.ready.round], [2, 1, 2]);
});

test('freshParts returns only the last completed race, and totals add up', () => {
  const ts = { devLog: [
    { season: 1, round: 3, gains: { downforce: 1.5, topSpeed: -0.2 } },
    { season: 1, round: 3, gains: { downforce: 0.5 } },
    { season: 1, round: 2, gains: { power: 2 } },
  ] };
  const fresh = freshParts(ts, { season: 1, round: 4, phase: 'season' });
  assert.equal(fresh.length, 2);
  assert.deepEqual(partsTotals(fresh), { downforce: 2, topSpeed: -0.2 });
  assert.equal(freshParts(ts, { season: 1, round: 1, phase: 'season' }).length, 0);
  assert.equal(freshParts(ts, { season: 2, round: 4, phase: 'season' }).length, 0);
});
