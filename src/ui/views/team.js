// Team: money, people and partners. Staff, drivers (morale, contracts), sponsors and the
// off-season driver market. Every decision goes through the same functions the AI uses.
import { state, playerTeam, careerCtx, touchWorld, driverById, teamById, ROUNDS } from '../store.js';
import { esc, attrBar, money, teamDot } from '../components.js';
import { teamState, teamDrivers } from '../../career/world.js';
import { ROLES, ROLE_KEYS, staffEffects } from '../../career/staff.js';
import { SPONSOR_TIERS, cap } from '../../career/finance.js';
import { driverRating, salaryDemand, acceptChance, attractiveness } from '../../career/market.js';
import {
  hireStaff, offerContract, releaseDriver, acceptSponsor, expiringDrivers, freeAgents,
} from '../../career/manager.js';
import { defaultRegulations } from '../../sim/regulations.js';

const ui = { tab: 'drivers', years: 2, premium: 1, role: 'td', msg: null };
const TABS = [['drivers', 'Drivers'], ['staff', 'Staff'], ['money', 'Finances'], ['partners', 'Sponsors']];

const pct = (p) => `${Math.round(p * 100)}%`;
const moodClass = (m) => (m >= 65 ? 'good' : m >= 45 ? 'warn' : 'bad');
const moodWord = (m) => (m >= 75 ? 'Delighted' : m >= 62 ? 'Happy' : m >= 50 ? 'Content' : m >= 38 ? 'Frustrated' : 'Unhappy');

export function render() {
  const t = playerTeam();
  const c = state.career;
  const ts = teamState(c.world, t.id);
  const msg = ui.msg;
  ui.msg = null;
  const body = { drivers: driversView, staff: staffView, money: moneyView, partners: sponsorsView }[ui.tab](ts);
  return `<div class="stack">
    <div><div class="eyebrow">Team · ${c.phase === 'offseason' ? `Off-season before season ${c.season + 1}` : `Season ${c.season}`}</div><h1>${esc(t.name)}</h1></div>
    <div class="grid stats section">
      <div class="stat c-money"><span class="v">${money(ts.cash)}</span><span class="k">Cash</span></div>
      <div class="stat c-reputation"><span class="v">${Math.round(ts.reputation)}</span><span class="k">Reputation</span></div>
      <div class="stat c-target"><span class="v">P${ts.expectation}</span><span class="k">Board target</span></div>
      <div class="stat c-drivers"><span class="v">${Math.round(attractiveness(ts))}</span><span class="k">Appeal to recruits</span></div>
    </div>
    <div class="seg" role="tablist">${TABS.map(([id, l]) => `<button data-act="tab" data-arg="${id}" aria-pressed="${ui.tab === id}">${l}</button>`).join('')}</div>
    ${msg ? `<div class="notice ${msg.bad ? 'bad' : ''}" role="status">${esc(msg.text)}</div>` : ''}
    ${body}
  </div>`;
}

// ------------------------------------------------------------------ Drivers
function offerButtons(d, ts, own) {
  const demand = salaryDemand(d, ts);
  return `<div class="row" style="gap:6px;flex-wrap:wrap">${[0.9, 1, 1.25].map((m) => {
    const salary = Math.round(demand * m * 10) / 10;
    const p = acceptChance(d, ts, { salary, years: ui.years });
    return `<button class="btn small ${m === 1 ? 'primary' : 'ghost'}" data-act="offer" data-driver="${d.id}" data-arg="${salary}">${money(salary)}/yr · ${pct(p)}</button>`;
  }).join('')}${own && state.career.phase === 'offseason' ? `<button class="btn small ghost" data-act="release" data-driver="${d.id}">Release</button>` : ''}</div>`;
}

function yearsPicker() {
  return `<div class="row" style="gap:8px"><span class="muted" style="font-size:13px">Contract length</span><div class="seg">${[1, 2, 3].map((y) => `<button data-act="years" data-arg="${y}" aria-pressed="${ui.years === y}">${y} yr${y > 1 ? 's' : ''}</button>`).join('')}</div></div>`;
}

