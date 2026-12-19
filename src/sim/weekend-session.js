// Stateful race weekend for the player: practice -> qualifying -> strategy briefing -> race.
// Headless and JSON-serialisable (saved between visits). AI teams follow exactly the same
// rules; they simply always run the balanced practice programme.
//
// What practice does (the meaningful information + consequences the spec asks for):
//  - setup knowledge  -> removes a per-weekend set-up deficit (real lap time)
//  - tyre knowledge   -> accuracy of the degradation estimate teams PLAN their strategy with
//  - long-run / quali knowledge -> accuracy of the competitor pace picture shown to the player
//  - quali knowledge  -> small one-lap gain (track familiarity on low fuel)

import { rand, gauss, deriveSeed, P } from './rng.js';
import { generateWeather, forecast } from './weather.js';
import { simulateQualifying } from './qualifying.js';
import { preRaceOptions, chooseStrategy } from './strategy.js';
import {
  K as PACE, carDelta, driverDelta, lapSigma, wearRate, wetPenalty, scale,
} from './performance.js';
import { COMPOUNDS, sprintLaps, sprintRegs } from './regulations.js';
import { buildEntries, weekendForm } from './weekend.js';
import { aiPlan, planFor, SOFT_SETS, TRIM } from './quali-plan.js';
import { simulateRace } from './race.js';

export const PROGRAMMES = {
  balanced: { label: 'Balanced', blurb: 'A bit of everything.', setup: 0.5, longRun: 0.5, quali: 0.5, tyres: 0.5, fuel: [0.4, 1.2] },
  setup: { label: 'Set-up work', blurb: 'Find the balance. Faster car all weekend.', setup: 1, longRun: 0.2, quali: 0.3, tyres: 0.25, fuel: [0.5, 1.0] },
  race: { label: 'Race simulation', blurb: 'Heavy-fuel long runs. Reveals race pace.', setup: 0.3, longRun: 1, quali: 0.1, tyres: 0.7, fuel: [1.4, 2.4] },
  tyres: { label: 'Tyre comparison', blurb: 'Compound runs. Sharper strategy planning.', setup: 0.3, longRun: 0.6, quali: 0.15, tyres: 1, fuel: [0.8, 1.8] },
  quali: { label: 'Qualifying simulation', blurb: 'Low-fuel runs. One-lap pace and confidence.', setup: 0.4, longRun: 0.1, quali: 1, tyres: 0.2, fuel: [0, 0.3] },
};

export const SESSIONS = ['FP1', 'FP2', 'FP3'];

/** Weekend formats: stage order (UI flow) and number of practice sessions. */
export const FORMATS = {
  standard: { practice: 3, order: ['FP1', 'FP2', 'FP3', 'Q', 'BRIEFING', 'RACE', 'POST'] },
  sprint: { practice: 1, order: ['FP1', 'SQ', 'SBRIEF', 'SPRINT', 'SPOST', 'Q', 'BRIEFING', 'RACE', 'POST'] },
};

/** Field names per race kind, so GP and sprint share one code path. */
export const KINDS = {
  gp: { quali: 'quali', briefing: 'briefing', choices: 'choices', result: 'result', log: 'raceLog', replay: 'raceReplay', brief: 'BRIEFING', live: 'RACE', post: 'POST', seen: 'qualiSeen', label: 'Grand Prix', qLabel: 'Qualifying' },
  sprint: { quali: 'sq', briefing: 'sprintBriefing', choices: 'sprintChoices', result: 'sprintResult', log: 'sprintLog', replay: 'sprintReplay', brief: 'SBRIEF', live: 'SPRINT', post: 'SPOST', seen: 'sqSeen', label: 'Sprint', qLabel: 'Sprint Qualifying' },
};

export const practiceCount = (ws) => FORMATS[ws.format ?? 'standard'].practice;
export const kindRegs = (ws, world, circuit, kind) => (kind === 'sprint' ? sprintRegs(world.regs, circuit) : world.regs);
export const kindLaps = (ws, world, circuit, kind) => (kind === 'sprint' ? sprintLaps(world.regs, circuit) : circuit.laps);
const kindWeather = (ws, kind) => (kind === 'sprint' ? ws.sprintWeather : ws.weather);
const BASE_DEFICIT = 0.28; // s per 90s lap with no set-up work at all
const LEARN = 0.42;

