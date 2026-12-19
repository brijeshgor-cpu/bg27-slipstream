import { state, playerTeam, currentCircuit, standings, teamById, driverById, calendar, getWorld } from '../store.js';
import { esc, circuitSvg, teamDot, ICONS } from '../components.js';
import { carCircuitScore } from '../../sim/performance.js';

const STAGE_LABEL = { FP1: 'Free Practice 1', FP2: 'Free Practice 2', FP3: 'Free Practice 3', Q: 'Qualifying', BRIEFING: 'Race briefing', RACE: 'Grand Prix', POST: 'Post-race' };

export function render() {
  const c = state.career;
  const t = playerTeam();
  const circuit = currentCircuit();
  const st = standings();
  const dPos = (id) => st.drivers.findIndex((d) => d.id === id) + 1;
  const tPos = st.teams.findIndex((x) => x.id === t.id) + 1;
  const tPts = st.teams.find((x) => x.id === t.id)?.pts ?? 0;
  const myDrivers = getWorld().drivers.filter((d) => d.teamId === t.id);
  const last = [...c.results].reverse().find(() => true);
  const ws = c.weekend;

  // Expected competitiveness at the next circuit from car fit alone (engineers' read).
  const fits = getWorld().teams.map((x) => ({ id: x.id, s: carCircuitScore(x.car, circuit) })).sort((a, b) => b.s - a.s);
  const fitRank = fits.findIndex((x) => x.id === t.id) + 1;
  const rainy = circuit.rain >= 0.2;

  return `<div class="stack">
    <div><div class="eyebrow">Season ${c.season} · Round ${c.round} of ${calendar().length}</div>
      <h1>${esc(circuit.name)}</h1><p class="muted" style="margin:0">${esc(circuit.location)} · ${esc(circuit.archetype)}</p></div>

    <div class="grid two">
      <section class="section stack">
        <div class="mini-map">${circuitSvg(circuit)}</div>
        <div class="grid stats">
          <div class="stat"><span class="v">${circuit.laps}</span><span class="k">Laps</span></div>
          <div class="stat"><span class="v">${circuit.lengthKm.toFixed(2)}</span><span class="k">km per lap</span></div>
          <div class="stat"><span class="v">#${fitRank}<span class="muted" style="font-size:15px"> of 10</span></span><span class="k">Car suited to track</span></div>
          <div class="stat"><span class="v" style="display:flex;gap:6px;align-items:center">${rainy ? ICONS.rain : ICONS.sun}<span style="font-size:18px">${Math.round(circuit.rain * 100)}%</span></span><span class="k">Rain risk</span></div>
        </div>
        <div class="row between"><span class="muted">Next: <b style="color:var(--text)">${STAGE_LABEL[ws.stage] ?? ws.stage}</b></span>
          <a class="btn primary" href="#/weekend">Go to weekend</a></div>
      </section>

      <section class="section stack">
        <h3>Championship</h3>
        <div class="grid stats">
          <div class="stat"><span class="v">P${tPos}</span><span class="k">Constructors'</span></div>
          <div class="stat"><span class="v">${tPts}</span><span class="k">Points</span></div>
          <div class="stat"><span class="v">P${t.expectation}</span><span class="k">Board target</span></div>
        </div>
        <hr class="divider" style="margin:4px 0">
        ${myDrivers.map((d) => `<div class="row between"><span><b>${esc(d.name)}</b> <span class="muted">· age ${d.age}</span></span>
          <span class="num">P${dPos(d.id)} · ${c.points.drivers[d.id] ?? 0} pts</span></div>`).join('')}
        ${last ? `<hr class="divider" style="margin:4px 0"><div class="muted" style="font-size:13px">Last race: ${esc(getWorld().circuits.find((x) => x.id === last.circuitId).name)} — ${last.rows.filter((r) => r.teamId === t.id).map((r) => `${esc(driverById(r.id).name.split(' ').pop())} ${r.pos ? `P${r.pos}` : 'DNF'}`).join(', ')}</div>` : ''}
      </section>
    </div>

    <section class="section">
      <div class="row between"><h3 style="margin:0">Drivers' standings</h3><a class="btn small ghost" href="#/career">Full standings</a></div>
      <table class="table" style="margin-top:10px"><tbody>
        ${st.drivers.slice(0, 5).map((d, i) => `<tr class="${d.teamId === t.id ? 'me' : ''}"><td style="width:36px"><span class="pos">${i + 1}</span></td>
          <td class="name">${teamDot(teamById(d.teamId))}${esc(driverById(d.id).name)}</td><td class="r num">${d.pts}</td></tr>`).join('')}
      </tbody></table>
    </section>
  </div>`;
}

export const actions = {};
