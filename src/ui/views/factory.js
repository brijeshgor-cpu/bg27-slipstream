// Factory: the car, development projects under the cost cap, facilities and outcomes.
import { state, playerTeam, getWorld, currentCircuit, calendar, careerCtx, ROUNDS, touchWorld } from '../store.js';
import { esc, attrBar, teamDot, money, meter, delta } from '../components.js';
import { carCircuitScore } from '../../sim/performance.js';
import { teamState } from '../../career/world.js';
import {
  AREAS, AREA_KEYS, SIZES, SIZE_KEYS, quote, quoteValue, capacity, aeroAllowance, headroom,
} from '../../career/development.js';
import { FACILITIES, FACILITY_KEYS, upgradeCost, UPGRADE_ROUNDS, cap, capRunRate } from '../../career/finance.js';
import { startProject, cancelProject, startUpgrade } from '../../career/manager.js';
import { stakes, devBudget } from '../../career/ai.js';
import { teamDrivers } from '../../career/world.js';
import { researchOpen, BANK_VALUE } from '../../career/eras.js';
import { fittedAfter, freshParts, partsTotals } from '../parts.js';

const ui = { area: null, msg: null, focus: false };

/** Open the 'Start a project' panel on an area (used by the practice read-out link). */
export function openArea(area) { ui.area = area; ui.msg = null; ui.focus = true; }

export function mount(root) {
  if (!ui.focus) return;
  ui.focus = false;
  // After the app's own scroll reset: bring the chosen area's quotes into view.
  requestAnimationFrame(() => root.querySelector(`[data-act="area"][data-arg="${ui.area}"]`)?.scrollIntoView({ block: 'start', behavior: 'smooth' }));
}
const ATTR_LABEL = {
  downforce: 'Downforce', aero: 'Aero efficiency', topSpeed: 'Low drag', power: 'Power unit', mechGrip: 'Mechanical grip',
  braking: 'Braking', tyreMgmt: 'Tyre management', reliability: 'Reliability', cooling: 'Cooling', future: 'Next-year research',
};
const gainChips = (g, spread) => Object.entries(g).map(([k, v]) => `<span class="gain ${v < 0 ? 'neg' : ''}">${ATTR_LABEL[k]} ${delta(v)}${spread && v > 0 ? ` ±${(v * spread).toFixed(1)}` : ''}</span>`).join('');
const ATTR_AREA = { downforce: 'aero', aero: 'efficiency', topSpeed: 'efficiency', power: 'power', mechGrip: 'chassis', braking: 'chassis', tyreMgmt: 'tyres', reliability: 'reliability', cooling: 'reliability', future: 'future' };
const FAC_AREA = { windTunnel: 'aero', simulator: 'chassis', factory: 'power' };
const levelBar = (l) => `<span class="level" aria-label="Level ${l} of 5">${[1, 2, 3, 4, 5].map((i) => `<i class="${i <= l ? 'on' : ''}"></i>`).join('')}</span>`;