export function createWeekend({ seed, circuit, world, playerTeamId, round = 1, format }) {
  format = format ?? (circuit.sprint ? 'sprint' : 'standard');
  const entries = buildEntries(world.teams, world.drivers);
  const form = weekendForm(deriveSeed(seed, 4), circuit, entries);
  const weather = generateWeather(deriveSeed(seed, 1), circuit, circuit.laps);
  const qualiWetness = rand(seed, P.WEATHER, 200) < circuit.rain * 0.7 ? 0.2 + rand(seed, P.WEATHER, 201) * 0.7 : 0;
  const practiceWet = SESSIONS.map((_, i) => (rand(seed, P.WEATHER, 300 + i) < circuit.rain * 0.6 ? 0.2 + rand(seed, P.WEATHER, 310 + i) * 0.6 : 0));
  const knowledge = {};
  for (const t of world.teams) knowledge[t.id] = { setup: 0, longRun: 0, quali: 0, tyres: 0 };
  // Engineering strength (race engineers + simulator) from the career layer; 1 = neutral.
  const ops = Object.fromEntries(world.teams.map((t) => [t.id, { learn: t.ops?.learn ?? 1, setup: t.ops?.setup ?? 1 }]));
  const sprint = format === 'sprint';
  return {
    version: 2, seed, round, circuitId: circuit.id, playerTeamId, format,
    form: Object.fromEntries(form.map((e) => [e.driver.id, e.form])),
    weather, qualiWetness, practiceWet, knowledge, ops,
    sprintWeather: sprint ? generateWeather(deriveSeed(seed, 11), circuit, sprintLaps(world.regs, circuit)) : null,
    sqWetness: sprint && rand(seed, P.WEATHER, 210) < circuit.rain * 0.7 ? 0.2 + rand(seed, P.WEATHER, 211) * 0.7 : 0,
    practice: [], quali: null, briefing: null, result: null, stage: 'FP1',
  };
}

const teamIndex = (world, teamId) => world.teams.findIndex((t) => t.id === teamId);

/** Set-up deficit (s) for a team given its current knowledge. */
export function setupDeficit(ws, circuit, teamId) {
  return BASE_DEFICIT * (ws.ops?.[teamId]?.setup ?? 1) * (1 - ws.knowledge[teamId].setup) * scale(circuit);
}

/** Multiplier on true wear rate that a team believes (its estimate). 1 = perfect. */
export function planRate(ws, world, teamId) {
  const k = ws.knowledge[teamId].tyres;
  return Math.max(0.6, 1 + gauss(ws.seed, P.STRATEGY, 7000 + teamIndex(world, teamId)) * 0.28 * (1 - k));
}

/** Entries carrying this weekend's form + set-up state. */
export function sessionEntries(ws, world, circuit, { quali = false, kind = null } = {}) {
  const q = kind ? ws[KINDS[kind].quali] : null;
  return buildEntries(world.teams, world.drivers).map((e) => {
    const f = ws.form[e.driver.id] ?? { car: 0, driver: 0 };
    const k = ws.knowledge[e.team.id];
    const qplan = e.team.id === ws.playerTeamId ? planFor(ws.qplan?.[e.driver.id]) : aiPlan(e.team);
    const fresh = q?.tyres?.[e.driver.id]?.fresh;
    return {
      ...e,
      qplan,
      // Race: the car trim's effect on tyre wear and the new Soft sets left after qualifying.
      ...(kind && q ? { trimWear: TRIM[qplan.trim]?.wear ?? 1, freshSoft: fresh ?? null } : {}),
      form: {
        car: f.car + setupDeficit(ws, circuit, e.team.id),
        driver: f.driver - (quali ? 0.06 * k.quali * scale(circuit) : 0),
      },
      planRate: planRate(ws, world, e.team.id),
    };
  });
}