function driversView(ts) {
  const c = state.career;
  const mine = teamDrivers(c.world, ts.id);
  const off = c.phase === 'offseason';
  const market = off ? [...expiringDrivers(c.world).filter((d) => d.teamId !== ts.id), ...freeAgents(c.world)]
    .sort((a, b) => driverRating(b) - driverRating(a)) : [];
  return `
  ${off ? '<div class="notice">Off-season: expiring drivers can be re-signed, and drivers out of contract anywhere can be approached. Unfilled seats are filled automatically when the season starts.</div>' : ''}
  ${yearsPicker()}
  <div class="grid two">${mine.map((d) => {
    const expiring = d.contract && d.contract.years <= (off ? 0 : 1);
    return `<section class="section stack driver-panel" style="gap:10px;--team:${esc(ts.color)}">
      <div class="row between"><h2 style="margin:0">${esc(d.name)}</h2><span class="badge">${esc(d.nationality)} · ${d.age}</span></div>
      <div class="kv">
        <span>Morale</span><span class="mood ${moodClass(d.morale)}">${moodWord(d.morale)} (${Math.round(d.morale)})</span>
        <span>Confidence</span><span>${d.confidence}</span>
        <span>Contract</span><span>${d.contract ? `${money(d.contract.salary)}/yr · ${d.contract.years <= 0 ? 'expired' : `${d.contract.years} yr${d.contract.years > 1 ? 's' : ''} left`}` : '—'}</span>
        <span>Overall rating</span><span>${driverRating(d).toFixed(1)}</span>
      </div>
      ${attrBar('Race pace', d.pace)}${attrBar('Qualifying', d.quali)}${attrBar('Overtaking', d.overtaking)}${attrBar('Defending', d.defending)}
      <details><summary>More attributes</summary><div class="stack" style="gap:10px;padding-top:8px">
        ${attrBar('Consistency', d.consistency)}${attrBar('Tyre management', d.tyreMgmt)}${attrBar('Wet weather', d.wet)}
        ${attrBar('Race awareness', d.awareness)}${attrBar('Aggression', d.aggression, { min: 30 })}
        ${attrBar('Experience', d.experience, { min: 0 })}${attrBar('Potential', d.potential)}
      </div></details>
      ${expiring ? `<div><div class="muted" style="font-size:13px;margin-bottom:6px">${off ? 'Contract expired: re-sign or let go.' : 'Final year of contract: extend now?'} Market rate ${money(salaryDemand(d, ts))}.</div>${offerButtons(d, ts, true)}</div>`
    : off ? `<div>${offerButtons(d, ts, true)}</div>` : ''}
    </section>`;
  }).join('')}</div>
  <p class="muted" style="font-size:12px;margin:0">Morale moves with results against what the car should achieve, the teammate battle and team orders. Confidence follows morale and is worth up to ±0.1 s per lap. Unhappy drivers are likelier to ignore team orders and to leave.</p>
  ${off ? `<section class="section"><h3>Driver market</h3>
    ${market.length ? `<div class="stack">${market.map((d) => `<div class="proj">
      <div class="row between"><b>${esc(d.name)} <span class="muted" style="font-weight:400">${esc(d.nationality)} · ${d.age}</span></b><span class="badge">${driverRating(d).toFixed(1)}</span></div>
      <span class="muted" style="font-size:12px">${d.teamId ? `Out of contract at ${esc(teamById(d.teamId)?.name ?? d.teamId)}` : d.junior && d.age <= 23 ? 'Junior' : 'Free agent'} · pace ${d.pace} · quali ${d.quali} · potential ${d.potential} · asks ${money(salaryDemand(d, ts))}</span>
      ${mine.filter((x) => !(x.contract?.years <= 0)).length >= 2 ? '<span class="muted" style="font-size:12px">Both seats filled. Release a driver to make an offer.</span>' : offerButtons(d, ts, false)}
    </div>`).join('')}</div>` : '<p class="muted">Nobody is available.</p>'}
  </section>` : ''}`;
}

