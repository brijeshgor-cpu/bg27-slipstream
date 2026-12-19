// Phase 5: ageing and retirement, juniors, regulation eras, the principal's job, data budget.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCareerWorld, teamState, teamDrivers } from '../src/career/world.js';
import { startSeason, startProject, endSeason, finaliseOffseason, acceptJob } from '../src/career/manager.js';
import { ageDriver, retireChance, makeJunior } from '../src/career/ageing.js';
import { initEra, eraSeasonEnd, researchOpen } from '../src/career/eras.js';
import { boardDelta, DISMISS_BELOW } from '../src/career/principal.js';
import { driverRating } from '../src/career/market.js';
import { runCareer } from '../src/career/headless.js';
import { compactCareer, KEEP_FULL_SEASONS } from '../src/career/archive.js';
import { careerStats, standings } from '../src/career/stats.js';
import { migrateCareer } from '../src/store/saves.js';
import { carCircuitScore } from '../src/sim/performance.js';
import { CIRCUITS } from '../src/data/circuits.js';

const fresh = (player = 'TID') => { const cw = createCareerWorld(42, { playerTeamId: player }); startSeason(cw, 1); return cw; };
const perf = (car) => CIRCUITS.reduce((a, c) => a + carCircuitScore(car, c), 0) / CIRCUITS.length;

test('ageing: young drivers grow towards potential, veterans decline, retirement gets likelier', () => {
  const young = { id: 'Y', age: 20, potential: 94, pace: 80, quali: 80, overtaking: 78, defending: 74, consistency: 72, tyreMgmt: 72, wet: 75, awareness: 70, aggression: 70, experience: 10, morale: 60, confidence: 60 };
  const old = { ...young, id: 'O', age: 36, potential: 90, pace: 89, quali: 88, overtaking: 88, defending: 90, consistency: 91, tyreMgmt: 91, wet: 89, awareness: 92 };
  const r0y = driverRating(young); const r0o = driverRating(old);
  for (let s = 1; s <= 3; s++) { ageDriver(young, 1, s, true); ageDriver(old, 1, s, true); }
  assert.ok(driverRating(young) > r0y + 3, 'young driver improves');
  assert.ok(driverRating(old) < r0o - 1.5, 'veteran declines');
  assert.ok(retireChance({ ...old, age: 39, teamId: 'X' }) > retireChance({ ...old, age: 33, teamId: 'X' }));
  assert.equal(retireChance({ ...old, age: 43 }), 1);
  assert.deepEqual(makeJunior(5, 3, 1, 'J1'), makeJunior(5, 3, 1, 'J1'));
  const j = makeJunior(5, 3, 1, 'J1');
  assert.ok(j.age >= 18 && j.age <= 21 && j.potential >= 72 && driverRating(j) < j.potential);
});

test('the driver population turns over but stays bounded, and every seat is filled', () => {
  const ids = new Set();
  const { cw } = runCareer({
    seed: 11, seasons: 12,
    onRound: (w, rec, ctx) => {
      if (ctx.round !== 1) return;
      for (const t of w.teams) assert.equal(teamDrivers(w, t.id).length, 2, `${t.id} S${ctx.season}`);
      w.drivers.forEach((d) => ids.add(d.id));
    },
  });
  assert.ok(cw.drivers.length >= 24 && cw.drivers.length <= 40, `population ${cw.drivers.length}`);
  assert.ok(cw.retired.length >= 10, 'drivers retire');
  assert.ok([...ids].some((id) => id.startsWith('J')), 'juniors reach race seats');
  assert.equal(new Set(cw.drivers.map((d) => d.id)).size, cw.drivers.length, 'unique ids');
});

test('regulation eras: research only opens the season before; banked research wins the reset', () => {
  const cw = fresh();
  cw.era.next = 2; // new rules next season
  assert.ok(researchOpen(cw, 1));
  assert.ok(!researchOpen(cw, 2));
  const t = teamState(cw, 'TID');
  t.cash = 200;
  const r = startProject(cw, 'TID', 'future', 'major', { season: 1, round: 2, rounds: 24 });
  assert.ok(r.ok, r.reason);
  const spreadBefore = Math.max(...cw.teams.map((x) => perf(x.car))) - Math.min(...cw.teams.map((x) => perf(x.car)));
  const before = perf(t.car);
  // Compare the same reset with and without a large research bank.
  const a = structuredClone(cw); const b = structuredClone(cw);
  teamState(a, 'TID').eraBank = 12; teamState(b, 'TID').eraBank = 0;
  eraSeasonEnd(a, 1); eraSeasonEnd(b, 1);
  assert.ok(perf(teamState(a, 'TID').car) > perf(teamState(b, 'TID').car) + 2, 'research pays off');
  const spreadAfter = Math.max(...b.teams.map((x) => perf(x.car))) - Math.min(...b.teams.map((x) => perf(x.car)));
  assert.ok(spreadAfter < spreadBefore, 'a reset compresses the field');
  assert.equal(b.era.n, 2);
  assert.ok(b.era.next >= 7 && b.era.next <= 10);
  assert.equal(teamState(b, 'TID').projects.length, 0, 'old-rules projects scrapped');
  assert.ok(Number.isFinite(before));
  const c2 = fresh(); initEra(c2); c2.era.next = 9;
  assert.equal(startProject(c2, 'TID', 'future', 'minor', { season: 1, round: 2, rounds: 24 }).ok, false);
});