function learn(k, prog, factor) {
  for (const key of ['setup', 'longRun', 'quali', 'tyres']) k[key] += prog[key] * LEARN * factor * (1 - k[key]);
}

/** Run one practice session. playerProgramme is a key of PROGRAMMES. */
export function runPractice(ws, world, circuit, playerProgramme = 'balanced') {
  const idx = ws.practice.length;
  if (idx >= practiceCount(ws)) throw new Error('All practice sessions done');
  const wet = ws.practiceWet[idx];
  const factor = wet > 0 ? 0.45 : 1;
  for (const t of world.teams) {
    const prog = PROGRAMMES[t.id === ws.playerTeamId ? playerProgramme : 'balanced'];
    learn(ws.knowledge[t.id], prog, factor * (ws.ops?.[t.id]?.learn ?? 1));
  }
  const s = scale(circuit);
  const entries = sessionEntries(ws, world, circuit);
  const seed = deriveSeed(ws.seed, 50 + idx);
  // Timesheet: one-lap bests, disguised by fuel loads (teams sandbag on heavy runs).
  const times = entries.map((e, i) => {
    const prog = PROGRAMMES[e.team.id === ws.playerTeamId ? playerProgramme : 'balanced'];
    const fuel = prog.fuel[0] + rand(seed, P.QUALI, i, 1) * (prog.fuel[1] - prog.fuel[0]);
    const t = circuit.baseLap + carDelta(e.team.car, circuit) + driverDelta(e.driver, circuit, true)
      + e.form.car + e.form.driver + fuel * s + circuit.evo * (0.6 - idx * 0.2)
      + (wet ? Math.min(wetPenalty('I', wet, e.driver.wet), wetPenalty('W', wet, e.driver.wet)) : 0)
      + Math.abs(gauss(seed, P.QUALI, i, 2)) * lapSigma(e.driver, circuit);
    const laps = 18 + Math.floor(rand(seed, P.QUALI, i, 3) * 14) - (wet ? 8 : 0);
    return { id: e.driver.id, teamId: e.team.id, time: t, laps };
  }).sort((a, b) => a.time - b.time);

  const session = { name: SESSIONS[idx], programme: playerProgramme, wet, times, insights: insights(ws, world, circuit, idx) };
  ws.practice.push(session);
  ws.stage = idx + 1 < practiceCount(ws) ? SESSIONS[idx + 1] : (ws.format === 'sprint' ? 'SQ' : 'Q');
  return session;
}

/** Simulate any remaining practice sessions with the given programme. */
export function skipPractice(ws, world, circuit, programme = 'balanced') {
  while (ws.practice.length < practiceCount(ws)) runPractice(ws, world, circuit, programme);
}