export function render() {
  const t = playerTeam();
  const c = state.career;
  const ts = teamState(c.world, t.id);
  const world = getWorld();
  const regs = world.regs;
  const next = currentCircuit();
  const ctx = careerCtx();
  const off = c.phase === 'offseason';
  const fits = world.teams.map((x) => ({ t: x, s: carCircuitScore(x.car, next) })).sort((a, b) => b.s - a.s);
  const best = fits[0].s;
  const cal = calendar().map((circ) => {
    const ranked = world.teams.map((x) => ({ id: x.id, s: carCircuitScore(x.car, circ) })).sort((a, b) => b.s - a.s);
    return { c: circ, rank: ranked.findIndex((x) => x.id === t.id) + 1 };
  }).sort((a, b) => a.rank - b.rank);

  const left = off ? ROUNDS : ROUNDS - ctx.round;
  const capM = cap(regs);
  const committed = off ? 0 : left * capRunRate(ts, ROUNDS);
  const slots = capacity(ts);
  const msg = ui.msg;
  ui.msg = null; // shown once
  const fresh = freshParts(ts, c);
  const newGain = partsTotals(fresh);
  const newNote = (k) => (newGain[k] ? ` <span class="new-chip ${newGain[k] < 0 ? 'neg' : ''}" title="Changed by parts fitted after the last race">${delta(newGain[k])} new</span>` : '');
  const fitLine = (p) => {
    const f = fittedAfter(p, c);
    const r = f.ready;
    return `<div class="fit-when"><span class="nyet">Not on the car yet</span> Ready for Round ${r.round}${r.name ? ` (${esc(r.name)})` : ''}${r.season !== c.season ? ` of season ${r.season}` : ''}</div>`;
  };

  return `<div class="stack">
    <div><div class="eyebrow">Factory</div><h1>${esc(t.name)} car</h1><p class="muted" style="margin:0">${esc(t.philosophy ?? '')}</p></div>
    ${msg ? `<div class="notice ${msg.bad ? 'bad' : ''}" role="status">${esc(msg.text)}</div>` : ''}

    <section class="section stack card-cap">
      <div class="row between"><h3 style="margin:0">Cost cap · season ${c.season}</h3><span class="num">${money(ts.ledger.capSpend)} of ${money(capM)}</span></div>
      ${meter(ts.ledger.capSpend, capM, { committed, label: 'Cost cap usage' })}
      <div class="kv cap-kv">
        <span>Committed running costs (rest of season)</span><span>${money(committed)}</span>
        <span>Available for development</span><span><b>${money(off ? 0 : devBudget(ts, regs, ctx.round, ROUNDS, teamDrivers(c.world, ts.id)))}</b></span>
        <span>Cash in the bank</span><span>${money(ts.cash)}</span>
        <span>Aero testing allowance</span><span>${Math.round(aeroAllowance(ts, regs) * 100)}%</span>
      </div>
      <p class="muted" style="font-size:12px;margin:0">Available = what fits under the cap and what cash allows after the rest of this season's salaries and running costs (keeping a small reserve). Inside the cap: staff, race operations, facility upkeep and development. Outside: driver salaries and facility construction. A breach is fined at twice the overspend and costs 10% of next year's aero testing.</p>
    </section>

    <section class="section stack card-dev">
      <div class="row between"><h3 style="margin:0">Development projects</h3><span class="badge slots-badge">${ts.projects.length} of ${slots} slots</span></div>
      ${ts.projects.length ? ts.projects.map((p) => `<div class="proj area-${p.area}">
        <div class="row between"><b>${esc(AREAS[p.area].label)} · ${esc(SIZES[p.size].label)}</b><span class="muted" style="font-size:13px">${p.roundsLeft} race${p.roundsLeft === 1 ? '' : 's'} to go</span></div>
        <div class="progress"><i style="width:${(1 - p.roundsLeft / p.rounds) * 100}%"></i></div>
        <div class="gains">${gainChips(p.expected, p.spread)}</div>
        ${fitLine(p)}
        <div class="row between"><span class="muted" style="font-size:12px">Cost ${money(p.cost)} (spent)</span><button class="btn small ghost" data-act="cancel" data-arg="${p.uid}">Cancel</button></div>
      </div>`).join('') : '<p class="muted" style="margin:0">No projects running. Every race without development is a race your rivals gain on you.</p>'}
      ${off ? '<div class="notice">Development resumes when the new season starts (the cost cap resets then).</div>' : newProject(ts, regs, ts.projects.length >= slots)}
    </section>

    <section class="section stack card-fac">
      <h3 style="margin:0">Facilities</h3>
      ${FACILITY_KEYS.map((f) => {
        const lvl = ts.facilities[f];
        const up = ts.upgrades.find((u) => u.facility === f);
        return `<div class="row between fac-row area-${FAC_AREA[f] ?? 'power'}" style="gap:12px;flex-wrap:wrap"><div><b class="fac-t">${esc(FACILITIES[f].label)}</b> ${levelBar(lvl)}<div class="muted" style="font-size:12px">${esc(FACILITIES[f].blurb)}</div></div>
          ${up ? `<span class="badge">Level ${up.to} in ${up.roundsLeft} races</span>` : lvl >= 5 ? '<span class="badge good">Maximum</span>'
    : `<button class="btn small" data-act="upgrade" data-arg="${f}" ${ts.cash < upgradeCost(lvl) ? 'disabled' : ''}>Build level ${lvl + 1} · ${money(upgradeCost(lvl))}</button>`}</div>`;
      }).join('')}
      <p class="muted" style="font-size:12px;margin:0">Construction takes ${UPGRADE_ROUNDS} races, is paid from cash and sits outside the cost cap. Upkeep (inside the cap) rises with each level.</p>
    </section>

    <div class="grid two">
      <section class="section stack car-attrs" style="gap:10px"><h3>Car characteristics</h3>
        ${Object.entries(ATTR_LABEL).filter(([k]) => Number.isFinite(t.car[k])).map(([k, l]) => `<div class="area-${ATTR_AREA[k]}">${attrBar(l, t.car[k], { note: newNote(k) })}</div>`).join('')}
        <p class="muted" style="font-size:12px;margin:0">Colours match the Factory project that improves each one. Gains shrink as an attribute nears the technical limit, so a car far behind develops faster per dollar.</p>
      </section>
      <section class="section"><h3>Expected pace at ${esc(next.name)}</h3>
        <table class="table"><tbody>${fits.map((f, i) => `<tr class="${f.t.id === t.id ? 'me' : ''}"><td style="width:30px"><span class="pos${i < 3 ? ` p${i + 1}` : ''}">${i + 1}</span></td>
          <td class="name">${teamDot(f.t)}${esc(f.t.name)}</td><td class="r num">${i === 0 ? '—' : `+${((best - f.s) * 0.068 * next.baseLap / 90).toFixed(2)}s`}</td></tr>`).join('')}</tbody></table>
        <p class="muted" style="font-size:13px;margin:10px 0 0">Car only, before drivers, set-up and weekend form.</p></section>
    </div>

    <section class="section"><h3>Strongest and weakest circuits</h3>
      <div class="grid two">
        <div class="circ-list circ-good"><div class="circ-h">Best suited</div>${cal.slice(0, 4).map((x) => `<div class="row between" style="padding:6px 0"><span>${esc(x.c.name)}</span><span class="badge good">#${x.rank}</span></div>`).join('')}</div>
        <div class="circ-list circ-bad"><div class="circ-h">Least suited</div>${cal.slice(-4).reverse().map((x) => `<div class="row between" style="padding:6px 0"><span>${esc(x.c.name)}</span><span class="badge bad">#${x.rank}</span></div>`).join('')}</div>
      </div></section>

    ${ts.devLog.length ? `<section class="section stack"><h3 style="margin:0">Recent results from the factory</h3>
      ${ts.devLog.slice(0, 8).map((e) => `<div class="proj area-${e.area}"><div class="row between"><b>${esc(AREAS[e.area].label)} · ${esc(SIZES[e.size].label)}</b>
        <span class="badge ${e.factor >= 1.1 ? 'good' : e.factor >= 0.85 ? '' : 'bad'}">${Math.round(e.factor * 100)}% of target</span></div>
        <div class="gains">${gainChips(e.gains)}</div><span class="muted" style="font-size:12px">S${e.season} R${e.round} · ${money(e.cost)}</span></div>`).join('')}
    </section>` : ''}
  </div>`;
}

function newProject(ts, regs, full) {
  const cal = calendar();
  const area = ui.area;
  const st = stakes(state.career.world, ts);
  return `<details class="stack" ${area ? 'open' : ''}><summary><b>Start a project</b>${full ? ' <span class="muted">(all slots busy)</span>' : ''}</summary>
    ${researchOpen(state.career.world, state.career.season) ? `<div class="notice" style="margin-top:10px">New regulations arrive next season. Research banked now (${(ts.eraBank ?? 0).toFixed(1)} so far) is worth about +${BANK_VALUE} per unit on every attribute of next year's car; this year's car gains nothing from it. Rivals are doing the same.</div>` : ''}
    <div class="choices cols" style="margin-top:10px">${[...AREA_KEYS, ...(researchOpen(state.career.world, state.career.season) ? ['future'] : [])].map((a) => {
      if (AREAS[a].future) {
        return `<button class="choice area-card area-${a}" data-act="area" data-arg="${a}" aria-pressed="${area === a}"><span class="t">${esc(AREAS[a].label)}</span><span class="d">${esc(AREAS[a].blurb)}</span></button>`;
      }
      const keys = Object.keys(AREAS[a].gains);
      const hr = keys.reduce((s, k) => s + headroom(ts.car[k]), 0) / keys.length;
      return `<button class="choice area-card area-${a}" data-act="area" data-arg="${a}" aria-pressed="${area === a}">
        <span class="t">${esc(AREAS[a].label)}</span><span class="d">${esc(AREAS[a].blurb)}</span>
        <span class="d">Development headroom: <b>${hr > 1.6 ? 'large' : hr > 0.8 ? 'good' : hr > 0.35 ? 'limited' : 'very little'}</b></span></button>`;
    }).join('')}</div>
    ${area ? `<div class="stack" style="margin-top:10px">${SIZE_KEYS.map((s) => {
      const q = quote(ts, area, s, regs);
      const fut = AREAS[area].future;
      const value = fut ? 0 : quoteValue(q, ts.car, cal, st);
      const lap = value * 0.068;
      return `<div class="proj area-${area}"><div class="row between"><b>${esc(SIZES[s].label)}</b><span class="num">${money(q.cost)} · ${q.rounds} races</span></div>
        <div class="gains">${gainChips(q.expected, q.spread)}</div>
        <div class="row between"><span class="muted" style="font-size:12px">${fut ? `Banked for next year's car (~+${(q.expected.future * BANK_VALUE).toFixed(1)} per attribute)` : `Est. ${lap >= 0 ? '−' : '+'}${Math.abs(lap).toFixed(3)}s per lap`} · ${q.spread > 0.5 ? 'high' : q.spread > 0.3 ? 'medium' : 'low'} uncertainty</span>
          <button class="btn small primary" data-act="start" data-arg="${s}" ${full ? 'disabled' : ''}>Start</button></div></div>`;
    }).join('')}</div>` : ''}
  </details>`;
}

const flash = (text, bad = false) => { ui.msg = { text, bad }; };

export const actions = {
  area: (el) => { ui.area = ui.area === el.dataset.arg ? null : el.dataset.arg; ui.msg = null; },
  start: (el) => {
    const r = startProject(state.career.world, state.career.playerTeamId, ui.area, el.dataset.arg, careerCtx());
    flash(r.ok ? `${AREAS[ui.area].label} ${SIZES[el.dataset.arg].label.toLowerCase()} started: ${r.project.rounds} races.` : r.reason, !r.ok);
    if (r.ok) ui.area = null;
    touchWorld();
  },
  cancel: (el) => {
    if (!confirm('Cancel this project? The money already spent is lost.')) return false;
    cancelProject(state.career.world, state.career.playerTeamId, Number(el.dataset.arg));
    flash('Project cancelled.');
    touchWorld();
  },
  upgrade: (el) => {
    const r = startUpgrade(state.career.world, state.career.playerTeamId, el.dataset.arg, careerCtx());
    flash(r.ok ? `${FACILITIES[el.dataset.arg].label}: construction started.` : r.reason, !r.ok);
    touchWorld();
  },
};
