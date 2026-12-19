import { state, playerTeam, currentCircuit, standings, teamById, driverById, calendar, getWorld, beginSeason, takeJobOffer, decideDilemma } from '../store.js';
import { researchOpen } from '../../career/eras.js';
import { DISMISS_BELOW } from '../../career/principal.js';
import { esc, circuitSvg, teamDot, ICONS, money, meter } from '../components.js';
import { teamState, teamDrivers } from '../../career/world.js';
import { cap } from '../../career/finance.js';
import { capacity } from '../../career/development.js';
import { render as renderApp } from '../app.js';
import { carCircuitScore } from '../../sim/performance.js';
import { normaliseRecord } from '../../career/season.js';
import { trackFit } from '../../sim/track-fit.js';
import { openArea } from './factory.js';
import { navigate } from '../app.js';

const STAGE_LABEL = { FP1: 'Free Practice 1', FP2: 'Free Practice 2', FP3: 'Free Practice 3', SQ: 'Sprint Qualifying', SBRIEF: 'Sprint briefing', SPRINT: 'Sprint', SPOST: 'Sprint result', Q: 'Qualifying', BRIEFING: 'Race briefing', RACE: 'Grand Prix', POST: 'Post-race' };

function newsFeed(c, n = 6) {
  const items = c.world.news.slice(0, n);
  if (!items.length) return '';
  return `<section class="section card-news"><h3>Paddock news</h3><div class="newsfeed">${items.map((x) => `<div class="${x.teamId === c.playerTeamId ? 'me' : ''}" style="--team:${esc(teamById(x.teamId)?.color ?? 'var(--line)')}">${esc(x.text)}</div>`).join('')}</div></section>`;
}

const hm = { message: null };

/** Board confidence: a meter plus what it means. */
function boardCard(c, ts, { compact = false } = {}) {
  const p = c.world.principal;
  if (!p) return '';
  const conf = Math.round(p.confidence);
  const mood = conf >= 60 ? 'The board is behind you.' : conf >= 40 ? 'The board is watching results closely.' : conf >= DISMISS_BELOW ? 'Your job is at risk: the board wants results against the target.' : 'The board has lost confidence.';
  const tone = conf >= 60 ? 'tone-good' : conf >= 40 ? 'tone-warn' : 'tone-bad';
  return `<div class="${tone}"><div class="row between" style="font-size:13px"><span class="muted">Board confidence</span><span class="num tone-t">${conf} / 100</span></div>
    ${meter(conf, 100, { label: 'Board confidence' })}
    ${compact ? '' : `<p class="muted" style="font-size:13px;margin:6px 0 0">${mood} Your personal reputation: ${Math.round(p.reputation)}. Boards judge the constructors' result against their target (P${ts.expectation}), money and rule breaches; below ${DISMISS_BELOW} you are dismissed at the end of the season.</p>`}</div>`;
}

function peopleCard(c, t) {
  const o = c.world.offseason;
  const r = o?.people;
  if (!r) return '';
  const mine = [...r.improved, ...r.declined];
  return `<section class="section stack"><h3 style="margin:0">People</h3>
    ${mine.length ? `<div class="kv">${mine.map((d) => `<span>${esc(d.name)}</span><span class="${d.delta >= 0 ? 'good' : 'bad'}">${d.delta >= 0 ? '+' : ''}${d.delta.toFixed(1)} rating</span>`).join('')}</div>` : ''}
    ${r.retired.length ? `<p style="margin:0"><b>Retired:</b> ${r.retired.map(esc).join(', ')}.</p>` : ''}
    <p class="muted" style="margin:0">${r.juniors.length} young driver${r.juniors.length === 1 ? '' : 's'} join the market (see Team → Drivers for their potential).</p>
  </section>`;
}

