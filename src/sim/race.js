// Lap-by-lap race simulation engine.
//
// Model summary
// - Every car carries a cumulative race time `t`. Race order IS the order of `t`; gaps and
//   intervals are always differences of `t`, so they are internally consistent by construction.
// - Each lap a car gets an "expected" lap time from car/circuit fit, driver, fuel, tyres,
//   weather, mode and dirty air, plus seeded noise. Cars that would arrive ahead of the car in
//   front must pass it on track: a probability from pace advantage, circuit difficulty,
//   overtaking aid and driver skills. Failing to pass leaves the car held up behind.
// - Incidents are hazard rates driven by circumstances (wear, wetness, fights, aggression,
//   reliability, heat), never fixed scripts.
// - The engine is UI-free and stepable: the live race screen calls step() and renders snapshots.

import { rand, gauss, P } from './rng.js';
import { COMPOUNDS } from './regulations.js';
import { USED_SOFT_LAPS } from './quali-plan.js';
import {
  K, carDelta, driverDelta, lapSigma, wearRate, tyreLoss, wetPenalty, scale,
} from './performance.js';
import { decide, replan, chooseStrategy, preRaceOptions, evaluatePlans } from './strategy.js';
import { forecast } from './weather.js';

const MECH_PARTS = ['power unit', 'hydraulics', 'gearbox', 'brakes', 'electrics', 'cooling', 'suspension'];

export class RaceEngine {
  /**
   * @param cfg {{seed:number, circuit:object, entries:{driver:object,team:object}[],
   *   grid:number[], regs:object, weather:object, laps?:number,
   *   options?:{record?:boolean, playerTeamId?:string, autoEngineer?:boolean, check?:boolean,
   *             strategies?:Record<string,object>}}}
   *   grid: entry indices in grid order (P1 first).
   */
  constructor(cfg) {
    this.seed = cfg.seed | 0;
    this.circuit = cfg.circuit;
    this.regs = cfg.regs;
    this.weather = cfg.weather;
    this.totalLaps = cfg.laps ?? cfg.circuit.laps;
    this.options = cfg.options ?? {};
    this.lap = 0;
    this.finished = false;
    this.neutral = null;       // 'SC' | 'VSC' | null for the upcoming lap
    this.neutralLaps = 0;
    this.restartLap = -1;
    this.wetness = Math.min(1, (this.weather.rain[0] ?? 0) * 0.9);
    this.ruleWaived = this.wetness > 0.2;
    this.trackTemp = this.weather.trackTempBase;
    this.events = [];
    this.snapshots = [];
    this.fastest = null;
    this.stats = {
      overtakes: 0, lap1Gains: 0, passAttempts: 0, sc: 0, vsc: 0, redFlags: 0, pitStops: 0,
      collisions: 0, mistakes: 0, spins: 0, crashes: 0, mech: 0, punctures: 0, penalties: 0,
      weatherStops: 0, weatherStopLaps: [], unlapped: 0, blueFlagLoss: 0, scLaps: 0, vscLaps: 0, invariantViolations: 0, maxWetness: this.wetness, orders: [],
    };
    this.pendingIncidents = [];

    const regs = this.regs;
    const fuel0 = regs.fuel.startKg;
    this.cars = cfg.entries.map((e, idx) => {
      const team = { ...e.team, pitStopMean: 2.15 + (100 - e.team.pitCrew) * 0.018 };
      return {
        idx, id: e.driver.id, driver: e.driver, team, car: e.team.car,
        gridPos: 0, pos: 0, t: 0, cum: [], status: 'running', dnf: null,
        compound: 'M', wear: 0, tyreAge: 0, used: new Set(), rate: 1,
        plan: { stops: [] }, mode: 'balanced', stops: 0, lastPitLap: -10, lastPitReason: null,
        penalty: 0, warnings: 0, damage: 0, fuel: fuel0, bestLap: Infinity, lastLap: 0,
        overtakes: 0, lostPlaces: 0, controlled: this.options.playerTeamId === e.team.id,
        cmd: {}, pitThisLap: false, nextCompound: null, forcedPit: null,
        planRate: e.planRate ?? null,
        // Qualifying plan carried into the race: set-up trim (tyre wear) and new Soft sets left.
        trimWear: e.trimWear ?? 1, freshSoft: e.freshSoft ?? null,
        carDelta: carDelta(e.team.car, this.circuit) + (e.form?.car ?? 0),
        // Race-day form: set-ups trade one-lap pace against long-run pace, so race pace does not
        // simply mirror qualifying (seeded per car and race).
        drvDelta: driverDelta(e.driver, this.circuit, false) + (e.form?.driver ?? 0) + gauss(cfg.seed, P.LAP_NOISE, idx, 9999) * K.raceFormSd,
        sigma: lapSigma(e.driver, this.circuit),
        stints: [], positions: [],
      };
    });
    this.fuelBurn = fuel0 / (this.totalLaps + 1);

    // Grid + start tyres + strategy
    cfg.grid.forEach((entryIdx, gp) => {
      const car = this.cars[entryIdx];
      car.gridPos = gp + 1;
      car.pos = gp + 1;
      car.t = gp * 0.22; // staggered grid: distance behind the line
    });
    for (const car of this.cars) {
      car.rate = wearRate(car.car, car.driver, this.circuit, this.trackTemp) * car.trimWear;
      if (this.wetness > 0.2) {
        car.compound = this.wetness > 0.7 ? 'W' : 'I';
        car.plan = { stops: [] };
        car.strategy = { seq: car.compound, stops: [] };
      } else {
        const opts = preRaceOptions({
          // Teams plan with their own practice estimate of degradation, not the truth.
          circuit: this.circuit, regs, rate: car.planRate ? car.rate * car.planRate : car.rate,
          pitLoss: this.circuit.pitLoss + (car.team.pitStopMean - 2.4), totalLaps: this.totalLaps,
        });
        const chosen = this.options.strategies?.[car.id]
          ?? chooseStrategy(opts, car.team, this.seed, car.idx, car.gridPos);
        car.compound = chosen.startCompound ?? chosen.seq[0];
        car.plan = { stops: chosen.stops.map((s) => ({ ...s })) };
        car.strategy = { seq: chosen.seq, stops: chosen.stops.map((s) => s.lap) };
        if (car.controlled) car.strategyOptions = opts.slice(0, 4);
      }
      this.fitTyre(car, car.compound);
      car.stints.push({ compound: car.compound, from: 0, to: null });
    }
    if (this.wetness > 0.6 && regs.safetyCar) {
      this.setNeutral('SC', 2 + Math.floor(rand(this.seed, P.NEUTRAL, 0, 1) * 3), 0, 'Race starts behind the safety car (wet)');
      this.standingStart = false;
    } else this.standingStart = true;
    this.order = this.running();
    this.teamOrders = {};
    if (this.options.record) this.recordSnapshot();
  }