/** What the player's engineers believe after the latest session (with honest error bars). */
export function insights(ws, world, circuit, idx = ws.practice.length) {
  const k = ws.knowledge[ws.playerTeamId];
  const entries = sessionEntries(ws, world, circuit);
  const seed = deriveSeed(ws.seed, 80 + idx);
  const s = scale(circuit);
  // Race pace by team (avg of two drivers), estimated with error that shrinks with long runs.
  const errLong = (0.30 * (1 - k.longRun) + 0.04) * s;
  const errQuali = (0.25 * (1 - k.quali) + 0.04) * s;
  const byTeam = new Map();
  entries.forEach((e, i) => {
    const race = carDelta(e.team.car, circuit) + driverDelta(e.driver, circuit) + e.form.car + e.form.driver;
    const q = carDelta(e.team.car, circuit) + driverDelta(e.driver, circuit, true) + e.form.car + e.form.driver;
    if (!byTeam.has(e.team.id)) byTeam.set(e.team.id, { teamId: e.team.id, race: [], quali: [] });
    byTeam.get(e.team.id).race.push(race);
    byTeam.get(e.team.id).quali.push(q);
  });
  const own = ws.playerTeamId;
  const teams = [...byTeam.values()].map((x, i) => {
    const isOwn = x.teamId === own;
    const race = x.race.reduce((a, b) => a + b) / 2 + (isOwn ? 0 : gauss(seed, P.AI, i, 1) * errLong);
    const quali = x.quali.reduce((a, b) => a + b) / 2 + (isOwn ? 0 : gauss(seed, P.AI, i, 2) * errQuali);
    return { teamId: x.teamId, race, quali };
  });
  const minR = Math.min(...teams.map((x) => x.race));
  const minQ = Math.min(...teams.map((x) => x.quali));
  for (const t of teams) { t.race -= minR; t.quali -= minQ; }
  teams.sort((a, b) => a.race - b.race);

  // Tyres: degradation estimate (s/lap per lap) and usable life, for the player's lead driver.
  const lead = entries.find((e) => e.team.id === own);
  const trueRate = wearRate(lead.team.car, lead.driver, circuit, ws.weather.trackTempBase);
  const est = trueRate * planRate(ws, world, own);
  const tyres = ['S', 'M', 'H'].map((c) => ({
    compound: c,
    degPerLap: +(COMPOUNDS[c].deg * est * s).toFixed(3),
    life: Math.round(COMPOUNDS[c].life / est),
    confidence: k.tyres,
  }));

  // Car balance read-out from the weakest attribute for this circuit's demands.
  const car = lead.team.car;
  const p = circuit.profile;
  const weak = [
    ['high-speed stability', p.hs * (100 - (0.6 * car.downforce + 0.4 * car.aero))],
    ['slow-corner traction', p.ls * (100 - car.mechGrip)],
    ['straight-line speed', p.st * (100 - (0.6 * car.power + 0.4 * car.topSpeed))],
    ['braking stability', p.br * (100 - car.braking)],
  ].sort((a, b) => b[1] - a[1])[0][0];

  const rainEvents = ws.weather.events;
  const rainProb = rainEvents.length ? 0.55 + rand(seed, P.WEATHER, 9) * 0.35 : rand(seed, P.WEATHER, 10) * 0.25 * (circuit.rain > 0.1 ? 1 : 0.3);
  return {
    knowledge: { ...k },
    setupDeficit: +setupDeficit(ws, circuit, own).toFixed(3),
    teams: teams.map((t) => ({ ...t, race: +t.race.toFixed(3), quali: +t.quali.toFixed(3) })),
    errLong: +errLong.toFixed(2), errQuali: +errQuali.toFixed(2),
    tyres, balance: `Limited by ${weak}`, raceRainProb: +rainProb.toFixed(2),
    trackTemp: Math.round(ws.weather.trackTempBase),
  };
}

export function runQualifying(ws, world, circuit, kind = 'gp') {
  if (ws.practice.length < practiceCount(ws)) skipPractice(ws, world, circuit);
  const K = KINDS[kind];
  const entries = sessionEntries(ws, world, circuit, { quali: true });
  ws[K.quali] = simulateQualifying({
    softSets: SOFT_SETS[kind] ?? SOFT_SETS.gp,
    seed: deriveSeed(ws.seed, kind === 'sprint' ? 12 : 2), circuit, entries,
    regs: kindRegs(ws, world, circuit, kind), qualiWetness: kind === 'sprint' ? ws.sqWetness : ws.qualiWetness,
  });
  ws.stage = K.brief;
  return ws[K.quali];
}

/** Store a finished race (or sprint) and move the weekend on. */
export function finishRace(ws, kind, result, log, replay = null) {
  const K = KINDS[kind];
  ws[K.result] = result;
  ws[K.log] = log;
  // What Strategy Replay needs to re-run this race exactly: the player's calls and settings.
  ws[K.replay] = replay ?? { commands: [], autoEngineer: true };
  ws.live = null;
  ws.stage = K.post;
}

/** Move on from a post-race screen (sprint -> main qualifying). */
export function continueFrom(ws) {
  const order = FORMATS[ws.format ?? 'standard'].order;
  const i = order.indexOf(ws.stage);
  if (i >= 0 && i < order.length - 1) ws.stage = order[i + 1];
}