function jobsCard(c) {
  const p = c.world.principal;
  if (!p || !p.offers.length) return '';
  return `<section class="section stack"><h3 style="margin:0">${p.dismissed ? 'Choose your next team' : 'Job offers'}</h3>
    ${p.dismissed ? '<div class="notice bad">You have been dismissed. You must take one of these offers before the season starts (the first is taken if you do not choose).</div>' : '<p class="muted" style="margin:0">Other boards want you. Moving takes you, not your car: you inherit their team, money and drivers.</p>'}
    ${p.offers.map((o) => `<div class="proj row between"><span>${teamDot(teamById(o.teamId))}<b>${esc(o.name)}</b> <span class="muted">· finished P${o.lastPos} · ${money(o.cash)} cash</span></span>
      <button class="btn small ${p.dismissed ? 'primary' : ''}" data-act="job" data-arg="${o.teamId}">Accept</button></div>`).join('')}
  </section>`;
}

function dilemmaCard(c) {
  const dl = c.world.dilemma;
  if (!dl) return '';
  return `<section class="section stack" style="border-color:var(--accent)">
    <div class="eyebrow">Breaking point</div>
    <h2 style="margin:0">${esc(dl.title)}</h2>
    <p style="margin:0">${esc(dl.text)}</p>
    ${dl.options.map((o, i) => `<button class="choice" data-act="decide" data-arg="${i}"><span class="t">${esc(o.label)}</span><span class="d">${esc(o.detail)}</span></button>`).join('')}
    <p class="muted" style="font-size:12px;margin:0">Undecided by the end of the next race: "${esc(dl.options.at(-1).label)}" applies.</p>
  </section>`;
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
  const msg = hm.message; hm.message = null;
  const era = c.world.offseason?.newEra;
  return `<div class="stack">
    <div><div class="eyebrow">Off-season</div><h1>Season ${c.season} review</h1></div>
    ${msg ? `<div class="notice ${msg.bad ? 'bad' : ''}" role="status">${esc(msg.text)}</div>` : ''}
    ${era ? `<div class="notice"><b>New regulations for season ${c.season + 1}.</b> Every car is new: most of last year's advantage is gone, and teams that researched the new rules start ahead.</div>` : ''}
    ${champ ? `<div class="notice">Champions: <b>${esc(driverById(champ.driver).name)}</b> (${champ.driverPts} pts) and <b>${esc(teamById(champ.team).name)}</b> (${champ.teamPts} pts).</div>` : ''}
    <section class="section stack">
      <div class="grid stats">
        <div class="stat c-drivers"><span class="v">P${pos}</span><span class="k">Constructors'</span></div>
        <div class="stat c-target"><span class="v">P${ts.expectation}</span><span class="k">Board target</span></div>
        <div class="stat c-money"><span class="v">${money(ts.cash)}</span><span class="k">Cash</span></div>
        <div class="stat c-reputation"><span class="v">${Math.round(ts.reputation)}</span><span class="k">Team reputation</span></div>
      </div>
      <p class="muted" style="margin:0">${pos <= ts.expectation ? 'The board is pleased: you met or beat the target.' : `The board expected P${ts.expectation}. Expect questions if this continues.`} Prize money for P${pos} is paid when the new season starts.</p>
      ${boardCard(c, ts)}
    </section>
    ${jobsCard(c)}
    ${peopleCard(c, t)}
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

    ${(() => { const m = hm.message; hm.message = null; return m ? `<div class="notice ${m.bad ? 'bad' : ''}" role="status">${esc(m.text)}</div>` : ''; })()}
    ${dilemmaCard(c)}
    ${newSeason ? `<div class="notice"><b>Season ${newSeason.season} champions:</b> ${esc(driverById(newSeason.driver).name)} (${newSeason.driverPts} pts) and ${esc(teamById(newSeason.team).name)} (${newSeason.teamPts} pts). <a href="#/career">See the season review</a></div>` : ''}
    <div class="grid two">
      <section class="section stack card-track" style="--team:${esc(t.color)}">
        <div class="mini-map">${circuitSvg(circuit)}</div>
        <div class="grid stats">
          <div class="stat c-car"><span class="v">${circuit.laps}</span><span class="k">Laps</span></div>
          <div class="stat c-setup"><span class="v">${circuit.lengthKm.toFixed(2)}</span><span class="k">km per lap</span></div>
          <div class="stat ${fitRank <= 3 ? 'c-good' : fitRank <= 6 ? 'c-warn' : 'c-bad'}"><span class="v">#${fitRank}<span class="muted" style="font-size:15px"> of 10</span></span><span class="k">Car suited to track</span></div>
          <div class="stat ${rainy ? 'c-rain' : 'c-sun'}"><span class="v" style="display:flex;gap:6px;align-items:center">${rainy ? ICONS.rain : ICONS.sun}<span style="font-size:18px">${Math.round(circuit.rain * 100)}%</span></span><span class="k">Rain risk</span></div>
        </div>
        <div class="row between"><span class="muted">Next: <b style="color:var(--text)">${STAGE_LABEL[ws.stage] ?? ws.stage}</b></span>
          <a class="btn primary" href="#/weekend">${ws.live ? 'Resume race' : 'Go to weekend'}</a></div>
      </section>

      <section class="section stack card-champ">
        <h3>Championship</h3>
        <div class="grid stats">
          <div class="stat c-drivers"><span class="v">P${tPos}</span><span class="k">Constructors'</span></div>
          <div class="stat c-money"><span class="v">${tPts}</span><span class="k">Points</span></div>
          <div class="stat c-target"><span class="v">P${t.expectation}</span><span class="k">Board target</span></div>
        </div>
        <hr class="divider" style="margin:4px 0">
        ${myDrivers.map((d) => `<div class="row between my-driver" style="--team:${esc(t.color)}"><span><b>${esc(d.name)}</b> <span class="muted">· age ${d.age}</span></span>
          <span class="num"><b class="${dPos(d.id) <= 3 ? 'pos p' + dPos(d.id) : dPos(d.id) <= 10 ? 'pts-t' : ''}">P${dPos(d.id)}</b> · ${st.drivers.find((x) => x.id === d.id)?.pts ?? 0} pts</span></div>`).join('')}
        ${last ? `<hr class="divider" style="margin:4px 0"><div class="muted" style="font-size:13px">Last race: ${esc(getWorld().circuits.find((x) => x.id === last.circuitId).name)} — ${last.race.filter((r) => r.teamId === t.id).map((r) => `${esc(driverById(r.id).name.split(' ').pop())} ${r.pos ? `P${r.pos}` : 'DNF'}`).join(', ')}</div>` : ''}
      </section>
    </div>

    ${trackCard(circuit, t)}
    ${management(c, t)}
    ${newsFeed(c)}
    <section class="section card-stand">
      <div class="row between"><h3 style="margin:0">Drivers' standings</h3><a class="btn small ghost" href="#/career">Full standings</a></div>
      <table class="table" style="margin-top:10px"><tbody>
        ${st.drivers.slice(0, 5).map((d, i) => `<tr class="${d.teamId === t.id ? 'me' : ''}"><td style="width:36px"><span class="pos${i < 3 ? ` p${i + 1}` : ''}">${i + 1}</span></td>
          <td class="name">${teamDot(teamById(d.teamId))}${esc(driverById(d.id).name)}</td><td class="r num">${d.pts}</td></tr>`).join('')}
      </tbody></table>
    </section>
  </div>`;
}

/** This circuit against our car: where the lap is won and lost, and what else matters. */
function trackCard(circuit, t) {
  const teams = getWorld().teams;
  const f = trackFit(teams, t.id, circuit);
  const n = teams.length;
  const tone = (r) => (r <= 3 ? 'good' : r <= 6 ? 'warn' : 'bad');
  const sec = (x) => `${x <= 0 ? '−' : '+'}${Math.abs(x).toFixed(2)}s`;
  return `<section class="section stack card-fit">
    <h3 style="margin:0">${esc(circuit.name)} vs our car</h3>
    <p class="fit-sum"><span class="${f.strength.rank <= 3 ? 'good-t' : ''}">Best: <b>${esc(f.strength.label)}</b> (#${f.strength.rank})</span>${f.weakness ? `<span class="${f.weakness.rank > 6 ? 'bad-t' : f.weakness.rank > 3 ? 'warn-t' : ''}">Weakest: <b>${esc(f.weakness.label)}</b> (#${f.weakness.rank})</span>` : ''}
      <span class="muted">Overall ${f.total <= 0 ? `${Math.abs(f.total).toFixed(2)}s a lap faster` : `${f.total.toFixed(2)}s a lap slower`} than the average car.</span></p>
    <div class="fit-rows">${f.rows.map((r) => `<div class="fit-row">
      <span class="fit-l">${esc(r.label)}</span>
      <span class="fit-w" title="Share of the lap time"><i style="width:${Math.min(100, Math.round(r.weight * 200))}%"></i></span><span class="fit-pct">${Math.round(r.weight * 100)}%</span>
      <span class="fit-rank ${tone(r.rank)}" title="Our rank of ${n} on this">#${r.rank}</span>
      <span class="fit-s ${r.sec <= 0 ? 'good-t' : 'bad-t'}" title="Per lap against the average car">${sec(r.sec)}</span></div>`).join('')}</div>
    <p class="muted" style="font-size:12px;margin:0">% = share of the lap. # = our rank of ${n}. Time = gained or lost per lap against the average car.</p>
    ${f.factors.length ? `<ul class="fit-factors">${f.factors.map((x) => `<li><b>${esc(x.label)}</b>${x.rank ? ` <span class="fit-rank ${tone(x.rank)}">#${x.rank}</span>` : ''}: ${esc(x.detail)}</li>`).join('')}</ul>` : ''}
    ${f.weakness ? `<button class="btn small" data-act="fitFactory" data-arg="${f.weakness.area}" style="align-self:flex-start">Improve ${esc(f.weakness.label.toLowerCase())}: ${esc(f.weakness.areaLabel)} ›</button>` : ''}
  </section>`;
}

function management(c, t) {
  const ts = teamState(c.world, t.id);
  const capM = cap(getWorld().regs);
  const low = teamDrivers(c.world, t.id).filter((d) => d.morale < 45);
  return `<section class="section stack card-team">
    <div class="row between"><h3 style="margin:0">Team</h3><span class="row" style="gap:6px"><a class="btn small ghost" href="#/factory">Factory</a><a class="btn small ghost" href="#/team">People</a></span></div>
    <div class="grid stats">
      <div class="stat c-money"><span class="v">${money(ts.cash)}</span><span class="k">Cash</span></div>
      <div class="stat c-factory"><span class="v">${ts.projects.length}/${capacity(ts)}</span><span class="k">Projects running</span></div>
    </div>
    <div class="cap-meter"><div class="row between" style="font-size:13px"><span class="muted">Cost cap</span><span class="num">${money(ts.ledger.capSpend)} of ${money(capM)}</span></div>${meter(ts.ledger.capSpend, capM, { label: 'Cost cap' })}</div>
    ${boardCard(c, ts, { compact: true })}
    ${(ts.temp ?? []).map((e) => `<div class="notice">${esc(e.label)} (until after race ${e.until.round}).</div>`).join('')}
    ${researchOpen(c.world, c.season) ? `<div class="notice">New regulations arrive next season. Research for the new car is open in the Factory${ts.eraBank ? ` (banked so far: ${ts.eraBank.toFixed(1)})` : ''}.</div>` : ''}
    ${!ts.projects.length ? '<a class="notice notice-factory" href="#/factory">No development running. Start a project in the Factory →</a>' : ''}
    ${low.map((d) => `<div class="notice bad">${esc(d.name)} is unhappy (morale ${Math.round(d.morale)}).</div>`).join('')}
  </section>`;
}

export const actions = {
  fitFactory: (el) => { openArea(el.dataset.arg); navigate('factory'); return false; },
  decide: (el) => {
    const title = state.career.world.dilemma?.title;
    const r = decideDilemma(Number(el.dataset.arg));
    if (!r.ok) hm.message = { text: r.reason, bad: true };
    else hm.message = { text: `${title}: decision made.` };
    renderApp();
    return false;
  },
  job: (el) => {
    const p = state.career.world.principal;
    const o = p.offers.find((x) => x.teamId === el.dataset.arg);
    if (!p.dismissed && !confirm(`Leave ${playerTeam().name} and join ${o.name}?`)) return false;
    const r = takeJobOffer(el.dataset.arg);
    hm.message = r.ok ? { text: `Welcome to ${o.name}. Their drivers, money and partners are now yours to manage.` } : { text: r.reason, bad: true };
    renderApp();
    return false;
  },
  begin: () => {
    beginSeason();
    renderApp();
    return false;
  },
};