  running() {
    return this.cars.filter((c) => c.status === 'running').sort((a, b) => a.t - b.t);
  }

  emit(type, data) {
    const ev = { lap: this.lap, type, ...data };
    this.events.push(ev);
    return ev;
  }

  /** Player commands: {mode, pitThisLap, nextCompound, planLap, teamOrder} */
  command(driverId, cmd) {
    const car = this.cars.find((c) => c.id === driverId);
    if (!car || !car.controlled) return false;
    if (cmd.teamOrder !== undefined) {
      this.teamOrders[car.team.id] = cmd.teamOrder;
      if (cmd.teamOrder) this.emit('team_orders', { car: car.id, message: cmd.teamOrder === 'hold' ? `${car.team.name}: hold positions` : `${car.team.name}: drivers to swap positions` });
      delete cmd.teamOrder;
    }
    Object.assign(car.cmd, cmd);
    if (cmd.planLap != null && car.plan.stops[0]) car.plan.stops[0].lap = cmd.planLap;
    return true;
  }

  setNeutral(kind, laps, atLap, reason) {
    this.neutral = kind;
    this.neutralLaps = laps;
    if (kind === 'SC') this.stats.sc++;
    else this.stats.vsc++;
    this.emit(kind === 'SC' ? 'safety_car' : 'vsc', { message: reason, laps });
  }