// ------------------------------------------------------------------ Staff
function staffView(ts) {
  const c = state.career;
  const fx = staffEffects(ts);
  const pool = (c.world.offseason?.staffPool ?? c.world.staffPool).filter((s) => s.role === ui.role).sort((a, b) => b.rating - a.rating);
  const season = c.phase === 'offseason' ? c.season + 1 : c.season;
  const effects = {
    td: `Development gains ×${fx.devQuality.toFixed(2)} · uncertainty ×${fx.devSpread.toFixed(2)}`,
    cd: `Project time ×${fx.duration.toFixed(2)} · cost ×${fx.cost.toFixed(2)} · trade-offs ×${fx.tradeOff.toFixed(2)}`,
    re: `Practice learning ×${fx.learn.toFixed(2)} · set-up deficit ×${fx.setup.toFixed(2)}`,
    sd: `Strategy competence ${Math.round(fx.competence)}`,
  };
  return `<section class="section stack">
    ${ROLE_KEYS.map((r) => {
      const s = ts.staff[r];
      return `<div class="proj role-${r}"><div class="row between"><b class="role-t">${esc(ROLES[r].label)}</b><span class="badge ${s.rating >= 85 ? 'good' : s.rating >= 70 ? '' : 'warn'}">${s.rating}</span></div>
        <div class="row between" style="font-size:14px"><span>${esc(s.name)} <span class="muted">${esc(s.nationality)} · ${s.age}</span></span><span class="muted">${money(s.salary)}/yr · ${s.years > 0 ? `${s.years} yr${s.years > 1 ? 's' : ''}` : 'renewing'}</span></div>
        <span class="muted" style="font-size:12px">${effects[r]}</span></div>`;
    }).join('')}
  </section>
  <section class="section stack">
    <h3 style="margin:0">Staff market</h3>
    <div class="seg">${ROLE_KEYS.map((r) => `<button class="role-${r}" data-act="role" data-arg="${r}" aria-pressed="${ui.role === r}">${ROLES[r].short}</button>`).join('')}</div>
    <div class="row" style="gap:8px"><span class="muted" style="font-size:13px">Offer</span><div class="seg">${[[1, 'Asking salary'], [1.3, '+30%']].map(([v, l]) => `<button data-act="premium" data-arg="${v}" aria-pressed="${ui.premium === v}">${l}</button>`).join('')}</div></div>
    ${pool.length ? pool.map((s) => {
      const cur = ts.staff[s.role];
      const salary = Math.round(s.salary * ui.premium * 10) / 10;
      return `<div class="proj"><div class="row between"><b>${esc(s.name)} <span class="muted" style="font-weight:400">${esc(s.nationality)} · ${s.age}</span></b><span class="badge ${s.rating > cur.rating ? 'good' : ''}">${s.rating} (${s.rating - cur.rating >= 0 ? '+' : ''}${s.rating - cur.rating})</span></div>
        <div class="row between"><span class="muted" style="font-size:12px">${money(salary)}/yr${c.phase === 'season' ? ' · replacing mid-season costs half a year of the current salary' : ''}</span>
        <button class="btn small" data-act="hire" data-arg="${s.id}">Hire · ${pct(probStaff(s, ts, season))}</button></div></div>`;
    }).join('') : '<p class="muted" style="margin:0">Nobody available for this role right now. A new crop arrives each off-season.</p>'}
  </section>`;
}

function probStaff(s, ts, season) {
  // Same model as staffAccepts, shown as a probability.
  const x = (attractiveness(ts) - s.rating + 16) / 9 + (ui.premium - 1) * 6;
  return 1 / (1 + Math.exp(-x));
}

// ------------------------------------------------------------------ Finances
function moneyView(ts) {
  const L = ts.ledger;
  const capM = cap(defaultRegulations());
  const inc = Object.values(L.income).reduce((a, b) => a + b, 0);
  const out = Object.values(L.spend).reduce((a, b) => a + b, 0);
  const hist = ts.history.slice(-6).reverse();
  return `<section class="section stack">
    <h3 style="margin:0">${state.career.phase === 'offseason' ? 'Last season' : 'This season so far'}</h3>
    <div class="grid two">
      <div class="kv money-in"><span><b>Income</b></span><span><b>${money(inc)}</b></span>
        <span>Prize money</span><span>${money(L.income.prize)}</span><span>Sponsors</span><span>${money(L.income.sponsors)}</span>
        <span>Sponsor bonuses</span><span>${money(L.income.bonus)}</span><span>Owner</span><span>${money(L.income.owner)}</span></div>
      <div class="kv money-out"><span><b>Spending</b></span><span><b>${money(out)}</b></span>
        <span>Development (cap)</span><span>${money(L.spend.dev)}</span><span>Race operations (cap)</span><span>${money(L.spend.ops)}</span>
        <span>Staff (cap)</span><span>${money(L.spend.staff)}</span><span>Driver salaries</span><span>${money(L.spend.drivers)}</span>
        <span>Facilities (capital)</span><span>${money(L.spend.capex)}</span><span>Settlements & fines</span><span>${money(L.spend.severance + L.spend.fines)}</span></div>
    </div>
    <div class="kv"><span>Cost cap used</span><span>${money(L.capSpend)} of ${money(capM)}</span><span>Cash</span><span>${money(ts.cash)}</span></div>
  </section>
  ${hist.length ? `<section class="section"><h3>History</h3><div class="tablewrap"><table class="table"><thead><tr><th>Season</th><th class="r">Pos</th><th class="r">Pts</th><th class="r">Income</th><th class="r">Cap used</th><th class="r">Cash</th></tr></thead><tbody>
    ${hist.map((h) => `<tr><td>${h.season}</td><td class="r">P${h.pos}</td><td class="r">${h.points}</td><td class="r">${money(Object.values(h.income).reduce((a, b) => a + b, 0))}</td><td class="r">${money(h.capSpend)}</td><td class="r">${money(h.cash)}</td></tr>`).join('')}
  </tbody></table></div></section>` : ''}
  <p class="muted" style="font-size:12px;margin:0">Prize money is paid at the start of each season for the previous constructors' position. Owners top up a lean budget and take money out of a team hoarding cash.</p>`;
}

