import { state, playerTeam, currentCircuit, standings, teamById, driverById, calendar, getWorld, beginSeason } from '../store.js';
import { esc, circuitSvg, teamDot, ICONS, money, meter } from '../components.js';
import { teamState, teamDrivers } from '../../career/world.js';
import { cap } from '../../career/finance.js';
import { capacity } from '../../career/development.js';
import { render as renderApp } from '../app.js';
import { carCircuitScore } from '../../sim/performance.js';
import { normaliseRecord } from '../../career/season.js';

const STAGE_LABEL = { FP1: 'Free Practice 1', FP2: 'Free Practice 2', FP3: 'Free Practice 3', SQ: 'Sprint Qualifying', SBRIEF: 'Sprint briefing', SPRINT: 'Sprint', SPOST: 'Sprint result', Q: 'Qualifying', BRIEFING: 'Race briefing', RACE: 'Grand Prix', POST: 'Post-race' };

function newsFeed(c, n = 6) {
  const items = c.world.news.slice(0, n);
  if (!items.length) return '';
  return `<section class="section"><h3>Paddock news</h3><div class="newsfeed">${items.map((x) => `<div class="${x.teamId === c.playerTeamId ? 'me' : ''}">${esc(x.text)}</div>`).join('')}</div></section>`;
}

function offseason() {
  const c = state.career;
  const t = playerTeam();
  const ts = teamState(c.world, t.id);
  const st = standings(c.season);
  const pos = st.teams.findIndex((x) => x.id === t.id) + 1;
  const champ = c.champions.find((x) => x.season === c.season);
  const h = ts.history.at(-1);
  const drivers = teamDrivers(c.world, t.id).filter((d) => d.contract && d.contract.years > 0);
  const expiring = teamDrivers(c.world, t.id).filter((d) => d.contract && d.contract.years <= 0);
  const offers = c.world.offseason?.sponsorOffers[t.id] ?? [];
  const emptyTiers = ['title', 'major', 'minor'].filter((tier) => !ts.sponsors.some((s) => s.tier === tier));
  const check = (ok, text, href) => `<a class="row between proj" href="${href}" style="text-decoration:none;color:inherit"><span>${text}</span><span class="badge ${ok ? 'good' : 'warn'}">${ok ? 'Done' : 'To do'}</span></a>`;
  return `<div class="stack">
    <div><div class="eyebrow">Off-season</div><h1>Season ${c.season} review</h1></div>
    ${champ ? `<div class="notice">Champions: <b>${esc(driverById(champ.driver).name)}</b> (${champ.driverPts} pts) and <b>${esc(teamById(champ.team).name)}</b> (${champ.teamPts} pts).</div>` : ''}
    <section class="section stack">
      <div class="grid stats">
        <div class="stat"><span class="v">P${pos}</span><span class="k">Constructors'</span></div>
        <div class="stat"><span class="v">P${ts.expectation}</span><span class="k">Board target</span></div>
        <div class="stat"><span class="v">${money(ts.cash)}</span><span class="k">Cash</span></div>
        <div class="stat"><span class="v">${Math.round(ts.reputation)}</span><span class="k">Reputation</span></div>
      </div>
      <p class="muted" style="margin:0">${pos <= ts.expectation ? 'The board is pleased: you met or beat the target.' : `The board expected P${ts.expectation}. Expect questions if this continues.`} Prize money for P${pos} is paid when the new season starts.</p>
    </section>
    <section class="section stack"><h3 style="margin:0">Before the new season</h3>
      ${check(drivers.length >= 2, `Race drivers signed for next season: ${drivers.length} of 2${expiring.length ? ` (${expiring.map((d) => esc(d.name)).join(', ')} out of contract)` : ''}`, '#/team')}
      ${check(!emptyTiers.length || !offers.length, `Partner slots filled: ${3 - emptyTiers.length} of 3`, '#/team')}
      ${check(true, 'Staff market open: new candidates available', '#/team')}
      ${check(true, 'Facilities: construction can start now (paid from cash)', '#/factory')}
      <p class="muted" style="font-size:13px;margin:0">Empty seats are filled from the market and empty partner slots stay empty. Rival teams make their moves when you start the season.</p>
      <button class="btn primary block" data-act="begin">Start season ${c.season + 1}</button>
    </section>
    ${h ? `<section class="section"><div class="kv"><span>Income last season</span><span>${money(Object.values(h.income).reduce((a, b) => a + b, 0))}</span><span>Cost cap used</span><span>${money(h.capSpend)}</span></div></section>` : ''}
    ${newsFeed(c, 10)}
  </div>`;
}