  // -------------------------------------------------------------------------------------
  step() {
    if (this.finished) return [];
    const evStart = this.events.length;
    const lap = ++this.lap;
    const c = this.circuit;
    const s = scale(c);
    const seed = this.seed;
    const H = this.regs.hazards;

    // ---- Weather & track ----
    const rainNow = this.weather.rain[lap] ?? 0;
    const prevW = this.wetness;
    if (rainNow > 0.05) this.wetness = Math.min(1, this.wetness + rainNow * 0.2);
    else this.wetness = Math.max(0, this.wetness - (this.wetness > 0.4 ? 0.05 : 0.075));
    if (this.wetness > 0.2) this.ruleWaived = true;
    this.stats.maxWetness = Math.max(this.stats.maxWetness, this.wetness);
    this.trackTemp = this.weather.trackTempBase - this.wetness * 10;
    if (prevW < 0.05 && rainNow > 0.05) this.emit('weather', { message: 'Rain is falling' });
    if (prevW >= 0.2 && this.wetness < 0.2) this.emit('weather', { message: 'Track is drying' });
    if (this.wetness > 0.9 && this.neutral !== 'SC' && this.regs.safetyCar) {
      this.setNeutral('SC', 2, lap, 'Safety car: conditions too wet');
    }

    const neutral = this.neutral;
    const order = this.running();
    const leaderLapRef = c.baseLap;

    // ---- Decisions (same function for AI and player engineers) ----
    order.forEach((car, i) => {
      const ahead = order[i - 1] ?? null;
      const behind = order[i + 1] ?? null;
      const gapAhead = ahead ? car.t - ahead.t : Infinity;
      const gapBehind = behind ? behind.t - car.t : Infinity;
      const pitLossEff = neutral === 'SC' ? c.pitLoss * 0.5 : neutral === 'VSC' ? c.pitLoss * 0.55 : c.pitLoss;
      const d = decide({
        race: this, car, lap, ahead, behind, gapAhead, gapBehind, neutral, pitLossEff,
        gapBehindPrev: behind ? (behind.prevGapAhead ?? gapBehind) : Infinity,
        forecastNext: forecast(this.weather, seed, car.team.expectation ?? car.idx, lap, 8),
      });
      car.pitThisLap = false;
      car.nextCompound = null;
      if (car.controlled) {
        // Engineers execute the agreed plan and emergencies; everything else is advice.
        const auto = this.options.autoEngineer !== false;
        if (d.pit && (auto || d.reason === 'planned stop' || d.reason === 'tyres finished')) {
          car.pitThisLap = true; car.nextCompound = d.compound; car.pitReason = d.reason;
        } else if (d.pit && (car.lastCall?.compound !== d.compound || lap - car.lastCall.lap >= 3)) {
          // Ask once, then again every few laps while the case still stands (not every lap).
          car.lastCall = { compound: d.compound, lap };
          const wx = d.reason === 'weather' && d.info ? weatherCall(car, d.info) : null;
          this.emit('engineer', {
            car: car.id, compound: d.compound, significant: true,
            message: `${car.driver.name}: box for ${COMPOUNDS[d.compound]?.name ?? 'new tyres'}? (${d.reason})`,
            ...(wx ?? {}),
          });
        }
        for (const a of d.advice) if (rand(seed, P.AI, car.idx, lap, 99) < 0.25) this.emit('engineer', { car: car.id, message: `${car.driver.name}: ${a}` });
        car.mode = car.cmd.mode ?? d.mode;
        if (car.cmd.pitThisLap) { car.pitThisLap = true; car.cmd.pitThisLap = false; car.pitReason = 'team call'; }
        if (car.pitThisLap && car.cmd.nextCompound) { car.nextCompound = car.cmd.nextCompound; car.cmd.nextCompound = null; }
        if (car.pitThisLap && !car.nextCompound) car.nextCompound = d.compound ?? 'M';
      } else {
        car.mode = d.mode;
        if (d.pit) { car.pitThisLap = true; car.nextCompound = d.compound; car.pitReason = d.reason; }
      }
      if (car.forcedPit) { car.pitThisLap = true; car.pitReason = car.forcedPit; car.nextCompound = car.nextCompound ?? this.emergencyCompound(car, lap); }
      if (car.damage >= 0.7 && !car.pitThisLap && this.totalLaps - lap > 3) {
        car.pitThisLap = true; car.pitReason = 'damage'; car.nextCompound = this.emergencyCompound(car, lap);
      }
      if (lap >= this.totalLaps) car.pitThisLap = false;
      car.prevGapAhead = gapAhead;
      car.gapAheadStart = gapAhead;
      car.gapBehindStart = gapBehind;
    });

    // ---- Lap times & incidents ----
    const incidents = [];
    const fuelEff = this.regs.fuel.effectPerKg;
    const evoGain = c.evo * 0.35 * Math.min(1, lap / (this.totalLaps * 0.6));
    for (const car of order) {
      const wearInc = car.rate * K.modeWear[car.mode] * (1 + Math.max(0, this.wetness - 0.1) * -0.5)
        * (COMPOUNDS[car.compound].dry ? 1 : (this.wetness < 0.25 ? 2.2 : 1));
      const midWear = car.wear + wearInc / 2;
      let exp = c.baseLap + K.raceTrim * s + car.carDelta + car.drvDelta
        + car.fuel * fuelEff
        + COMPOUNDS[car.compound].offset * s
        + tyreLoss(car.compound, midWear, c)
        + wetPenalty(car.compound, this.wetness, car.driver.wet)
        + K.modePace[car.mode] * s
        + car.damage
        - evoGain;
      if (car.tyreAge === 0 && lap > 1) exp += COMPOUNDS[car.compound].warmup;
      if (lap === 1 && this.standingStart) exp += K.lap1Extra;
      if (!neutral && car.gapAheadStart < 1.2) {
        exp += K.dirtyAirSec * c.dirtyAir * (1.2 - car.gapAheadStart) / 1.2 * (0.5 + c.profile.hs);
      }
      car.expLap = exp;
      let lt = exp + gauss(seed, P.LAP_NOISE, car.idx, lap) * car.sigma * (1 + this.wetness * 0.8);
      if (!neutral && car.lapped) {
        // Blue flags: a lapped car loses time letting the leaders through.
        const loss = (0.15 + rand(seed, P.HOLD, car.idx, lap, 7) * 0.4) * (1.3 - car.driver.awareness / 250);
        lt += loss;
        this.stats.blueFlagLoss += loss;
      }
      if (lap === 1 && this.standingStart) {
        // Launch: reaction + traction. Occasional poor start.
        lt += gauss(seed, P.START, car.idx, 1) * 0.35 * (1.2 - car.driver.consistency / 200);
        if (rand(seed, P.START, car.idx, 2) < 0.04) { lt += 0.8 + rand(seed, P.START, car.idx, 3) * 1.5; this.emit('incident', { car: car.id, kind: 'bad_start', message: `${car.driver.name} bogs down at the start` }); }
      }
      car.wear += wearInc;
      car.tyreAge++;
      car.fuel = Math.max(0, car.fuel - this.fuelBurn);

      // Incidents only at racing speed (mechanical can happen anytime).
      const mechH = H.mechanical * Math.exp((80 - car.car.reliability) / 9)
        * (this.trackTemp > 40 && car.car.cooling < 84 ? 1 + (this.trackTemp - 40) * 0.035 * (84 - car.car.cooling) / 10 : 1)
        * K.modeReliability[car.mode];
      if (rand(seed, P.MECH, car.idx, lap) < mechH) {
        const part = MECH_PARTS[Math.floor(rand(seed, P.MECH, car.idx, lap, 1) * MECH_PARTS.length)];
        this.retire(car, 'mechanical', `${car.driver.name} retires: ${part} failure`);
        this.stats.mech++;
        incidents.push({ kind: 'stopped', car });
        continue;
      }
      if (rand(seed, P.MECH, car.idx, lap, 2) < mechH * 1.2 && car.damage < 0.2) {
        car.damage += 0.3 + rand(seed, P.MECH, car.idx, lap, 3) * 0.5;
        this.emit('incident', { car: car.id, kind: 'issue', message: `${car.driver.name} reports a loss of performance` });
      }
      if (!neutral) {
        const life = COMPOUNDS[car.compound].life;
        const over = Math.max(0, car.wear - life);
        const battle = car.gapAheadStart < 1.0 || car.gapBehindStart < 1.0 ? 1 + car.driver.aggression / 100 : 1;
        const slickInWet = COMPOUNDS[car.compound].dry && this.wetness > 0.2 ? 2.5 : 1;
        const pm = H.mistake * Math.max(0.3, 1 + (85 - car.driver.consistency) / 15)
          * (1 + 4 * this.wetness) * slickInWet * (1 + over / 5) * battle
          * K.modeRisk[car.mode] * (lap === 1 ? 4 : 1) * c.incident;
        if (rand(seed, P.MISTAKE, car.idx, lap) < pm) {
          this.stats.mistakes++;
          const r = rand(seed, P.MISTAKE_KIND, car.idx, lap);
          const crashShare = 0.10 * (c.street ? 1.8 : 1) * (1 + this.wetness);
          if (r < crashShare) {
            this.stats.crashes++;
            this.retire(car, 'accident', `${car.driver.name} crashes out`);
            incidents.push({ kind: 'crash', car });
            continue;
          } else if (r < crashShare + 0.22) {
            this.stats.spins++;
            lt += 5 + rand(seed, P.MISTAKE_KIND, car.idx, lap, 1) * 9;
            car.wear += 1.5;
            this.emit('incident', { car: car.id, kind: 'spin', message: `${car.driver.name} spins` });
            incidents.push({ kind: 'spin', car });
          } else {
            lt += 0.4 + rand(seed, P.MISTAKE_KIND, car.idx, lap, 2) * 1.6;
            if (rand(seed, P.MISTAKE_KIND, car.idx, lap, 3) < 0.3) { car.wear += 2; this.emit('incident', { car: car.id, kind: 'lockup', message: `${car.driver.name} locks up` }); }
          }
        }
        const pp = H.puncture * (1 + over) * c.incident;
        if (rand(seed, P.PUNCTURE, car.idx, lap) < pp) {
          this.stats.punctures++;
          lt += 10 + rand(seed, P.PUNCTURE, car.idx, lap, 1) * 15;
          car.forcedPit = 'puncture';
          car.pitThisLap = lap < this.totalLaps;
          car.pitReason = 'puncture';
          car.nextCompound = this.emergencyCompound(car, lap);
          this.emit('incident', { car: car.id, kind: 'puncture', message: `${car.driver.name} has a puncture`, significant: car.controlled });
        }
        const ptl = 0.006 * c.trackLimits * (1 + (car.driver.aggression - 50) / 60) * (car.mode === 'push' ? 1.5 : 1) * (1 - this.wetness * 0.5);
        if (rand(seed, P.TRACK_LIMITS, car.idx, lap) < ptl) {
          car.warnings++;
          if (car.warnings === this.regs.trackLimitWarnings) this.emit('race_control', { car: car.id, message: `Black and white flag: ${car.driver.name} (track limits)` });
          else if (car.warnings > this.regs.trackLimitWarnings) { this.addPenalty(car, this.regs.timePenalty, 'track limits'); car.warnings = this.regs.trackLimitWarnings - 1; }
          else this.emit('race_control', { car: car.id, message: `Track limits warning ${car.warnings}: ${car.driver.name}`, minor: true });
        }
      }
      car.lapTime = lt;
    }
    if (!neutral && rand(seed, P.DEBRIS, lap) < H.debrisPerLap * c.incident) incidents.push({ kind: 'debris' });

    // ---- Resolve order ----
    const live = order.filter((x) => x.status === 'running');
    if (neutral === 'SC') this.resolveSC(live, lap);
    else if (neutral === 'VSC') this.resolveVSC(live, lap);
    else this.resolveRacing(live, lap, incidents);

    // ---- Post-lap bookkeeping ----
    const final = this.running();
    final.forEach((car, i) => {
      car.cum[lap] = car.t;
      const realLap = car.t - (car.cum[lap - 1] ?? 0);
      car.lastLap = realLap;
      if (!neutral && !car.pittedThisLap && lap > 1 && realLap < car.bestLap) car.bestLap = realLap;
      if (!neutral && !car.pittedThisLap && lap > 1 && (!this.fastest || realLap < this.fastest.time)) {
        this.fastest = { car: car.id, time: realLap, lap };
      }
      if (i > 0 && car.t - final[0].t > leaderLapRef * 1.0 && !car.lapped) {
        car.lapped = true;
        this.emit('race_control', { car: car.id, message: `Blue flags: ${car.driver.name}`, minor: true });
      }
      car.pos = i + 1;
      car.positions[lap] = i + 1;
      car.pittedThisLap = false;
    });

    // ---- Neutralisation countdown, then new neutralisations from this lap's incidents ----
    if (neutral) {
      if (neutral === 'SC') this.stats.scLaps++; else this.stats.vscLaps++;
      this.neutralLaps--;
      if (this.neutralLaps <= 0 && this.neutral === neutral) {
        if (this.wetness > 0.88 && neutral === 'SC') this.neutralLaps = 1;
        else {
          if (neutral === 'SC') this.unlapUnderSC(lap);
          this.emit(neutral === 'SC' ? 'safety_car_in' : 'vsc_end', { message: neutral === 'SC' ? 'Safety car in this lap' : 'VSC ending' });
          this.neutral = null;
          this.restartLap = lap + 1;
        }
      }
    }

    this.handleIncidents(incidents, lap);
    if (this.options.check) this.checkInvariants();
    if (this.options.record) this.recordSnapshot();
    if (lap >= this.totalLaps) this.finish();
    return this.events.slice(evStart);
  }

