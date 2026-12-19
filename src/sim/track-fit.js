// How a car suits a circuit: the same four demands carCircuitScore() uses, broken out so the
// player can see where the lap time is won and lost against the field.
import { K, scale } from './performance.js';

export const DEMANDS = [
  { key: 'hs', label: 'Fast corners', score: (c) => 0.6 * c.downforce + 0.4 * c.aero, area: 'aero', areaLabel: 'Aerodynamics' },
  { key: 'ls', label: 'Slow corners', score: (c) => 0.55 * c.mechGrip + 0.45 * c.downforce, area: 'chassis', areaLabel: 'Chassis & suspension' },
  { key: 'st', label: 'Straights', score: (c) => 0.6 * c.power + 0.4 * c.topSpeed, area: 'power', areaLabel: 'Power unit' },
  { key: 'br', label: 'Braking zones', score: (c) => 0.7 * c.braking + 0.3 * c.mechGrip, area: 'chassis', areaLabel: 'Chassis & suspension' },
];

const rankOf = (vals, mine) => 1 + vals.filter((v) => v > mine + 1e-9).length;

/**
 * teams: [{id, car}]; returns demand rows (weight = share of the lap, sec = time vs the field
 * average per lap, negative = faster) and race factors (tyre wear, heat, overtaking).
 */
export function trackFit(teams, teamId, circuit) {
  const me = teams.find((t) => t.id === teamId);
  const s = scale(circuit);
  const rows = DEMANDS.map((d) => {
    const vals = teams.map((t) => d.score(t.car));
    const mine = d.score(me.car);
    const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
    const weight = circuit.profile[d.key];
    return { ...d, weight, rank: rankOf(vals, mine), sec: -(mine - avg) * K.carSecPerPoint * s * weight };
  });
  const attrRank = (k) => rankOf(teams.map((t) => t.car[k]), me.car[k]);
  const factors = [];
  if (circuit.deg >= 1.15) factors.push({ label: 'High tyre wear', detail: 'Our tyre management rank: matters for the race, not qualifying.', rank: attrRank('tyreMgmt'), area: 'tyres' });
  else if (circuit.deg <= 0.8) factors.push({ label: 'Low tyre wear', detail: 'Tyres last: fewer stops, track position counts.', rank: null });
  if (circuit.temp >= 42) factors.push({ label: 'Hot track', detail: 'Our cooling rank: weak cooling means more failures in the heat.', rank: attrRank('cooling'), area: 'reliability' });
  if (circuit.overtaking >= 0.7) factors.push({ label: 'Hard to overtake', detail: 'Qualifying position is worth more than usual.', rank: null });
  else if (circuit.overtaking <= 0.35) factors.push({ label: 'Easy to overtake', detail: 'A bad grid slot can be recovered in the race.', rank: null });
  // Best and weakest by rank against the field (ties broken by time), so even a front-running
  // car gets a weakest area to aim upgrades at.
  const byRank = [...rows].sort((a, b) => a.rank - b.rank || a.sec - b.sec);
  const best = byRank[0], worst = byRank.at(-1);
  return {
    rows, factors, total: rows.reduce((a, r) => a + r.sec, 0),
    strength: best,
    weakness: worst !== best && (worst.rank > best.rank || worst.sec > best.sec) ? worst : null,
  };
}