export function render() {
  const c = state.career;
  if (c.phase === 'offseason') return offseason();
  const t = playerTeam();
  const circuit = currentCircuit();
  const st = standings();
  const dPos = (id) => st.drivers.findIndex((d) => d.id === id) + 1;
  const tPos = st.teams.findIndex((x) => x.id === t.id) + 1;
  const tPts = st.teams.find((x) => x.id === t.id)?.pts ?? 0;
  const myDrivers = getWorld().drivers.filter((d) => d.teamId === t.id);
  const last = c.results.length ? normaliseRecord(c.results[c.results.length - 1]) : null;
  const champ = c.champions?.[c.champions.length - 1];
  const newSeason = c.round === 1 && champ && champ.season === c.season - 1 ? champ : null;
  const ws = c.weekend;

  // Expected competitiveness at the next circuit from car fit alone (engineers' read).
  const fits = getWorld().teams.map((x) => ({ id: x.id, s: carCircuitScore(x.car, circuit) })).sort((a, b) => b.s - a.s);
  const fitRank = fits.findIndex((x) => x.id === t.id) + 1;
  const rainy = circuit.rain >= 0.2;

  return `<div class="stack">
    <div><div class="eyebrow">Season ${c.season} · Round ${c.round} of ${calendar().length}</div>
      <h1>${esc(circuit.name)}${ws.format === 'sprint' ? ' <span class="badge red" style="vertical-align:6px">Sprint</span>' : ''}</h1><p class="muted" style="margin:0">${esc(circuit.location)} · ${esc(circuit.archetype)}</p></div>

    ${newSeason ? `<div class="notice"><b>Season ${newSeason.season} champions:</b> ${esc(driverById(newSeason.driver).name)} (${newSeason.driverPts} pts) and ${esc(teamById(newSeason.team).name)} (${newSeason.teamPts} pts). <a href="#/career">See the season review</a></div>` : ''}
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
          <a class="btn primary" href="#/weekend">${ws.live ? 'Resume race' : 'Go to weekend'}</a></div>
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
          <span class="num">P${dPos(d.id)} · ${st.drivers.find((x) => x.id === d.id)?.pts ?? 0} pts</span></div>`).join('')}
        ${last ? `<hr class="divider" style="margin:4px 0"><div class="muted" style="font-size:13px">Last race: ${esc(getWorld().circuits.find((x) => x.id === last.circuitId).name)} — ${last.race.filter((r) => r.teamId === t.id).map((r) => `${esc(driverById(r.id).name.split(' ').pop())} ${r.pos ? `P${r.pos}` : 'DNF'}`).join(', ')}</div>` : ''}
      </section>
    </div>

    ${management(c, t)}
    ${newsFeed(c)}
    <section class="section">
      <div class="row between"><h3 style="margin:0">Drivers' standings</h3><a class="btn small ghost" href="#/career">Full standings</a></div>
      <table class="table" style="margin-top:10px"><tbody>
        ${st.drivers.slice(0, 5).map((d, i) => `<tr class="${d.teamId === t.id ? 'me' : ''}"><td style="width:36px"><span class="pos">${i + 1}</span></td>
          <td class="name">${teamDot(teamById(d.teamId))}${esc(driverById(d.id).name)}</td><td class="r num">${d.pts}</td></tr>`).join('')}
      </tbody></table>
    </section>
  </div>`;
}

function management(c, t) {
  const ts = teamState(c.world, t.id);
  const capM = cap(getWorld().regs);
  const low = teamDrivers(c.world, t.id).filter((d) => d.morale < 45);
  return `<section class="section stack">
    <div class="row between"><h3 style="margin:0">Team</h3><span class="row" style="gap:6px"><a class="btn small ghost" href="#/factory">Factory</a><a class="btn small ghost" href="#/team">People</a></span></div>
    <div class="grid stats">
      <div class="stat"><span class="v">${money(ts.cash)}</span><span class="k">Cash</span></div>
      <div class="stat"><span class="v">${ts.projects.length}/${capacity(ts)}</span><span class="k">Projects running</span></div>
    </div>
    <div><div class="row between" style="font-size:13px"><span class="muted">Cost cap</span><span class="num">${money(ts.ledger.capSpend)} of ${money(capM)}</span></div>${meter(ts.ledger.capSpend, capM, { label: 'Cost cap' })}</div>
    ${!ts.projects.length ? '<div class="notice">No development running. Start a project in the Factory.</div>' : ''}
    ${low.map((d) => `<div class="notice bad">${esc(d.name)} is unhappy (morale ${Math.round(d.morale)}).</div>`).join('')}
  </section>`;
}

export const actions = {
  begin: () => {
    beginSeason();
    renderApp();
    return false;
  },
};