  emergencyCompound(car, lap) {
    if (this.wetness > 0.25) return this.wetness > 0.72 ? 'W' : 'I';
    const remaining = this.totalLaps - lap;
    const st = {
      lapsDone: lap, totalLaps: this.totalLaps, wear: 0, rate: car.rate, circuit: this.circuit,
      regs: this.regs, pitLoss: this.circuit.pitLoss, ruleWaived: this.ruleWaived,
    };
    let best = null;
    for (const cc of ['S', 'M', 'H']) {
      const u = new Set(car.used); u.add(car.compound); u.add(cc);
      const p = evaluatePlans({ ...st, compound: cc, used: u, maxStops: 1 })[0];
      if (p && (!best || p.cost < best.cost)) best = { cost: p.cost, c: cc };
    }
    return best ? best.c : (remaining > 25 ? 'H' : 'M');
  }

  addPenalty(car, secs, reason) {
    car.penalty += secs;
    this.stats.penalties++;
    this.emit('penalty', { car: car.id, message: `${secs}s time penalty for ${car.driver.name}: ${reason}`, significant: car.controlled });
  }

  retire(car, kind, message) {
    car.status = 'dnf';
    car.dnf = kind;
    car.dnfLap = this.lap;
    car.t = Infinity;
    this.emit('retirement', { car: car.id, kind, message, significant: true });
  }

