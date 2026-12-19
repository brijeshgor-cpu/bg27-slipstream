// Strategy: race-time evaluation, pre-race plan generation, and in-race decisions.
// The SAME functions serve AI teams and the player's engineers. AI teams differ only through
// their `competence` (estimation noise, reaction) and `aggression` (undercuts, risk).

import { COMPOUNDS, DRY_COMPOUNDS } from './regulations.js';
import { tyreLoss, wetPenalty, K } from './performance.js';
import { rand, gauss, P } from './rng.js';

// ---------------------------------------------------------------------------------------
// Evaluation

function stintCostTable(compoundId, startWear, maxLaps, rate, circuit, fresh) {
  // table[n] = time cost (s) of running n laps from startWear, relative to a "perfect" tyre
  const c = COMPOUNDS[compoundId];
  const t = new Float64Array(maxLaps + 1);
  let acc = fresh ? c.warmup : 0;
  t[0] = 0;
  for (let n = 1; n <= maxLaps; n++) {
    acc += c.offset * (circuit.baseLap / 90) + tyreLoss(compoundId, startWear + rate * (n - 0.5), circuit);
    t[n] = acc;
  }
  return t;
}

function compoundRuleOk(used, regs, waived) {
  if (waived || !regs.mandatoryTwoCompounds) return true;
  let n = 0;
  for (const c of DRY_COMPOUNDS) if (used.has(c)) n++;
  return n >= 2;
}

/**
 * Best remaining plan from the current state.
 * @param s {{lapsDone:number,totalLaps:number,compound:string,wear:number,rate:number,
 *           circuit:object,regs:object,used:Set<string>,pitLoss:number,ruleWaived:boolean,
 *           maxStops?:number, firstPitLoss?:number}}
 * @returns {{cost:number, stops:{lap:number,compound:string}[], seq:string}[]} sorted, best first
 */
export function evaluatePlans(s) {
  const R = s.totalLaps - s.lapsDone;
  const maxStops = s.maxStops ?? 2;
  const cur = stintCostTable(s.compound, s.wear, R, s.rate, s.circuit, s.wear === 0);
  const fresh = {};
  for (const c of DRY_COMPOUNDS) fresh[c] = stintCostTable(c, 0, R, s.rate, s.circuit, true);
  const results = [];
  const used0 = new Set(s.used);
  used0.add(s.compound);

  // 0 stops
  if (compoundRuleOk(used0, s.regs, s.ruleWaived)) {
    results.push({ cost: cur[R], stops: [], seq: s.compound });
  }
  const minStint = 3;
  // Each stop also costs track position: time lost in traffic after rejoining,
  // which grows sharply at circuits where passing is hard.
  const tc = s.trafficCost ?? 0;
  const pl1 = (s.firstPitLoss ?? s.pitLoss) + tc;
  const pl2 = s.pitLoss + tc;
  // 1 stop
  if (maxStops >= 1) {
    for (const c of DRY_COMPOUNDS) {
      const u = new Set(used0); u.add(c);
      if (!compoundRuleOk(u, s.regs, s.ruleWaived)) continue;
      let best = null;
      for (let p = 1; p <= R - minStint; p++) {
        const cost = cur[p] + pl1 + fresh[c][R - p];
        if (!best || cost < best.cost) best = { cost, stops: [{ lap: s.lapsDone + p, compound: c }], seq: s.compound + c };
      }
      if (best) results.push(best);
    }
  }
  // 2 stops
  if (maxStops >= 2 && R > 12) {
    for (const c1 of DRY_COMPOUNDS) for (const c2 of DRY_COMPOUNDS) {
      const u = new Set(used0); u.add(c1); u.add(c2);
      if (!compoundRuleOk(u, s.regs, s.ruleWaived)) continue;
      let best = null;
      const f1 = fresh[c1], f2 = fresh[c2];
      for (let p1 = 1; p1 <= R - 2 * minStint; p1++) {
        const base = cur[p1] + pl1 + pl2;
        for (let p2 = p1 + minStint; p2 <= R - minStint; p2++) {
          const cost = base + f1[p2 - p1] + f2[R - p2];
          if (!best || cost < best.cost) best = { cost, stops: [{ lap: s.lapsDone + p1, compound: c1 }, { lap: s.lapsDone + p2, compound: c2 }], seq: s.compound + c1 + c2 };
        }
      }
      if (best) results.push(best);
    }
  }
  results.sort((a, b) => a.cost - b.cost);
  return results;
}

