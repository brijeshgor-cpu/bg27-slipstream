// New-career sponsor choice: a range of offers per slot, applied to the player's team.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sponsorChoices, SPONSOR_TIERS, DEAL_STYLES } from '../src/career/finance.js';
import { createCareerWorld, teamState } from '../src/career/world.js';

test('each partner slot offers one deal per style, with distinct brands and targets', () => {
  for (const [rep, exp] of [[95, 1], [82, 4], [40, 10]]) {
    const o = sponsorChoices(7, rep, exp);
    const firstWords = new Set();
    for (const tier of Object.keys(SPONSOR_TIERS)) {
      assert.equal(o[tier].length, DEAL_STYLES.length);
      const targets = o[tier].map((x) => x.target);
      assert.equal(new Set(targets).size, targets.length, `targets differ (${tier}, P${exp})`);
      for (let i = 1; i < o[tier].length; i++) {
        assert.ok(o[tier][i].value > o[tier][i - 1].value, 'harder deals pay more');
        assert.ok(o[tier][i].target < o[tier][i - 1].target, 'harder deals want a better finish');
        assert.ok(o[tier][i].years <= o[tier][i - 1].years, 'harder deals are shorter');
      }
      for (const x of o[tier]) { assert.ok(x.target >= 1 && x.target <= 10); firstWords.add(x.name.split(' ')[0]); }
    }
    assert.equal(firstWords.size, 12, 'no brand repeats');
  }
});

test('picked sponsors replace the player team defaults; other teams keep theirs', () => {
  const o = sponsorChoices(3, 82, 4);
  const picks = [o.title[3], o.major[0], o.minor[1]];
  const base = createCareerWorld(11, { playerTeamId: 'KES' });
  const cw = createCareerWorld(11, { playerTeamId: 'KES', sponsors: picks });
  const mine = teamState(cw, 'KES').sponsors;
  assert.deepEqual(mine.map((s) => [s.name, s.tier, s.value, s.years, s.target]), picks.map((s) => [s.name, s.tier, s.value, s.years, s.target]));
  assert.equal(new Set(cw.teams.flatMap((t) => t.sponsors.map((s) => s.id))).size, cw.teams.length * 3, 'sponsor ids stay unique');
  assert.deepEqual(teamState(cw, 'VAL').sponsors, teamState(base, 'VAL').sponsors);
});
