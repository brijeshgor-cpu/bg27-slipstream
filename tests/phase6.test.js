// Phase 6: Strategy Replay, Breaking Point dilemmas, legacy, race-engine refinements.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaultWorld, runWeekend, buildEntries } from '../src/sim/weekend.js';
import { createWeekend, raceConfig, autoComplete } from '../src/sim/weekend-session.js';
import { RaceEngine } from '../src/sim/race.js';
import { runToEnd, strategyReplay, withStrategy } from '../src/sim/counterfactual.js';
import { deriveSeed } from '../src/sim/rng.js';
import { createCareerWorld, worldView, teamState } from '../src/career/world.js';
import { startSeason, endSeason } from '../src/career/manager.js';
import { maybeDilemma, resolveDilemma, DILEMMAS, expireTemps, COOLDOWN_SEASONS } from '../src/career/dilemmas.js';
import { legacyScore } from '../src/career/principal.js';

const world = defaultWorld();
function weekend(seed, circuitIdx = 3, team = 'KES') {
  const circuit = world.circuits[circuitIdx];
  const ws = createWeekend({ seed, circuit, world, playerTeamId: team, round: 1, format: 'standard' });
  autoComplete(ws, world, circuit);
  const choices = Object.fromEntries(ws.briefing.drivers.map((d) => [d.driverId, d.options[d.recommended]]));
  return { ws, circuit, cfg: raceConfig(ws, world, circuit, choices, { autoEngineer: true }, 'gp') };
}

test('replay: re-running a race with the player commands reproduces it exactly', () => {
  const { cfg } = weekend(11);
  const me = cfg.entries.find((e) => e.team.id === 'KES').driver.id;
  const commands = [{ at: 5, driverId: me, cmd: { mode: 'push' } }, { at: 18, driverId: me, cmd: { pitThisLap: true, nextCompound: 'H' } }];
  // Drive an engine the way the live race worker does.
  const live = new RaceEngine(cfg);
  while (!live.finished) {
    for (const c of commands) if (c.at === live.lap) live.command(c.driverId, { ...c.cmd });
    live.step();
  }
  assert.deepEqual(runToEnd(cfg, commands).rows, live.result.rows);
  assert.notDeepEqual(runToEnd(cfg, []).rows.find((r) => r.id === me), live.result.rows.find((r) => r.id === me));
});

test('replay: same plan on the same seed is identical; a different plan only moves what it causes', () => {
  const { ws, cfg } = weekend(12);
  const d = ws.briefing.drivers[0];
  const alt = d.options.find((_, i) => i !== d.recommended);
  const out = strategyReplay({ cfg, driverId: d.driverId, alternative: alt, samples: 4, stored: ws.result });
  assert.equal(out.exact, true);
  assert.equal(out.actual.pos, ws.result.rows.find((r) => r.id === d.driverId).pos);
  assert.ok(out.fieldChanged <= 19);
  assert.equal(out.luck.samples, 4);
  assert.ok(out.luck.chosenAvg >= 1 && out.luck.alternativeAvg >= 1);
  assert.deepEqual(strategyReplay({ cfg, driverId: d.driverId, alternative: alt, samples: 4 }).luck, out.luck, 'deterministic');
  // Changing a plan changes that driver's stints.
  const r = runToEnd(withStrategy(cfg, d.driverId, alt)).rows.find((x) => x.id === d.driverId);
  if (r.status !== 'dnf') assert.equal(r.stints[0].compound, alt.startCompound ?? alt.seq[0]);
});

test('race engine: lapped cars unlap under the safety car and lose time to blue flags', () => {
  const entries = buildEntries(world.teams, world.drivers);
  let unlapped = 0; let blue = 0; let violations = 0;
  for (let r = 0; r < 60; r++) {
    const wk = runWeekend({ seed: deriveSeed(77, r), circuit: world.circuits[r % 24], entries, regs: world.regs, options: { check: true } });
    unlapped += wk.race.stats.unlapped; blue += wk.race.stats.blueFlagLoss; violations += wk.race.stats.invariantViolations;
  }
  assert.equal(violations, 0);
  assert.ok(unlapped > 0, 'some cars unlap');
  assert.ok(blue > 0, 'blue flags cost time');
});