/**
 * Pre-race strategy options for a car. Returns distinct strategies (best per sequence),
 * each with a risk note. Used by engineers (player) and AI.
 */
/** Expected time lost in traffic per stop (s), from overtaking difficulty. */
export function trafficCost(circuit, neutral = false) {
  return 9 * Math.pow(circuit.overtaking, 2.5) * (neutral ? 0.5 : 1);
}

export function preRaceOptions({ circuit, regs, rate, pitLoss, totalLaps, ruleWaived = false }) {
  const all = [];
  for (const start of DRY_COMPOUNDS) {
    const plans = evaluatePlans({
      lapsDone: 0, totalLaps, compound: start, wear: 0, rate, circuit, regs,
      used: new Set(), pitLoss, ruleWaived, trafficCost: trafficCost(circuit),
    });
    all.push(...plans);
  }
  all.sort((a, b) => a.cost - b.cost);
  const seen = new Set();
  const out = [];
  for (const p of all) {
    if (seen.has(p.seq)) continue;
    seen.add(p.seq);
    out.push({ ...p, startCompound: p.seq[0], delta: p.cost - all[0].cost, risk: strategyRisk(p, totalLaps, circuit, rate) });
  }
  return out;
}

function strategyRisk(plan, totalLaps, circuit, rate) {
  const stints = [];
  let prev = 0;
  let comp = plan.seq[0];
  for (const st of plan.stops) { stints.push({ comp, laps: st.lap - prev }); prev = st.lap; comp = st.compound; }
  stints.push({ comp, laps: totalLaps - prev });
  const notes = [];
  for (const s of stints) {
    // Usable life in laps at this car's wear rate; the optimiser may run a little into the cliff.
    const life = COMPOUNDS[s.comp].life / Math.max(0.3, rate);
    if (s.laps > life * 1.15) notes.push(`${COMPOUNDS[s.comp].name} stint of ${s.laps} laps is beyond its expected life`);
  }
  if (plan.stops.length >= 2 && circuit.overtaking > 0.7) notes.push('Extra stop needs on-track passes at a hard-to-overtake circuit');
  if (plan.stops.length === 0) notes.push('No stop: very exposed to safety cars');
  return { level: notes.length === 0 ? 'low' : notes.length === 1 ? 'medium' : 'high', notes };
}

/** AI (or engineer default) choice among pre-race options, coloured by team character. */
export function chooseStrategy(options, team, seed, carIdx, gridPos) {
  const comp = team.strategy.competence;
  const aggr = team.strategy.aggression;
  let best = null;
  options.forEach((o, i) => {
    // Imperfect estimation: lower competence -> noisier evaluation.
    const noise = gauss(seed, P.STRATEGY, carIdx, i) * (100 - comp) * 0.09;
    // Aggressive teams like more stops from the front; from the back, an offset (fewer stops) is attractive.
    const pref = (aggr - 50) * 0.04 * o.stops.length * (gridPos <= 10 ? 1 : -0.5);
    const score = o.cost + noise - pref;
    if (!best || score < best.score) best = { score, option: o };
  });
  return best.option;
}

// ---------------------------------------------------------------------------------------
// In-race decisions

function pickWetCompound(w) {
  let best = 'I';
  let bt = Infinity;
  for (const id of ['I', 'W']) {
    const t = wetPenalty(id, w);
    if (t < bt) { bt = t; best = id; }
  }
  return best;
}

/**
 * Decide this lap's actions for one car. Returns {pit, compound, mode, reason, advice[]}.
 * ctx: { race, car, lap, ahead, behind, gapAhead, gapBehind, pitLossEff, neutral, forecastNext }
 */