/** Engineers' pre-race briefing for the player's drivers. */
export function raceBriefing(ws, world, circuit, kind = 'gp') {
  const K = KINDS[kind];
  if (!ws[K.quali]) runQualifying(ws, world, circuit, kind);
  const entries = sessionEntries(ws, world, circuit);
  const s = scale(circuit);
  const laps = kindLaps(ws, world, circuit, kind);
  const regs = kindRegs(ws, world, circuit, kind);
  const weather = kindWeather(ws, kind);
  const fc = forecast(weather, ws.seed, world.teams.find((t) => t.id === ws.playerTeamId).expectation ?? 0, 0, Math.min(laps, 30));
  const wetStart = (weather.rain[0] ?? 0) * 0.9 > 0.2;
  const drivers = entries.map((e, i) => ({ e, i })).filter(({ e }) => e.team.id === ws.playerTeamId).map(({ e, i }) => {
    const grid = ws[K.quali].grid.indexOf(i) + 1;
    const rate = wearRate(e.team.car, e.driver, circuit, weather.trackTempBase) * e.planRate;
    const pitStopMean = 2.15 + (100 - e.team.pitCrew) * 0.018;
    const opts = preRaceOptions({ circuit, regs, rate, pitLoss: circuit.pitLoss + (pitStopMean - 2.4), totalLaps: laps });
    const top = opts.slice(0, 4);
    const rec = chooseStrategy(top, e.team, ws.seed, i, grid);
    const base = laps * (circuit.baseLap + PACE.raceTrim * s + carDelta(e.team.car, circuit) + driverDelta(e.driver, circuit) + e.form.car + e.form.driver)
      + regs.fuel.startKg * regs.fuel.effectPerKg * laps / 2;
    return {
      driverId: e.driver.id, grid,
      options: top.map((o) => ({
        seq: o.seq, startCompound: o.startCompound, stops: o.stops, cost: o.cost, delta: +o.delta.toFixed(1),
        risk: o.risk, predictedTime: base + o.cost,
      })),
      recommended: top.indexOf(rec),
    };
  });
  ws[K.briefing] = { drivers, forecast: fc, wetStart, laps, trackTemp: Math.round(weather.trackTempBase) };
  return ws[K.briefing];
}

/** Engine config for the race. choices: {driverId: option} */
export function raceConfig(ws, world, circuit, choices = {}, settings = {}, kind = 'gp') {
  const K = KINDS[kind];
  const entries = sessionEntries(ws, world, circuit, { kind });
  const strategies = {};
  for (const [id, o] of Object.entries(choices)) strategies[id] = { seq: o.seq, startCompound: o.startCompound ?? o.seq[0], stops: o.stops.map((x) => ({ ...x })) };
  return {
    seed: deriveSeed(ws.seed, kind === 'sprint' ? 13 : 3), circuit, entries, grid: ws[K.quali].grid,
    regs: kindRegs(ws, world, circuit, kind), weather: kindWeather(ws, kind), laps: kindLaps(ws, world, circuit, kind),
    options: { playerTeamId: ws.playerTeamId, strategies, autoEngineer: !!settings.autoEngineer },
  };
}

/**
 * Complete the rest of the weekend instantly (engineers decide everything, no live race).
 * Same rules as the live race: identical seeds and the same engine.
 */
export function autoComplete(ws, world, circuit, settings = {}) {
  const run = (kind) => {
    const K = KINDS[kind];
    if (!ws[K.quali]) runQualifying(ws, world, circuit, kind);
    ws[K.seen] = true;
    if (!ws[K.briefing]) raceBriefing(ws, world, circuit, kind);
    const choices = {};
    for (const d of ws[K.briefing].drivers) choices[d.driverId] = d.options[ws[K.choices]?.[d.driverId] ?? d.recommended];
    const { result } = simulateRace(raceConfig(ws, world, circuit, choices, { ...settings, autoEngineer: true }, kind));
    finishRace(ws, kind, result, null, { commands: [], autoEngineer: true });
  };
  skipPractice(ws, world, circuit);
  if (ws.format === 'sprint' && !ws.sprintResult) { run('sprint'); continueFrom(ws); }
  if (!ws.result) run('gp');
  return ws;
}