test('board: results against target drive confidence; dismissal forces a move to another team', () => {
  assert.ok(boardDelta({ target: 5, pos: 2, cash: 20 }) > 0);
  assert.ok(boardDelta({ target: 2, pos: 8, cash: 20 }) < -20);
  assert.ok(boardDelta({ target: 2, pos: 8, cash: 20, firstSeason: true }) > boardDelta({ target: 2, pos: 8, cash: 20 }));
  const cw = fresh('VAL');
  cw.principal.confidence = DISMISS_BELOW + 5;
  cw.principal.seasonsAtTeam = 3;
  const order = cw.teams.map((t) => t.id).filter((id) => id !== 'VAL').concat('VAL'); // VAL last
  endSeason(cw, 1, order, {}, {});
  assert.ok(cw.principal.dismissed);
  assert.ok(cw.principal.offers.length >= 2);
  assert.ok(cw.principal.offers.every((o) => o.teamId !== 'VAL'));
  const { playerTeamId } = finaliseOffseason(cw, { playerTeamId: 'VAL' });
  assert.notEqual(playerTeamId, 'VAL');
  assert.equal(cw.principal.teamId, playerTeamId);
  assert.equal(cw.principal.dismissed, false);
  for (const t of cw.teams) assert.equal(teamDrivers(cw, t.id).length, 2);
});

test('job offers can be accepted in the off-season only', () => {
  const cw = fresh('KES');
  assert.equal(acceptJob(cw, 'VAL').ok, false);
  endSeason(cw, 1, cw.teams.map((t) => t.id), {}, {});
  cw.principal.offers = [{ teamId: 'NOV', name: 'x' }];
  assert.equal(acceptJob(cw, 'VAL').ok, false, 'not offered');
  const r = acceptJob(cw, 'NOV');
  assert.ok(r.ok);
  assert.equal(cw.principal.teamId, 'NOV');
});

test('data budget: archiving old seasons keeps standings and all-time stats identical', () => {
  const save = { results: [], archive: [] };
  const all = [];
  let w;
  runCareer({ seed: 3, seasons: KEEP_FULL_SEASONS + 2, onSeason: (cw, st, s, results) => { w = cw; all.push(...results); save.results.push(...results); compactCareer(save, cw.drivers, cw.teams); } });
  assert.equal(save.archive.length, 2);
  assert.ok(save.results.every((r) => r.season > 2));
  const strip = (rows) => rows.map(({ avgFinish, titles, ...x }) => x).sort((a, b) => a.id.localeCompare(b.id));
  for (const by of ['driver', 'team']) {
    assert.deepEqual(strip(careerStats(save.results, { by, archive: save.archive })), strip(careerStats(all, { by })));
  }
  const full = standings(all, 1, w.drivers, w.teams);
  const arch = standings(save.results, 1, w.drivers, w.teams, save.archive);
  assert.deepEqual(arch.drivers.map((d) => [d.id, d.pts]), full.drivers.map((d) => [d.id, d.pts]));
  assert.deepEqual(arch.teams.map((d) => [d.id, d.pts]), full.teams.map((d) => [d.id, d.pts]));
});

test('Phase 4 saves migrate to Phase 5', () => {
  const cw = createCareerWorld(9, { playerTeamId: 'COR', principal: false });
  delete cw.era; delete cw.retired;
  const m = migrateCareer({ version: 4, playerTeamId: 'COR', seed: 9, season: 3, round: 2, results: [], champions: [], world: cw, phase: 'season', weekend: { stage: 'FP1', format: 'standard' } });
  assert.equal(m.version, 5);
  assert.equal(m.world.principal.teamId, 'COR');
  assert.ok(m.world.era.next > 1);
  assert.deepEqual(m.archive, []);
});