  // Pit stop time (s) added on top of the lap. Returns total added.
  pitStop(car, lap, lossFactor) {
    const c = this.circuit;
    const seed = this.seed;
    let stationary = car.team.pitStopMean + Math.abs(gauss(seed, P.PIT_STOP, car.idx, lap)) * 0.25;
    if (rand(seed, P.PIT_STOP, car.idx, lap, 1) < 0.025 * (1.6 - car.team.pitCrew / 100)) {
      const extra = 2 + rand(seed, P.PIT_STOP, car.idx, lap, 2) * 7;
      stationary += extra;
      this.emit('pit', { car: car.id, kind: 'slow_stop', message: `Slow stop for ${car.driver.name} (+${extra.toFixed(1)}s)`, significant: car.controlled });
    }
    if (car.penalty > 0) {
      stationary += car.penalty;
      this.emit('race_control', { car: car.id, message: `${car.driver.name} serves ${car.penalty}s penalty`, minor: true });
      car.penalty = 0;
    }
    if (car.damage >= 0.5) { stationary += 5; this.emit('pit', { car: car.id, message: `New front wing for ${car.driver.name}` }); }
    car.damage = 0;
    if (rand(seed, P.PIT_STOP, car.idx, lap, 3) < 0.006) this.addPenalty(car, this.regs.timePenalty, 'unsafe release');

    const from = car.compound;
    const to = car.nextCompound ?? 'M';
    car.used.add(from);
    car.compound = to;
    car.used.add(to);
    if (!COMPOUNDS[to].dry) this.ruleWaived = this.ruleWaived || this.wetness > 0.15;
    car.wear = 0;
    this.fitTyre(car, to);
    car.tyreAge = 0;
    car.stops++;
    car.lastPitLap = lap;
    car.lastPitReason = car.pitReason;
    car.forcedPit = null;
    car.pittedThisLap = true;
    car.stints[car.stints.length - 1].to = lap;
    car.stints.push({ compound: to, from: lap, to: null });
    this.stats.pitStops++;
    if (car.pitReason === 'weather') { this.stats.weatherStops++; this.stats.weatherStopLaps.push(lap); }
    this.emit('pit', { car: car.id, message: `${car.driver.name} pits: ${COMPOUNDS[from].name} → ${COMPOUNDS[to].name}${car.pitReason ? ` (${car.pitReason})` : ''}`, stationary: +stationary.toFixed(2), minor: !car.controlled });
    replan(car, this, lap);
    return c.pitLoss * lossFactor + (stationary - 2.4);
  }

  resolveSC(live, lap) {
    const scLap = this.circuit.baseLap * K.scFactor;
    const catchLap = this.circuit.baseLap * K.catchUpFactor;
    // Chain: no overtaking, field compresses behind the safety car.
    let prev = null;
    const chainT = new Map();
    for (const car of live) {
      // Lapped cars circulate in the queue a lap down (they keep their gap until waved past).
      const tt = prev === null ? car.t + scLap : Math.max(car.t + (car.lapped ? scLap : catchLap), prev + 0.8);
      chainT.set(car, tt);
      prev = tt;
    }
    for (const car of live) {
      car.t = chainT.get(car);
      if (car.pitThisLap) car.t += this.pitStop(car, lap, 0.5);
    }
    this.mergeOrder(live, 0.3);
  }

  /** Before the restart lapped cars overtake the safety car and rejoin at the back of the queue. */
  unlapUnderSC(lap) {
    if (!this.regs.lappedCarsMayUnlap || lap >= this.totalLaps - 1) return;
    const r = this.running();
    const lapped = r.filter((x) => x.lapped);
    if (!lapped.length) return;
    let tail = r.filter((x) => !x.lapped).at(-1)?.t ?? r[0].t;
    for (const car of lapped) {
      tail = Math.max(tail + 0.8, car.cum[lap - 1] ?? 0);
      if (tail >= car.t) continue; // cannot gain anything
      car.t = tail;
      car.cum[lap] = tail;
      car.lapped = false;
      this.stats.unlapped++;
    }
    this.emit('race_control', { message: `Lapped cars may now overtake the safety car`, minor: true });
  }

  resolveVSC(live, lap) {
    const vscLap = this.circuit.baseLap * K.vscFactor;
    for (const car of live) {
      car.t += vscLap;
      if (car.pitThisLap) car.t += this.pitStop(car, lap, 0.55);
    }
    this.mergeOrder(live, 0.1);
  }

