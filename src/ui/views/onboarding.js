import { TEAMS } from '../../data/teams.js';
import { DRIVERS } from '../../data/drivers.js';
import { driverRating } from '../../career/market.js';
import { APP_VERSION } from '../../version.js';
import { sponsorChoices, SPONSOR_TIERS, DEAL_STYLES } from '../../career/finance.js';
import { state, startCareer, loadSlot, firstFreeSlot, deleteSlot } from '../store.js';
import { esc, teamDot } from '../components.js';
import { render as renderApp } from '../app.js';

const COLORS = ['#FF1F3D', '#2F6BFF', '#00C2A8', '#E8A317', '#9B5CFF', '#36B24A', '#FF7A1A', '#E6E6E6', '#5AA9E6', '#C21E56'];
const ui = { option: 'choose', teamId: 'VAL', name: 'Apex Racing', short: 'APX', color: '#FF1F3D', creating: false, step: 'team', spSeed: 0, sp: {} };

const OPTIONS = {
  new: { title: 'Create a new team', blurb: 'Your name, your colours. You take over the smallest operation on the grid and build from nothing.' },
  choose: { title: 'Choose a team', blurb: 'Pick any of the ten teams, from title favourites to backmarkers. The bigger the team, the more the board expects.' },
};

const TIER = {
  contender: ['Contender', 'Titles expected'],
  established: ['Established', 'Podiums expected'],
  midfield: ['Midfield', 'Points expected'],
  struggling: ['Struggling', 'Low expectations'],
};
const CAR_KEYS = ['downforce', 'aero', 'topSpeed', 'power', 'mechGrip', 'braking', 'tyreMgmt', 'reliability', 'cooling'];
const carRating = (t) => Math.round(CAR_KEYS.reduce((a, k) => a + t.car[k], 0) / CAR_KEYS.length);
const ord = (n) => `${n}${['th', 'st', 'nd', 'rd'][(n % 100 >= 11 && n % 100 <= 13) ? 0 : n % 10 < 4 ? n % 10 : 0]}`;
const rbar = (label, v, lo = 50) => `<span class="tr-stat c-${label.toLowerCase()}"><span class="k">${label}</span><span class="v">${v}</span><span class="bar"><i style="width:${Math.max(4, Math.min(100, ((v - lo) / (100 - lo)) * 100))}%"></i></span></span>`;

function teamCard(t) {
  const drivers = DRIVERS.filter((d) => d.teamId === t.id);
  const [tier, expect] = TIER[t.tier] ?? [t.tier, ''];
  const drv = Math.round(drivers.reduce((a, d) => a + driverRating(d), 0) / Math.max(1, drivers.length));
  return `<button class="choice team-pick" style="--team:${esc(t.color)}" data-act="team" data-arg="${t.id}" aria-pressed="${ui.teamId === t.id}">
    <span class="row between" style="gap:8px"><span class="t">${teamDot(t)}${esc(t.name)}</span><span class="badge tier-${t.tier}">${tier}</span></span>
    <span class="d">${esc(t.philosophy)} · ${expect}</span>
    <span class="tr-grid">${rbar('Car', carRating(t))}${rbar('Drivers', drv)}${rbar('Facilities', t.facilities)}${rbar('Reputation', t.reputation)}</span>
    <span class="tr-foot"><span><b class="money-t">$${t.budget}M</b> budget · car ranked ${ord(t.expectation)}</span><span class="muted">${drivers.map((d) => esc(d.name)).join(' · ')}</span></span>
  </button>`;
}

const slotName = (id) => id.replace('slot', 'Slot ');

function slotPicker() {
  const used = state.slots.filter((s) => !s.empty);
  if (!used.length || ui.creating) return '';
  return `<h3>Your careers</h3>
    <p class="muted" style="margin:-6px 0 0;font-size:13px">Three save slots. Careers save automatically after every action.</p>
    <div class="choices">${state.slots.map((s) => s.empty
    ? `<button class="choice slot-empty" data-act="create" data-arg="${s.id}">
        <span class="row between"><span class="t">Empty slot</span><span class="badge">${slotName(s.id)}</span></span>
        <span class="d">+ Start a new career here</span></button>`
    : `<div class="slot-card">
        <button class="choice" data-act="load" data-arg="${s.id}">
          <span class="row between"><span class="t">${esc(s.team)}</span><span class="badge">${slotName(s.id)}</span></span>
          <span class="d">Season ${s.season} · Round ${s.round} · ${s.races} race${s.races === 1 ? '' : 's'} run${s.titles ? ` · ${s.titles} title${s.titles > 1 ? 's' : ''}` : ''}${s.updated ? ` · saved ${new Date(s.updated).toLocaleDateString()}` : ''}</span>
          <span class="slot-go">Continue ›</span></button>
        <button class="btn small ghost slot-del" data-act="delSlot" data-arg="${s.id}" aria-label="Delete ${slotName(s.id)}">Delete</button>
      </div>`).join('')}</div>
    ${firstFreeSlot() ? '' : '<p class="muted" style="font-size:13px">All three slots are in use. Delete one to start another career.</p>'}`;
}

