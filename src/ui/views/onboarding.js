import { TEAMS } from '../../data/teams.js';
import { DRIVERS } from '../../data/drivers.js';
import { driverRating } from '../../career/market.js';
import { APP_VERSION } from '../../version.js';
import { state, startCareer, loadSlot, firstFreeSlot } from '../store.js';
import { esc, teamDot } from '../components.js';
import { render as renderApp } from '../app.js';

const COLORS = ['#FF1F3D', '#2F6BFF', '#00C2A8', '#E8A317', '#9B5CFF', '#36B24A', '#FF7A1A', '#E6E6E6', '#5AA9E6', '#C21E56'];
const ui = { option: 'choose', teamId: 'VAL', name: 'Apex Racing', short: 'APX', color: '#FF1F3D', creating: false };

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
const rbar = (label, v, lo = 50) => `<span class="tr-stat"><span class="k">${label}</span><span class="v">${v}</span><span class="bar"><i style="width:${Math.max(4, Math.min(100, ((v - lo) / (100 - lo)) * 100))}%"></i></span></span>`;

function teamCard(t) {
  const drivers = DRIVERS.filter((d) => d.teamId === t.id);
  const [tier, expect] = TIER[t.tier] ?? [t.tier, ''];
  const drv = Math.round(drivers.reduce((a, d) => a + driverRating(d), 0) / Math.max(1, drivers.length));
  return `<button class="choice team-pick" data-act="team" data-arg="${t.id}" aria-pressed="${ui.teamId === t.id}">
    <span class="row between" style="gap:8px"><span class="t">${teamDot(t)}${esc(t.name)}</span><span class="badge">${tier}</span></span>
    <span class="d">${esc(t.philosophy)} · ${expect}</span>
    <span class="tr-grid">${rbar('Car', carRating(t))}${rbar('Drivers', drv)}${rbar('Facilities', t.facilities)}${rbar('Reputation', t.reputation)}</span>
    <span class="tr-foot"><span><b>$${t.budget}M</b> budget · car ranked ${ord(t.expectation)}</span><span class="muted">${drivers.map((d) => esc(d.name)).join(' · ')}</span></span>
  </button>`;
}

function slotPicker() {
  const used = state.slots.filter((s) => !s.empty);
  if (!used.length || ui.creating) return '';
  return `<h3>Continue a career</h3>
    <div class="choices">${used.map((s) => `<button class="choice" data-act="load" data-arg="${s.id}">
      <span class="row between"><span class="t">${esc(s.team)}</span><span class="badge">${esc(s.id.replace('slot', 'Slot '))}</span></span>
      <span class="d">Season ${s.season} · Round ${s.round} · ${s.races} race${s.races === 1 ? '' : 's'} run${s.titles ? ` · ${s.titles} title${s.titles > 1 ? 's' : ''}` : ''}${s.updated ? ` · saved ${new Date(s.updated).toLocaleDateString()}` : ''}</span></button>`).join('')}</div>
    ${firstFreeSlot() ? '<button class="btn ghost block" data-act="create">Start a new career</button>' : '<p class="muted" style="font-size:13px">All three save slots are in use. Delete one in Career → Saves to start another.</p>'}`;
}

export function render() {
  const picker = slotPicker();
  if (picker) {
    return `<div class="stack" style="max-width:760px;margin:0 auto">
      <div class="hero"><div class="eyebrow">Team principal</div><h1>Welcome back.</h1>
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
  return `<div class="stack" style="max-width:760px;margin:0 auto">
    <div class="hero"><div class="eyebrow">Team principal</div><h1>Every decision. Every tenth. Every race.</h1>
      <p class="tag">Build a legacy in a world that races on without you.</p></div>
    <h3>How do you want to start?</h3>
    <div class="choices">${Object.entries(OPTIONS).map(([k, o]) => `
      <button class="choice" data-act="option" data-arg="${k}" aria-pressed="${ui.option === k}">
        <span class="t">${esc(o.title)}</span><span class="d">${esc(o.blurb)}</span></button>`).join('')}</div>
    ${teamList}${identity}
    <button class="btn primary block" data-act="start">Start career${ui.option === 'new' ? '' : ` with ${esc(TEAMS.find((t) => t.id === ui.teamId)?.name ?? '')}`}</button>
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
  create: () => { ui.creating = true; },
  load: (el) => {
    loadSlot(el.dataset.arg).then(() => { location.hash = '#/home'; renderApp(); });
    return false;
  },
  start: () => {
    readIdentity();
    const identity = ui.option === 'new'
      ? { name: ui.name, short: ui.short, color: ui.color, philosophy: 'New entrant', reputation: 40 }
      : null;
    startCareer({ option: ui.option, teamId: ui.option === 'new' ? 'TID' : ui.teamId, identity }).then(() => {
      ui.creating = false;
      location.hash = '#/home';
      renderApp();
    });
    return false;
  },
};