  resolveRacing(live, lap, incidents) {
    const c = this.circuit;
    const seed = this.seed;
    const H = this.regs.hazards;
    const aid = this.regs.overtakingAid;
    const restart = lap === this.restartLap;
    const lap1 = lap === 1;
    const runners = live.filter((x) => !x.pitThisLap);
    const pitters = live.filter((x) => x.pitThisLap);
    // Process in starting order of this lap.
    runners.sort((a, b) => a.t - b.t);
    const tent = new Map(runners.map((x) => [x, x.t + x.lapTime]));
    const resolved = [];
    for (const car of runners) {
      resolved.push(car);
      let idx = resolved.length - 1;
      let passes = 0;
      while (idx > 0) {
        const ahead = resolved[idx - 1];
        const tc = tent.get(car);
        const ta = tent.get(ahead);
        if (car.team.id === ahead.team.id && this.teamOrders[car.team.id] === 'swap' && tc < ta + 1.5) {
          this.teamOrders[car.team.id] = null;
          // Refusal: aggressive drivers and unhappy drivers (low morale) are likelier to say no.
          const refuseP = Math.max(0, (ahead.driver.aggression - 55) / 100 + (60 - (ahead.driver.morale ?? 60)) / 200);
          const refuse = rand(seed, P.HOLD, ahead.idx, lap, 5) < refuseP;
          this.stats.orders.push({ lap, teamId: car.team.id, gave: ahead.id, gained: car.id, refused: refuse });
          if (refuse) {
            this.emit('team_orders', { car: ahead.id, message: `${ahead.driver.name} ignores the team order!`, significant: true });
          } else {
            resolved[idx] = ahead; resolved[idx - 1] = car;
            tent.set(car, Math.max(tc, ta) + 0.3);
            tent.set(ahead, tent.get(car) + 0.7);
            this.emit('team_orders', { car: ahead.id, message: `${ahead.driver.name} lets ${car.driver.name} through`, significant: true });
            idx--;
            continue;
          }
        }
        if (tc >= ta + 0.15) break;              // not close enough to interact
        if (tc >= ta) {                          // arrives just behind: follows
          tent.set(car, Math.max(tc, ta + 0.12));
          break;
        }
        // Would arrive ahead: must pass on track.
        const teammates = car.team.id === ahead.team.id;
        if (teammates && this.teamOrderHold(car, ahead, lap)) { tent.set(car, ta + 0.25 + rand(seed, P.HOLD, car.idx, lap) * 0.3); break; }
        this.stats.passAttempts++;
        const adv = ahead.expLap - car.expLap;
        const aidOn = aid.enabled && lap >= aid.fromLap && lap > this.restartLap + 1 && car.gapAheadStart < aid.activationGap && this.wetness < 0.3;
        // Required pace advantage rises steeply with circuit difficulty; the aid helps less
        // where there is no straight long enough to use it.
        const req = 3.6 * Math.pow(c.overtaking, 2.2) - (aidOn ? aid.bonus * (1 - 0.6 * c.overtaking) : 0);
        let z = (adv - req) / 0.4
          + (car.driver.overtaking - ahead.driver.defending) / 35
          + (car.driver.aggression - 50) / 120;
        if (lap1) z += 0.9;
        if (restart) z += 0.5;
        if (passes > 0) z -= 0.7;
        const p = 1 / (1 + Math.exp(-z));
        // Contact risk during the move.
        const pc = Math.max(0.002, H.collisionPerAttempt
          * (1 + (car.driver.aggression + ahead.driver.aggression - 120) / 80)
          * (1 - (car.driver.awareness + ahead.driver.awareness - 160) / 200)
          * (1 + 2 * this.wetness) * (lap1 ? 2.5 : 1));
        if (rand(seed, P.COLLISION, car.idx, lap, ahead.idx) < pc) {
          const out = this.collision(car, ahead, lap, incidents);
          if (car.status !== 'running') { resolved.splice(idx, 1); break; }
          if (ahead.status !== 'running') { resolved.splice(idx - 1, 1); idx--; continue; }
          if (out.kind === 'puncture') {
            tent.set(out.victim, tent.get(out.victim) + 12);
            if (out.victim === car) { tent.set(car, Math.max(tent.get(car), tent.get(ahead) + 0.2)); break; }
            resolved[idx] = ahead; resolved[idx - 1] = car; idx--; passes++;
            continue;
          }
        }
        if (rand(seed, P.PASS, car.idx, lap, ahead.idx) < p) {
          resolved[idx] = ahead;
          resolved[idx - 1] = car;
          tent.set(ahead, Math.max(ta + 0.05 + rand(seed, P.PASS, ahead.idx, lap, 77) * 0.25, tent.get(car) + 0.15));
          if (lap1) this.stats.lap1Gains++;
          else {
            this.stats.overtakes++;
            car.overtakes++;
            ahead.lostPlaces++;
            if (car.controlled || ahead.controlled || ahead.pos <= 3) this.emit('overtake', { car: car.id, on: ahead.id, message: `${car.driver.name} passes ${ahead.driver.name}`, minor: !(car.controlled || ahead.controlled) });
          }
          idx--;
          passes++;
          if (passes >= 2) break;
        } else {
          tent.set(car, ta + 0.2 + rand(seed, P.HOLD, car.idx, lap) * 0.45);
          break;
        }
      }
    }
    for (const car of resolved) car.t = tent.get(car);
    for (const car of pitters) {
      if (car.status !== 'running') continue;
      car.t += car.lapTime;
      car.t += this.pitStop(car, lap, 1);
    }
    this.mergeOrder(live.filter((x) => x.status === 'running'), 0.1);
    // Lapped cars lose a little yielding to blue flags.
  }

  teamOrderHold(car) {
    return this.teamOrders[car.team.id] === 'hold';
  }

  collision(car, ahead, lap, incidents) {
    const seed = this.seed;
    this.stats.collisions++;
    const r = rand(seed, P.COLLISION, car.idx, lap, 1000 + ahead.idx);
    const victimIsAhead = rand(seed, P.COLLISION, car.idx, lap, 2000 + ahead.idx) < 0.6;
    const victim = victimIsAhead ? ahead : car;
    let result = 'contact';
    if (r < 0.5) {
      victim.damage += 0.3 + r * 1.6;
      this.emit('incident', { car: victim.id, kind: 'contact', message: `Contact between ${car.driver.name} and ${ahead.driver.name}`, significant: car.controlled || ahead.controlled });
    } else if (r < 0.75) {
      victim.forcedPit = 'puncture after contact';
      result = 'puncture';
      this.emit('incident', { car: victim.id, kind: 'contact_puncture', message: `${victim.driver.name} picks up a puncture after contact with ${victim === car ? ahead.driver.name : car.driver.name}`, significant: true });
    } else {
      const both = rand(seed, P.COLLISION, car.idx, lap, 3000 + ahead.idx) < 0.3;
      this.retire(victim, 'collision', `${victim.driver.name} out after collision with ${victim === car ? ahead.driver.name : car.driver.name}`);
      incidents.push({ kind: 'crash', car: victim, multi: both });
      if (both) {
        const other = victim === car ? ahead : car;
        this.retire(other, 'collision', `${other.driver.name} also retires`);
      }
      result = 'dnf';
    }
    if (car.status === 'running' && rand(seed, P.PENALTY, car.idx, lap, ahead.idx) < 0.35 * (car.driver.aggression / 70)) {
      this.addPenalty(car, result === 'dnf' ? 10 : 5, `causing a collision with ${ahead.driver.name}`);
    }
    return { kind: result, victim };
  }

  mergeOrder(cars, minGap) {
    cars.sort((a, b) => a.t - b.t);
    for (let i = 1; i < cars.length; i++) {
      if (cars[i].t < cars[i - 1].t + minGap) cars[i].t = cars[i - 1].t + minGap;
    }
  }