function careerWithPlayer() {
  const cw = createCareerWorld(5, { playerTeamId: 'KES' });
  startSeason(cw, 1);
  return cw;
}

test('dilemmas: raised from team state, one at a time, never repeated within the cooldown', () => {
  const cw = careerWithPlayer();
  const seen = [];
  for (let season = 1; season <= 12; season++) {
    for (let round = 1; round <= 24; round++) {
      const ctx = { season, round, rounds: 24 };
      maybeDilemma(cw, ctx, { orders: [] });
      if (cw.dilemma) { seen.push({ ...cw.dilemma }); resolveDilemma(cw, 0, ctx); }
      expireTemps(cw, ctx);
    }
  }
  assert.ok(seen.length >= 4, `${seen.length} dilemmas`);
  for (const k of Object.keys(DILEMMAS)) {
    const s = seen.filter((x) => x.type === k).map((x) => x.season);
    for (let i = 1; i < s.length; i++) assert.ok(s[i] - s[i - 1] >= COOLDOWN_SEASONS, `${k} repeated`);
  }
  assert.ok(cw.dilemmaLog.every((x) => x.choice === 0));
});

test('dilemma effects: a turned-up engine changes the car the sim sees, then expires', () => {
  const cw = careerWithPlayer();
  const t = teamState(cw, 'KES');
  cw.dilemma = { type: 'engineMode', season: 1, round: 4, teamId: 'KES', data: {}, title: 'x', text: 'x', options: [{}, {}] };
  cw.dilemmaLog = [{ type: 'engineMode', season: 1, round: 4 }];
  const before = worldView(cw).teams.find((x) => x.id === 'KES').car;
  resolveDilemma(cw, 0, { season: 1, round: 4 });
  const during = worldView(cw).teams.find((x) => x.id === 'KES').car;
  assert.ok(during.power > before.power && during.reliability < before.reliability);
  assert.equal(t.car.power, before.power, 'the real car is untouched');
  expireTemps(cw, { season: 1, round: 7 });
  assert.deepEqual(worldView(cw).teams.find((x) => x.id === 'KES').car, before);
});

test('cost-cap grey area: booked outside the cap now, audited at season end', () => {
  let caught = 0;
  for (let seed = 1; seed <= 20; seed++) {
    const cw = createCareerWorld(seed, { playerTeamId: 'KES' });
    startSeason(cw, 1);
    const t = teamState(cw, 'KES');
    t.ledger.capSpend = 100;
    cw.dilemma = { type: 'greyArea', season: 1, round: 10, teamId: 'KES', data: { amount: 4 }, title: 'x', text: 'x', options: [{}, {}] };
    cw.dilemmaLog = [{ type: 'greyArea', season: 1, round: 10 }];
    resolveDilemma(cw, 0, { season: 1, round: 10 });
    assert.equal(t.ledger.capSpend, 96);
    const fines = t.ledger.spend.fines;
    endSeason(cw, 1, cw.teams.map((x) => x.id), {}, {});
    if (t.ledger.spend.fines > fines) { caught++; assert.equal(cw.principal.scandals, 1); }
  }
  assert.ok(caught >= 2 && caught <= 14, `caught ${caught}/20`);
});

test('legacy: beating targets and titles raise it; scandals lower it', () => {
  const base = { history: [{ target: 6, pos: 6, title: 0 }], scandals: 0 };
  const better = { history: [{ target: 6, pos: 3, title: 0 }], scandals: 0 };
  const champ = { history: [{ target: 2, pos: 1, title: 1 }], scandals: 0 };
  assert.ok(legacyScore(better).score > legacyScore(base).score);
  assert.ok(legacyScore(champ).score > legacyScore(better).score);
  assert.ok(legacyScore({ ...base, scandals: 1 }).score < legacyScore(base).score);
});