// ------------------------------------------------------------------ sponsor step
const NEW_TEAM_REP = 40;
function startingTeam() {
  const t = TEAMS.find((x) => x.id === (ui.option === 'new' ? 'TID' : ui.teamId));
  return ui.option === 'new' ? { ...t, name: ui.name, color: ui.color, reputation: NEW_TEAM_REP } : t;
}
const offersFor = (t) => sponsorChoices(ui.spSeed, t.reputation, t.expectation);
const STYLE = Object.fromEntries(DEAL_STYLES.map((x) => [x.key, x]));
const chosen = (offers) => Object.keys(SPONSOR_TIERS).map((tier) => offers[tier][ui.sp[tier] ?? 1]);

function sponsorStep() {
  const t = startingTeam();
  const offers = offersFor(t);
  const picks = chosen(offers);
  const total = picks.reduce((a, o) => a + o.value, 0);
  const bonus = picks.reduce((a, o) => a + o.bonus, 0);
  const tierBlock = (tier) => `<section class="section stack sp-tier sp-${tier}">
      <h3 style="margin:0">${esc(SPONSOR_TIERS[tier].label)}</h3>
      <div class="choices cols">${offers[tier].map((o, i) => {
    const st = STYLE[o.style];
    return `<button class="choice sp-pick style-${o.style}" data-act="pickSp" data-arg="${tier}:${i}" aria-pressed="${(ui.sp[tier] ?? 1) === i}">
          <span class="row between" style="gap:8px"><span class="t">${esc(o.name)}</span><span class="badge style-badge">${esc(st.label)}</span></span>
          <span class="sp-money"><b>$${o.value.toFixed(1)}M</b><span class="muted">/yr</span></span>
          <span class="sp-terms"><span><span class="k">Contract</span><b>${o.years} season${o.years > 1 ? 's' : ''}</b></span><span><span class="k">Target</span><b>P${o.target} or better</b></span><span><span class="k">Bonus</span><b>$${o.bonus.toFixed(1)}M</b></span></span>
          <span class="d">${esc(st.blurb)}</span>
        </button>`;
  }).join('')}</div></section>`;
  return `<div class="stack" style="max-width:760px;margin:0 auto">
    <button class="btn small ghost" data-act="backToTeam" style="align-self:flex-start">‹ Team</button>
    <div><div class="eyebrow">New career · ${esc(t.name)}</div><h1 class="grad">Sign your partners</h1>
      <p class="muted" style="margin:6px 0 0">Pick one sponsor for each slot. Your car is expected to finish around <b style="color:var(--text)">P${t.expectation}</b>: targets are set against that.</p></div>
    <div class="notice sp-how">Longer deals pay less but give you security. Short, ambitious deals pay more and add a bonus if you hit the target, but miss it and the sponsor gets unhappy. A slot reopens in the off-season when its contract ends.</div>
    ${Object.keys(SPONSOR_TIERS).map(tierBlock).join('')}
    <div class="start-bar"><div class="sp-sum"><span>Partners pay <b class="money-t">$${total.toFixed(1)}M</b> a season</span><span class="muted">+ up to $${bonus.toFixed(1)}M in bonuses</span></div>
      <button class="btn primary block" data-act="start">Start career with ${esc(t.name)}</button></div>
    <p class="muted version">Slipstream v${APP_VERSION}</p>
  </div>`;
}

