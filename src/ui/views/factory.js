import { playerTeam, getWorld, currentCircuit, calendar } from '../store.js';
import { esc, attrBar, teamDot } from '../components.js';
import { carCircuitScore } from '../../sim/performance.js';

const AREAS = [
  ['Front wing', 'Downforce and balance in high-speed corners'],
  ['Rear wing', 'Downforce-versus-drag trade-off'],
  ['Floor & aerodynamics', 'Overall aerodynamic efficiency'],
  ['Power unit', 'Straight-line performance'],
  ['Suspension', 'Mechanical grip, kerbs and tyre wear'],
  ['Cooling & reliability', 'Failure risk and hot-race performance'],
];

export function render() {
  const t = playerTeam();
  const car = t.car;
  const world = getWorld();
  const next = currentCircuit();
  const fits = world.teams.map((x) => ({ t: x, s: carCircuitScore(x.car, next) })).sort((a, b) => b.s - a.s);
  const best = fits[0].s;
  // Where this car is strongest / weakest across the calendar
  const cal = calendar().map((c) => {
    const ranked = world.teams.map((x) => ({ id: x.id, s: carCircuitScore(x.car, c) })).sort((a, b) => b.s - a.s);
    return { c, rank: ranked.findIndex((x) => x.id === t.id) + 1 };
  }).sort((a, b) => a.rank - b.rank);
  return `<div class="stack">
    <div><div class="eyebrow">Factory</div><h1>${esc(t.name)} car</h1><p class="muted" style="margin:0">${esc(t.philosophy ?? '')}</p></div>
    <div class="grid two">
      <section class="section stack" style="gap:10px"><h3>Car characteristics</h3>
        ${attrBar('Downforce', car.downforce)}${attrBar('Aero efficiency', car.aero)}${attrBar('Low drag (top speed)', car.topSpeed)}
        ${attrBar('Power unit', car.power)}${attrBar('Mechanical grip', car.mechGrip)}${attrBar('Braking', car.braking)}
        ${attrBar('Tyre management', car.tyreMgmt)}${attrBar('Reliability', car.reliability)}${attrBar('Cooling', car.cooling)}
      </section>
      <section class="section"><h3>Expected pace at ${esc(next.name)}</h3>
        <table class="table"><tbody>${fits.map((f, i) => `<tr class="${f.t.id === t.id ? 'me' : ''}"><td style="width:30px"><span class="pos">${i + 1}</span></td>
          <td class="name">${teamDot(f.t)}${esc(f.t.name)}</td><td class="r num">${i === 0 ? '—' : `+${((best - f.s) * 0.068 * next.baseLap / 90).toFixed(2)}s`}</td></tr>`).join('')}</tbody></table>
        <p class="muted" style="font-size:13px;margin:10px 0 0">Car only, before drivers, set-up and weekend form.</p></section>
    </div>
    <section class="section"><h3>Strongest and weakest circuits</h3>
      <div class="grid two">
        <div>${cal.slice(0, 4).map((x) => `<div class="row between" style="padding:6px 0"><span>${esc(x.c.name)}</span><span class="badge good">#${x.rank}</span></div>`).join('')}</div>
        <div>${cal.slice(-4).reverse().map((x) => `<div class="row between" style="padding:6px 0"><span>${esc(x.c.name)}</span><span class="badge bad">#${x.rank}</span></div>`).join('')}</div>
      </div></section>
    <section class="section"><h3>Development programme</h3>
      <div class="choices cols">${AREAS.map(([a, d]) => `<div class="choice" style="cursor:default"><span class="t">${a}</span><span class="d">${d}</span></div>`).join('')}</div>
      <div class="notice" style="margin-top:12px">Development projects, facilities and research arrive in Phase 4. They will cost money and time, carry uncertain gains, and run under the cost cap.</div>
    </section>
  </div>`;
}
export const actions = {};