// ------------------------------------------------------------------ Sponsors
function sponsorsView(ts) {
  const offers = state.career.world.offseason?.sponsorOffers[ts.id] ?? [];
  return `<section class="section stack">
    <h3 style="margin:0">Partners</h3>
    ${ts.sponsors.length ? ts.sponsors.map((s) => `<div class="proj sp-${s.tier}"><div class="row between"><b>${esc(s.name)}</b><span class="badge sp-badge">${esc(SPONSOR_TIERS[s.tier].label)}</span></div>
      <div class="kv"><span>Value</span><span>${money(s.value)}/yr</span><span>Target</span><span>P${s.target} or better (bonus ${money(s.bonus)})</span>
      <span>Contract</span><span>${s.years} yr${s.years === 1 ? '' : 's'}</span><span>Satisfaction</span><span class="${s.satisfaction >= 65 ? 'good-t' : s.satisfaction >= 45 ? 'warn-t' : 'bad-t'}"><b>${Math.round(s.satisfaction)}</b></span></div></div>`).join('')
    : '<p class="muted" style="margin:0">No partners.</p>'}
  </section>
  ${offers.length ? `<section class="section stack"><h3 style="margin:0">Offers for next season</h3>
    <p class="muted" style="font-size:13px;margin:0">One partner per slot. Ambitious targets pay more but risk the bonus and the relationship.</p>
    ${offers.map((o) => `<div class="proj sp-${o.tier}"><div class="row between"><b>${esc(o.name)}${o.renewal ? ' <span class="badge good">Renewal</span>' : ''}</b><span class="badge sp-badge">${esc(SPONSOR_TIERS[o.tier].label)}</span></div>
      <div class="row between"><span class="muted" style="font-size:13px">${money(o.value)}/yr · ${o.years} yr${o.years === 1 ? '' : 's'} · target P${o.target} (bonus ${money(o.bonus)})</span>
      <button class="btn small primary" data-act="sponsor" data-arg="${o.id}">Sign</button></div></div>`).join('')}
  </section>` : state.career.phase === 'offseason' ? '' : '<p class="muted" style="font-size:12px">New partnership offers arrive in the off-season, when contracts end.</p>'}`;
}

// ------------------------------------------------------------------ Actions
const flash = (text, bad = false) => { ui.msg = { text, bad }; };
const seasonNow = () => (state.career.phase === 'offseason' ? state.career.season + 1 : state.career.season);

export const actions = {
  tab: (el) => { ui.tab = el.dataset.arg; },
  years: (el) => { ui.years = Number(el.dataset.arg); },
  role: (el) => { ui.role = el.dataset.arg; },
  premium: (el) => { ui.premium = Number(el.dataset.arg); },
  offer: (el) => {
    const d = driverById(el.dataset.driver);
    const r = offerContract(state.career.world, state.career.playerTeamId, d.id, { salary: Number(el.dataset.arg), years: ui.years }, { season: seasonNow() });
    flash(r.ok ? `${d.name} signs: ${money(Number(el.dataset.arg))}/yr for ${ui.years} year${ui.years > 1 ? 's' : ''}.` : r.reason, !r.ok);
    touchWorld();
  },
  release: (el) => {
    const d = driverById(el.dataset.driver);
    if (!confirm(`Release ${d.name}? You pay half of the remaining contract.`)) return false;
    const r = releaseDriver(state.career.world, state.career.playerTeamId, d.id, { season: seasonNow() });
    flash(r.ok ? `${d.name} released.` : r.reason, !r.ok);
    touchWorld();
  },
  hire: (el) => {
    const ctx = careerCtx();
    const r = hireStaff(state.career.world, state.career.playerTeamId, el.dataset.arg, { ...ctx, season: seasonNow(), rounds: ROUNDS, premium: ui.premium, attempt: 0 });
    flash(r.ok ? 'Appointment confirmed.' : r.reason, !r.ok);
    touchWorld();
  },
  sponsor: (el) => {
    const r = acceptSponsor(state.career.world, state.career.playerTeamId, el.dataset.arg);
    flash(r.ok ? 'Partnership signed.' : r.reason, !r.ok);
    touchWorld();
  },
};