  handleIncidents(incidents, lap) {
    if (!incidents.length || lap >= this.totalLaps) return;
    const seed = this.seed;
    const c = this.circuit;
    const crash = incidents.find((x) => x.kind === 'crash');
    const stopped = incidents.find((x) => x.kind === 'stopped');
    const debris = incidents.find((x) => x.kind === 'debris');
    if (!crash && !stopped && !debris) {
      if (incidents.some((x) => x.kind === 'spin')) this.emit('race_control', { message: 'Yellow flags: car spun', minor: true });
      return;
    }
    const r = rand(seed, P.NEUTRAL, lap, 1);
    const r2 = rand(seed, P.NEUTRAL, lap, 2);
    const dur = (lo, hi) => lo + Math.floor(rand(seed, P.NEUTRAL, lap, 3) * (hi - lo + 1));
    if (this.neutral === 'SC') { this.neutralLaps += 1; return; }

    if (crash && this.regs.redFlags) {
      const pRed = 0.025 + (c.street ? 0.035 : 0) + (this.wetness > 0.6 ? 0.2 : 0) + (crash.multi ? 0.1 : 0) + (lap === 1 ? 0.06 : 0);
      if (r2 < pRed) { this.redFlag(lap, crash.car); return; }
    }
    let pSC = crash ? Math.min(0.9, c.scBias * K.scCrashMul) : stopped ? c.scBias * 0.25 : 0.15;
    let pVSC = crash ? 0.55 : stopped ? 0.45 : 0.4;
    if (lap === 1 && crash) pSC = Math.min(0.95, pSC + 0.2);
    const who = (crash ?? stopped)?.car?.driver?.name;
    if (this.regs.safetyCar && r < pSC) {
      this.setNeutral('SC', dur(3, 5), lap, `Safety car deployed${who ? ` (${who})` : ': debris'}`);
    } else if (this.regs.virtualSafetyCar && r < pSC + (1 - pSC) * pVSC && this.neutral !== 'VSC') {
      this.setNeutral('VSC', dur(1, 3), lap, `Virtual safety car${who ? ` (${who})` : ': debris'}`);
    } else {
      this.emit('race_control', { message: `Double yellow flags${who ? ` for ${who}` : ''}`, minor: true });
    }
  }

  /** A Soft set comes from the allocation: new while any are left, else a used qualifying set. */
  fitTyre(car, compound) {
    if (compound !== 'S' || car.freshSoft == null) return;
    if (car.freshSoft > 0) car.freshSoft--;
    else car.wear = USED_SOFT_LAPS * car.rate;
  }

