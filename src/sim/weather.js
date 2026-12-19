// Weather: a pre-generated, seeded "truth" timeline per race, plus an imperfect forecast
// view for teams. Track wetness evolves inside the race engine from rain intensity.

import { rand, gauss, P } from './rng.js';

/**
 * @returns {{ rain: number[], trackTempBase: number, airTemp: number, events: object[] }}
 * rain[lap] = rain intensity 0..1 during that lap (index 0 = pre-race / grid).
 */
export function generateWeather(seed, circuit, laps, opts = {}) {
  const rain = new Array(laps + 2).fill(0);
  const events = [];
  const rainChance = opts.forceRain ? 1 : opts.forceDry ? 0 : circuit.rain;
  if (rand(seed, P.WEATHER, 1) < rainChance) {
    const nEvents = rand(seed, P.WEATHER, 2) < 0.3 ? 2 : 1;
    for (let e = 0; e < nEvents; e++) {
      // Rain can already be falling at the start (25%) or arrive mid-race.
      const preStart = rand(seed, P.WEATHER, 3, e) < 0.25;
      const start = preStart ? 0 : Math.floor(rand(seed, P.WEATHER, 4, e) * laps * 0.85);
      const duration = Math.max(3, Math.round(laps * (0.08 + rand(seed, P.WEATHER, 5, e) * 0.35)));
      const intensity = 0.15 + Math.pow(rand(seed, P.WEATHER, 6, e), 1.3) * 0.85;
      for (let l = start; l < Math.min(laps + 2, start + duration); l++) {
        const shape = Math.min(1, (l - start + 1) / 3, (start + duration - l) / 3);
        rain[l] = Math.max(rain[l], intensity * Math.max(0.3, shape));
      }
      events.push({ start, duration, intensity: +intensity.toFixed(2) });
    }
  }
  const trackTempBase = circuit.temp + gauss(seed, P.TEMP, 1) * 4;
  return { rain, trackTempBase, airTemp: trackTempBase - 12, events, rainChance };
}

/**
 * Forecast as seen by a team: rain probability per lap for the next `horizon` laps.
 * Accuracy decays with distance; timing error is shared per (team, race) so the
 * forecast is consistently early/late rather than white noise.
 */
export function forecast(weather, seed, teamIdx, fromLap, horizon = 10) {
  const shift = Math.round(gauss(seed, P.WEATHER, 50, teamIdx) * 2);
  const clim = weather.rainChance ?? 0.1;
  const out = [];
  for (let k = 1; k <= horizon; k++) {
    const l = Math.min(weather.rain.length - 1, Math.max(0, fromLap + k + shift));
    const truth = weather.rain[l] > 0.05 ? 1 : 0;
    // Skill decays with range towards climatology (the circuit's base rain chance), not 50/50.
    const skill = Math.max(0.15, 0.97 - k * 0.035);
    const noise = gauss(seed, P.WEATHER, 60 + teamIdx, fromLap * 64 + k) * 0.04;
    out.push(Math.max(0, Math.min(1, skill * truth + (1 - skill) * clim * 0.5 + noise)));
  }
  return out;
}