export function decide(ctx) {
  const { race, car, lap } = ctx;
  const team = car.team;
  const comp = team.strategy.competence;
  const aggr = team.strategy.aggression;
  const total = race.totalLaps;
  const remainingAfter = total - lap; // laps remaining after this one
  const seed = race.seed;
  const out = { pit: false, compound: null, mode: 'balanced', reason: null, advice: [] };
  if (remainingAfter <= 0) { out.mode = ctx.gapAhead < 1.5 ? 'push' : 'balanced'; return out; }

  const w = race.wetness;
  const rainSoon = ctx.forecastNext.slice(0, 4).reduce((a, b) => a + b, 0) / 4;
  const onWet = !COMPOUNDS[car.compound].dry;

  // ---------- Wet / crossover logic ----------
  // Predicted wetness over the next few laps from current state + forecast.
  let wPred = w;
  if (rainSoon > 0.6) wPred = Math.min(1, w + 0.25 * rainSoon);
  else if (rainSoon < 0.3 && w > 0) wPred = Math.max(0, w - 0.2);
  const horizon = Math.min(remainingAfter, 8);
  let target = null;
  const dryBest = pickDryCompound(remainingAfter, race.circuit);
  const pen = (c) => wetPenalty(c, wPred, car.driver.wet) + (COMPOUNDS[c].dry ? COMPOUNDS[c].offset : 0);
  const curPen = pen(car.compound) + (COMPOUNDS[car.compound].dry ? 0 : Math.max(0, car.wear - COMPOUNDS[car.compound].life) * 0.3);
  const wetC = pickWetCompound(wPred);
  const candidates = [[wetC, pen(wetC)], [dryBest, pen(dryBest)]];
  candidates.sort((a, b) => a[1] - b[1]);
  const [bestC, bestPen] = candidates[0];
  const cat = (c) => (COMPOUNDS[c].dry ? 'dry' : c);
  if (cat(bestC) !== cat(car.compound)) {
    const gain = (curPen - bestPen) * horizon;
    // Less competent teams react later (need a bigger margin); reaction noise per lap.
    // Teams read conditions differently: each has its own appetite for a weather gamble this race
    // (aggressive teams move earlier), and each driver's feedback adds lap-to-lap noise.
    const teamKey = [...String(team.id)].reduce((x, ch) => x * 31 + ch.charCodeAt(0), 7) % 1000;
    const appetite = Math.max(0.45, 1 + gauss(seed, P.AI, 900, teamKey) * 0.35 - (aggr - 50) / 160);
    const margin = ctx.pitLossEff * (0.85 + (100 - comp) * 0.012) * appetite + gauss(seed, P.AI, car.idx, lap) * 2.5;
    if (gain > margin) target = bestC;
    else if (gain > ctx.pitLossEff * 0.5) out.advice.push(`Crossover approaching: ${COMPOUNDS[bestC].name} would be ${(curPen - bestPen).toFixed(1)}s/lap quicker`);
  }
  if (rainSoon > 0.6 && !onWet && w < 0.1) out.advice.push('Rain expected within a few laps');
  if (target) {
    out.pit = true; out.compound = target; out.reason = 'weather';
    // What the engineer tells the team principal: conditions now, where they are heading,
    // and what the change is worth (the same numbers the decision used).
    out.info = {
      wet: w, wetSoon: wPred, rainSoon, from: car.compound, to: target,
      perLap: curPen - bestPen, pitLoss: ctx.pitLossEff, horizon,
    };
    return out;
  }
  if (w > 0.15 || onWet) {
    out.mode = 'balanced';
    return out; // stay on wet-weather tyres; no dry strategy logic while wet
  }

  // ---------- Dry logic ----------
  const planned = car.plan.stops[0];
  const lifeLeft = COMPOUNDS[car.compound].life - car.wear;

  // Neutralisation: re-evaluate the whole race with a cheaper stop now.
  if (ctx.neutral && remainingAfter > 3) {
    const st = stateFor(car, race, lap);
    const stay = evaluatePlans({ ...st, firstPitLoss: race.circuit.pitLoss })[0];
    let pitNow = null;
    for (const c of DRY_COMPOUNDS) {
      const u = new Set(car.used); u.add(car.compound); u.add(c);
      const p = evaluatePlans({ ...st, lapsDone: lap, compound: c, wear: 0, used: u, maxStops: 1 })[0];
      if (p && (!pitNow || p.cost < pitNow.cost)) pitNow = { cost: p.cost, compound: c };
    }
    // Track position worth something: cars staying out gain places.
    const margin = 1.5 + (ctx.neutral === 'VSC' ? 0 : 0) + gauss(seed, P.AI, car.idx, lap + 500) * (100 - comp) * 0.05;
    if (stay && pitNow && pitNow.cost + ctx.pitLossEff + trafficCost(race.circuit, true) + margin < stay.cost) {
      out.pit = true; out.compound = pitNow.compound; out.reason = ctx.neutral === 'VSC' ? 'cheap stop under VSC' : 'cheap stop under safety car';
      return out;
    }
  }

  // Tyres beyond the cliff: box regardless of plan.
  if (lifeLeft < -2 && remainingAfter > 4) {
    out.pit = true; out.reason = 'tyres finished';
  }
  // Planned stop.
  else if (planned && lap >= planned.lap) {
    out.pit = true; out.reason = 'planned stop';
  }
  // Undercut: chasing within range, near the window.
  else if (planned && ctx.ahead && ctx.gapAhead < 1.6 && planned.lap - lap <= 4 && planned.lap - lap >= 1) {
    const p = 0.10 + aggr / 250;
    if (rand(seed, P.AI, car.idx, lap, 7) < p) { out.pit = true; out.reason = 'undercut attempt'; }
    else out.advice.push('Undercut window is opening');
  }
  // Cover: the car behind has just pitted and threatens the undercut.
  else if (planned && ctx.behind && ctx.behind.lastPitLap === lap - 1 && ctx.gapBehindPrev < 2.5 && planned.lap - lap <= 6) {
    const p = 0.25 + comp / 200;
    if (rand(seed, P.AI, car.idx, lap, 8) < p) { out.pit = true; out.reason = 'covering undercut'; }
  }

  if (out.pit) {
    // Re-optimise the next compound from the current state (keeps the plan valid).
    const st = stateFor(car, race, lap);
    let best = null;
    for (const c of DRY_COMPOUNDS) {
      const u = new Set(car.used); u.add(car.compound); u.add(c);
      const p = evaluatePlans({ ...st, lapsDone: lap, compound: c, wear: 0, used: u, maxStops: 1 })[0];
      if (p && (!best || p.cost < best.cost)) best = { cost: p.cost, compound: c };
    }
    out.compound = best ? best.compound : (planned?.compound ?? 'M');
    return out;
  }

  // ---------- Driving mode ----------
  const nextStop = planned ? planned.lap : total;
  const stintLeft = nextStop - lap;
  const lifeNeeded = stintLeft * car.rate;
  if (lifeNeeded > lifeLeft + 2 && stintLeft > 4) {
    out.mode = 'conserve';
    out.advice.push('Stint is longer than these tyres should last: saving them');
  } else if (remainingAfter <= 12 && ((ctx.ahead && ctx.gapAhead < 1.2) || (ctx.behind && ctx.gapBehind < 0.9))) {
    out.mode = 'push';
  } else if (car.tyreAge <= 2 && car.lastPitReason === 'undercut attempt') {
    out.mode = 'push';
  }
  if (ctx.ahead && ctx.ahead.wear > COMPOUNDS[ctx.ahead.compound].life && ctx.gapAhead < 3) {
    out.advice.push('Car ahead is vulnerable on worn tyres');
  }
  return out;
}