export function render() {
  if (ui.step === 'sponsors' && (ui.creating || !state.slots.some((x) => !x.empty))) return sponsorStep();
  const picker = slotPicker();
  if (picker) {
    return `<div class="stack" style="max-width:760px;margin:0 auto">
      <div class="hero"><div class="eyebrow">Team principal</div><h1 class="grad">Welcome back.</h1>
        <p class="tag">The paddock kept racing while you were away.</p></div>${picker}<p class="muted version">Slipstream v${APP_VERSION}</p></div>`;
  }
  const teamList = ui.option === 'new' ? '' : `
    <h3>Choose your team</h3>
    <p class="muted" style="margin:-6px 0 0;font-size:13px">Ratings out of 100, strongest car first.</p>
    <div class="choices cols">${[...TEAMS].sort((x, y) => x.expectation - y.expectation).map(teamCard).join('')}</div>`;
  const identity = ui.option !== 'new' ? '' : `
    <h3>Team identity</h3>
    <div class="grid two">
      <label class="stack" style="gap:6px"><span class="muted" style="font-size:13px">Team name</span><input type="text" id="tname" maxlength="28" value="${esc(ui.name)}"></label>
      <label class="stack" style="gap:6px"><span class="muted" style="font-size:13px">Short code</span><input type="text" id="tshort" maxlength="3" value="${esc(ui.short)}"></label>
    </div>
    <div class="stack" style="gap:8px"><span class="muted" style="font-size:13px">Colour</span>
      <div class="swatches">${COLORS.map((c) => `<button data-act="color" data-arg="${c}" aria-label="Colour ${c}" aria-pressed="${ui.color === c}" style="background:${c}"></button>`).join('')}</div></div>`;
  const target = ui.slot && state.slots.find((x) => x.id === ui.slot)?.empty ? ui.slot : firstFreeSlot() ?? 'slot1';
  const anyUsed = state.slots.some((x) => !x.empty);
  return `<div class="stack" style="max-width:760px;margin:0 auto">
    ${anyUsed ? '<button class="btn small ghost" data-act="backToSlots" style="align-self:flex-start">‹ Your careers</button>' : ''}
    <div class="hero"><div class="eyebrow">Team principal · new career in ${slotName(target)}</div><h1 class="grad">Every decision. Every tenth. Every race.</h1>
      <p class="tag">Build a legacy in a world that races on without you.</p></div>
    <h3>How do you want to start?</h3>
    <div class="choices">${Object.entries(OPTIONS).map(([k, o]) => `
      <button class="choice" data-act="option" data-arg="${k}" aria-pressed="${ui.option === k}">
        <span class="t">${esc(o.title)}</span><span class="d">${esc(o.blurb)}</span></button>`).join('')}</div>
    ${teamList}${identity}
    <div class="start-bar"><button class="btn primary block" data-act="toSponsors">Next: choose sponsors${ui.option === 'new' ? '' : ` for ${esc(TEAMS.find((t) => t.id === ui.teamId)?.name ?? '')}`} ›</button></div>
    <p class="muted version">Slipstream v${APP_VERSION}</p>
  </div>`;
}

function readIdentity() {
  const n = document.getElementById('tname');
  const s = document.getElementById('tshort');
  if (n) ui.name = n.value.trim() || ui.name;
  if (s) ui.short = (s.value.trim() || ui.short).toUpperCase().slice(0, 3);
}

export const actions = {
  option: (el) => { readIdentity(); ui.option = el.dataset.arg; },
  team: (el) => { ui.teamId = el.dataset.arg; },
  color: (el) => { readIdentity(); ui.color = el.dataset.arg; },
  create: (el) => { ui.creating = true; ui.slot = el.dataset.arg ?? null; window.scrollTo(0, 0); },
  backToSlots: () => { ui.creating = false; ui.step = 'team'; window.scrollTo(0, 0); },
  toSponsors: () => {
    readIdentity();
    ui.spSeed = (Date.now() ^ Math.floor(Math.random() * 1e9)) | 0;
    ui.sp = {};
    ui.step = 'sponsors';
    window.scrollTo(0, 0);
  },
  backToTeam: () => { ui.step = 'team'; window.scrollTo(0, 0); },
  pickSp: (el) => { const [tier, i] = el.dataset.arg.split(':'); ui.sp[tier] = Number(i); },
  delSlot: (el) => {
    const id = el.dataset.arg;
    const s = state.slots.find((x) => x.id === id);
    if (!confirm(`Delete ${slotName(id)} (${s?.team ?? 'career'}, season ${s?.season ?? ''})? This cannot be undone.`)) return false;
    deleteSlot(id).then(() => renderApp());
    return false;
  },
  load: (el) => {
    loadSlot(el.dataset.arg).then(() => { location.hash = '#/home'; renderApp(); });
    return false;
  },
  start: () => {
    readIdentity();
    const identity = ui.option === 'new'
      ? { name: ui.name, short: ui.short, color: ui.color, philosophy: 'New entrant', reputation: NEW_TEAM_REP }
      : null;
    const slot = ui.slot && state.slots.find((x) => x.id === ui.slot)?.empty ? ui.slot : firstFreeSlot();
    if (!slot) { alert('All three save slots are in use. Delete one first.'); return false; }
    const sponsors = ui.step === 'sponsors' ? chosen(offersFor(startingTeam())) : null;
    startCareer({ option: ui.option, teamId: ui.option === 'new' ? 'TID' : ui.teamId, identity, slot, sponsors }).then(() => {
      ui.slot = null;
      ui.creating = false;
      ui.step = 'team';
      location.hash = '#/home';
      renderApp();
    });
    return false;
  },
};