  redFlag(lap, car) {
    this.stats.redFlags++;
    this.emit('red_flag', { message: `RED FLAG${car ? ` after ${car.driver.name}'s accident` : ''}. Session suspended.`, significant: true });
    const cars = this.running();
    const lead = cars[0]?.t ?? 0;
    cars.forEach((x, i) => {
      x.t = lead + i * 1.0;
      if (this.regs.freeTyreChangeUnderRedFlag) {
        x.used.add(x.compound);
        const to = this.wetness > 0.25 ? (this.wetness > 0.72 ? 'W' : 'I') : this.emergencyCompound(x, lap);
        x.compound = to;
        x.used.add(to);
        x.wear = 0; this.fitTyre(x, to); x.tyreAge = 1; x.damage = 0;
        x.stints[x.stints.length - 1].to = lap;
        x.stints.push({ compound: to, from: lap, to: null });
        replan(x, this, lap);
      }
    });
    this.neutral = 'SC';
    this.neutralLaps = 1;
    this.stats.sc++;
    this.emit('safety_car', { message: 'Race resumes behind the safety car', laps: 1 });
  }

  checkInvariants() {
    const r = this.running();
    for (let i = 0; i < r.length; i++) {
      const x = r[i];
      if (!Number.isFinite(x.t) || x.fuel < 0 || x.wear < 0) this.stats.invariantViolations++;
      if (i > 0 && !(x.t > r[i - 1].t)) this.stats.invariantViolations++;
      if (x.pos !== i + 1) this.stats.invariantViolations++;
    }
  }

  /** Full timing-screen state after the current lap (serialisable, used by the UI). */
  snapshot() {
    const r = this.running();
    const lead = r[0]?.t ?? 0;
    const leadLap = r[0]?.lastLap || this.circuit.baseLap;
    const row = (x, i) => {
      const gap = x.t - lead;
      return {
        id: x.id, teamId: x.team.id, pos: i + 1, t: +x.t.toFixed(3), gap: +gap.toFixed(3),
        lapsDown: gap > leadLap ? Math.floor(gap / leadLap) : 0,
        interval: i ? +(x.t - r[i - 1].t).toFixed(3) : 0, lastLap: +(x.lastLap || 0).toFixed(3),
        bestLap: Number.isFinite(x.bestLap) ? +x.bestLap.toFixed(3) : null,
        compound: x.compound, tyreAge: x.tyreAge, freshSoft: x.freshSoft, wear: +(x.wear / COMPOUNDS[x.compound].life).toFixed(3),
        mode: x.mode, stops: x.stops, nextStop: x.plan.stops[0] ?? null, penalty: x.penalty,
        damage: +x.damage.toFixed(2), status: 'running', controlled: x.controlled, grid: x.gridPos,
        pitted: x.lastPitLap === this.lap,
      };
    };
    const playerTeam = this.cars.find((c) => c.controlled)?.team;
    return {
      lap: this.lap, totalLaps: this.totalLaps, neutral: this.neutral, wetness: +this.wetness.toFixed(3),
      rain: +(this.weather.rain[Math.min(this.lap + 1, this.weather.rain.length - 1)] ?? 0).toFixed(2),
      trackTemp: +this.trackTemp.toFixed(1), finished: this.finished, ruleWaived: this.ruleWaived,
      forecast: playerTeam ? forecast(this.weather, this.seed, playerTeam.expectation ?? 0, this.lap, 10) : null,
      fastest: this.fastest, teamOrders: { ...this.teamOrders },
      cars: [
        ...r.map(row),
        ...this.cars.filter((x) => x.status !== 'running').map((x) => ({
          id: x.id, teamId: x.team.id, pos: null, status: 'dnf', reason: x.dnf, dnfLap: x.dnfLap,
          t: (x.cum[x.dnfLap - 1] ?? 0) + this.circuit.baseLap * 0.5, controlled: x.controlled, compound: x.compound,
        })),
      ],
    };
  }

  recordSnapshot() {
    this.snapshots.push(this.snapshot());
  }

  finish() {
    this.finished = true;
    const regs = this.regs;
    const finishers = this.running();
    const leader = finishers[0];
    const T = leader ? leader.t : 0;
    const classified = finishers.map((car) => {
      // Lapped cars take the flag on their next crossing after the leader.
      let k = this.totalLaps;
      for (let l = 1; l <= this.totalLaps; l++) if (car.cum[l] >= T) { k = l; break; }
      const time = car.t + car.penalty; // unserved penalties added to race time
      return { car, laps: k, time, lapsDown: this.totalLaps - k };
    });
    classified.sort((a, b) => b.laps - a.laps || a.time - b.time);
    const dnfs = this.cars.filter((x) => x.status === 'dnf').sort((a, b) => b.dnfLap - a.dnfLap);
    const minLaps = Math.ceil(this.totalLaps * 0.9);
    const rows = [];
    classified.forEach((x, i) => rows.push({
      pos: i + 1, id: x.car.id, teamId: x.car.team.id, grid: x.car.gridPos, laps: x.laps,
      time: x.time, gap: x.lapsDown ? null : x.time - classified[0].time, lapsDown: x.lapsDown,
      status: 'finished', stops: x.car.stops, bestLap: x.car.bestLap, penalty: x.car.penalty,
      stints: x.car.stints.map((st) => ({ ...st, to: st.to ?? this.totalLaps })), overtakes: x.car.overtakes,
    }));
    for (const car of dnfs) {
      const laps = (car.dnfLap ?? 1) - 1;
      rows.push({
        pos: laps >= minLaps ? rows.length + 1 : null, id: car.id, teamId: car.team.id, grid: car.gridPos,
        laps, time: null, gap: null, status: 'dnf', reason: car.dnf, stops: car.stops, bestLap: car.bestLap,
        stints: car.stints.map((st) => ({ ...st, to: st.to ?? laps })), overtakes: car.overtakes,
      });
    }
    let p = 0;
    for (const row of rows) {
      if (row.pos == null) { row.points = 0; continue; }
      row.points = regs.points[row.pos - 1] ?? 0;
      p++;
    }
    if (regs.fastestLapPoint && this.fastest) {
      const fr = rows.find((x) => x.id === this.fastest.car);
      if (fr && fr.pos && fr.pos <= 10) fr.points += 1;
    }
    this.result = {
      circuit: this.circuit.id, laps: this.totalLaps, rows, fastest: this.fastest,
      stats: { ...this.stats, winMargin: classified[1] && classified[1].laps === classified[0].laps ? classified[1].time - classified[0].time : null, lapped: classified.filter((x) => x.lapsDown > 0).length, finishers: classified.length },
      raceTime: T,
    };
    this.emit('chequered_flag', { message: leader ? `${leader.driver.name} wins!` : 'Race finished', significant: true });
  }
}

/** Run a race to completion. */
/**
 * A weather call as the team principal hears it: the driver's feel for the track, then the
 * engineer's numbers (wetness now and soon, time per lap, how fast the stop pays back).
 */
export function weatherCall(car, info) {
  const pct = (x) => `${Math.round(x * 100)}%`;
  const from = COMPOUNDS[info.from], to = COMPOUNDS[info.to];
  const rising = info.wetSoon > info.wet + 0.03 || info.rainSoon > 0.6;
  const easing = info.wetSoon < info.wet - 0.03 || (info.rainSoon < 0.3 && info.wet > 0);
  let quote;
  if (from.dry && !to.dry) {
    quote = info.wet < 0.12 ? 'Rain\'s starting, I can feel the grip going on these slicks.'
      : info.wet < 0.35 ? 'It\'s slippery out here, I\'m sliding everywhere on slicks.'
        : 'It\'s undriveable on slicks, I\'m aquaplaning on the straights!';
  } else if (!from.dry && to.dry) {
    quote = info.wet < 0.15 ? 'There\'s a proper dry line now, these tyres are overheating.' : 'A dry line is forming, it\'s drying fast.';
  } else if (info.from === 'I' && info.to === 'W') {
    quote = 'The inters can\'t clear the water any more, it\'s getting heavier.';
  } else if (info.from === 'W' && info.to === 'I') {
    quote = 'The rain\'s easing. The wets are too slow now and they\'re overheating.';
  } else quote = 'Conditions are changing.';
  const name = car.driver.name.split(' ').slice(-1)[0];
  const trend = rising ? `getting wetter (about ${pct(info.wetSoon)} in the next few laps)` : easing ? `drying (about ${pct(info.wetSoon)} in the next few laps)` : 'holding steady';
  const payback = info.perLap > 0.05 ? Math.ceil(info.pitLoss / info.perLap) : null;
  const facts = [
    `Track ${pct(info.wet)} wet, ${trend}. Rain in the next 4 laps: ${pct(info.rainSoon)}.`,
    `${to.name}s are ~${info.perLap.toFixed(1)}s a lap quicker than ${from.name}s over the next few laps.`,
    `A stop costs ~${Math.round(info.pitLoss)}s${payback ? `: it pays back in about ${payback} lap${payback > 1 ? 's' : ''}` : ''}.`,
  ];
  return { quote: `${name}: "${quote}"`, facts };
}

export function simulateRace(cfg) {
  const e = new RaceEngine(cfg);
  while (!e.finished) e.step();
  return { result: e.result, events: e.events, snapshots: e.snapshots, engine: e };
}
