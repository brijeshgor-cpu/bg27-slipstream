// Track strengths and weaknesses for the player's car.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaultWorld } from '../src/sim/weekend.js';
import { trackFit } from '../src/sim/track-fit.js';
import { CIRCUITS } from '../src/data/circuits.js';

const world = defaultWorld();

test('every circuit: weights sum to 1, ranks in range, strength faster than weakness', () => {
  for (const c of CIRCUITS) {
    for (const t of world.teams) {
      const f = trackFit(world.teams, t.id, c);
      assert.ok(Math.abs(f.rows.reduce((a, r) => a + r.weight, 0) - 1) < 1e-6, c.name);
      for (const r of f.rows) assert.ok(r.rank >= 1 && r.rank <= world.teams.length);
      assert.ok(f.strength);
      if (f.weakness) assert.ok(f.weakness.rank >= f.strength.rank);
      for (const x of f.factors) assert.ok(x.rank === null || (x.rank >= 1 && x.rank <= world.teams.length));
    }
  }
});

test('field-average time sums to zero across teams', () => {
  const c = CIRCUITS[0];
  const sum = world.teams.reduce((a, t) => a + trackFit(world.teams, t.id, c).total, 0);
  assert.ok(Math.abs(sum) < 1e-9);
});