export function pickDryCompound(remaining, circuit) {
  const effLife = (id) => COMPOUNDS[id].life / Math.max(0.6, circuit.deg);
  if (remaining <= effLife('S') * 0.9) return 'S';
  if (remaining <= effLife('M') * 0.95) return 'M';
  return 'H';
}

function stateFor(car, race, lap) {
  return {
    lapsDone: lap, totalLaps: race.totalLaps, compound: car.compound, wear: car.wear,
    rate: car.rate, circuit: race.circuit, regs: race.regs, used: car.used,
    pitLoss: race.circuit.pitLoss + (car.team.pitStopMean - 2.4), ruleWaived: race.ruleWaived,
    trafficCost: trafficCost(race.circuit),
  };
}

/** Rebuild a car's plan after a stop or event. */
export function replan(car, race, lapsDone) {
  if (lapsDone >= race.totalLaps) { car.plan = { stops: [] }; return; }
  if (!COMPOUNDS[car.compound].dry) { car.plan = { stops: [] }; return; }
  const plans = evaluatePlans({ ...stateFor(car, race, lapsDone) });
  const comp = car.team.strategy.competence;
  // Imperfect: competence-weighted pick among the top few plans.
  let chosen = plans[0];
  for (let i = 1; i < Math.min(3, plans.length); i++) {
    const n = gauss(race.seed, P.STRATEGY, car.idx * 100 + lapsDone, i) * (100 - comp) * 0.06;
    if (plans[i].cost + n < chosen.cost) chosen = plans[i];
  }
  car.plan = { stops: chosen ? chosen.stops.map((s) => ({ ...s })) : [] };
}
