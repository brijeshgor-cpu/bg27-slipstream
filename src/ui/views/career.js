// Career: standings, calendar, statistics & records, save slots and settings.
// Everything here is derived from the stored result records (see src/career/stats.js).
import {
  state, standings, teamById, driverById, getWorld, calendar,
  loadSlot, deleteSlot, exportSlot, importIntoSlot, closeCareer, refreshSlots,
} from '../store.js';
import { esc, teamDot } from '../components.js';
import { applyTheme, render as renderApp, renderMain } from '../app.js';
import { normaliseRecord } from '../../career/season.js';
import { careerStats, records } from '../../career/stats.js';
import { legacyScore } from '../../career/principal.js';
import { resetCoach } from '../coach.js';
import { APP_VERSION, updatedLabel } from '../../version.js';

const ui = { tab: 'standings', season: null, scope: 'season', by: 'driver', message: null };
/** Open a tab from elsewhere (the game menu). */
export function openTab(tab) { ui.tab = tab; ui.message = null; }

const TABS = [['standings', 'Standings'], ['calendar', 'Calendar'], ['stats', 'Stats'], ['history', 'History'], ['saves', 'Saves']];

const circuitName = (id) => getWorld().circuits.find((c) => c.id === id)?.name ?? id;
const dName = (id) => driverById(id)?.name ?? id;
const tName = (id) => teamById(id)?.name ?? id;

export function render() {
  const c = state.career;
  if (ui.season == null || ui.season > c.season) ui.season = c.season;
  const msg = ui.message;
  ui.message = null; // shown once
  const body = { standings: standingsView, calendar: calendarView, stats: statsView, history: historyView, saves: savesView }[ui.tab]();
  return `<div class="stack">
    <div><div class="eyebrow">Career · ${esc(teamById(c.playerTeamId).name)}</div><h1>Season ${c.season}</h1></div>
    <div class="seg" role="tablist">${TABS.map(([id, l]) => `<button data-act="tab" data-arg="${id}" aria-pressed="${ui.tab === id}">${l}</button>`).join('')}</div>
    ${msg ? `<div class="notice ${msg.bad ? 'bad' : ''}" role="status">${esc(msg.text)}</div>` : ''}
    ${body}
  </div>`;
}

function seasonPicker() {
  const n = state.career.season;
  if (n === 1) return '';
  return `<label class="row" style="gap:8px"><span class="muted" style="font-size:13px">Season</span><select data-change="season" aria-label="Season">${Array.from({ length: n }, (_, i) => n - i).map((s) => `<option value="${s}" ${ui.season === s ? 'selected' : ''}>Season ${s}${s === n ? ' (current)' : ''}</option>`).join('')}</select></label>`;
}

// ------------------------------------------------------------------ Standings
function standingsView() {
  const st = standings(ui.season);
  const me = state.career.playerTeamId;
  const champ = state.career.champions.find((x) => x.season === ui.season);
  return `${seasonPicker()}
    ${champ ? `<div class="notice">Champions: <b>${esc(dName(champ.driver))}</b> (${champ.driverPts} pts, by ${champ.margin}) · <b>${esc(tName(champ.team))}</b> (${champ.teamPts} pts)</div>` : ''}
    <div class="grid two">
      <section class="section"><h3>Drivers</h3><table class="table"><thead><tr><th></th><th>Driver</th><th class="r">Wins</th><th class="r">Pts</th></tr></thead><tbody>${st.drivers.map((d, i) => `<tr class="${d.teamId === me ? 'me' : ''}">
        <td style="width:30px"><span class="pos${i < 3 ? ` p${i + 1}` : ''}">${i + 1}</span></td><td class="name">${teamDot(teamById(d.teamId))}${esc(dName(d.id))}</td><td class="r muted">${d.wins || ''}</td><td class="r num">${d.pts}</td></tr>`).join('')}</tbody></table></section>
      <section class="section"><h3>Constructors</h3><table class="table"><thead><tr><th></th><th>Team</th><th class="r">Wins</th><th class="r">Pts</th></tr></thead><tbody>${st.teams.map((t, i) => `<tr class="${t.id === me ? 'me' : ''}">
        <td style="width:30px"><span class="pos${i < 3 ? ` p${i + 1}` : ''}">${i + 1}</span></td><td class="name">${teamDot(teamById(t.id))}${esc(tName(t.id))}</td><td class="r muted">${t.wins || ''}</td><td class="r num">${t.pts}</td></tr>`).join('')}</tbody></table>
        <p class="muted" style="font-size:12px;margin:8px 0 0">Ties are split on countback: most Grand Prix wins, then second places, and so on.</p></section>
    </div>`;
}

// ------------------------------------------------------------------ Calendar
function calendarView() {
  const c = state.career;
  const me = c.playerTeamId;
  const results = c.results.map(normaliseRecord).filter((r) => r.season === ui.season);
  const current = ui.season === c.season;
  if (c.archive?.some((a) => a.season === ui.season)) {
    return `${seasonPicker()}<div class="notice">Race-by-race details are kept for the last few seasons only. Season ${ui.season} is archived: standings, statistics and records still include it.</div>`;
  }
  return `${seasonPicker()}
  <section class="section"><div class="tablewrap"><table class="table"><thead><tr><th>Rd</th><th>Grand Prix</th><th>Winner</th><th class="r">Your cars</th></tr></thead><tbody>
    ${calendar().map((circ, i) => {
      const r = results.find((x) => x.round === i + 1);
      const isNext = current && c.round === i + 1;
      const sprint = (r?.format ?? (circ.sprint ? 'sprint' : 'standard')) === 'sprint';
      return `<tr class="${isNext ? 'next-row' : ''}"><td>${i + 1}</td>
        <td class="name">${esc(circ.name)}${sprint ? ' <span class="badge red">Sprint</span>' : ''}${isNext ? ' <span class="badge next-badge">Next</span>' : ''}</td>
        <td>${r ? `${teamDot(teamById(r.race[0].teamId))}${esc(dName(r.race[0].id))}` : '<span class="muted">—</span>'}</td>
        <td class="r">${r ? r.race.filter((x) => x.teamId === me).map((x) => (x.pos ? `P${x.pos}` : 'DNF')).join(' · ') : ''}</td></tr>`;
    }).join('')}
  </tbody></table></div></section>`;
}

// ------------------------------------------------------------------ History
function historyView() {
  const c = state.career;
  const w = c.world;
  const p = w.principal;
  const era = w.era;
  const legends = [...(w.retired ?? [])].filter((x) => x.lastTeam || x.peak >= 88).sort((a, b) => b.peak - a.peak).slice(0, 10);
  const titlesBy = c.champions.reduce((m, x) => ({ ...m, [x.driver]: (m[x.driver] ?? 0) + 1 }), {});
  return `<div class="grid two">
    <section class="section stack"><h3 style="margin:0">Your career as principal</h3>
      ${p ? (() => { const L = legacyScore(p); return `<div class="row between proj legacy-card"><span><span class="muted" style="font-size:12px;text-transform:uppercase;letter-spacing:.06em">Legacy</span><br><b style="font-size:22px">${L.score}</b> · ${esc(L.tier)}</span>
        <span class="muted" style="font-size:12px;text-align:right">Beating targets ${L.parts.overachievement >= 0 ? '+' : ''}${L.parts.overachievement}<br>Titles +${L.parts.constructors + L.parts.drivers} · Seasons +${L.parts.seasons}${L.parts.scandals ? `<br>Scandals ${L.parts.scandals}` : ''}</span></div>`; })() : ''}
      ${p ? `<div class="grid stats">
        <div class="stat c-car"><span class="v">${p.seasons}</span><span class="k">Seasons</span></div>
        <div class="stat c-money"><span class="v">${p.titles}</span><span class="k">Drivers' titles</span></div>
        <div class="stat c-reputation"><span class="v">${Math.round(p.reputation)}</span><span class="k">Reputation</span></div>
        <div class="stat c-drivers"><span class="v">${Math.round(p.confidence)}</span><span class="k">Board confidence</span></div>
      </div>
      ${p.history.length ? `<div class="tablewrap"><table class="table"><thead><tr><th>Season</th><th>Team</th><th class="r">Target</th><th class="r">Result</th><th class="r">Conf.</th></tr></thead><tbody>
        ${[...p.history].reverse().slice(0, 30).map((x) => `<tr><td>${x.season}</td><td class="name">${teamDot(teamById(x.teamId))}${esc(tName(x.teamId))}</td><td class="r">P${x.target}</td>
          <td class="r ${x.pos <= x.target ? 'good' : ''}">P${x.pos}</td><td class="r num">${x.confidence}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted" style="margin:0">Your record appears here after your first season.</p>'}` : ''}
    </section>
    ${(w.dilemmaLog ?? []).length ? `<section class="section stack"><h3 style="margin:0">Breaking points</h3>
      ${[...w.dilemmaLog].reverse().slice(0, 8).map((x) => `<div class="row between" style="font-size:14px"><span>S${x.season} R${x.round} · ${esc(x.title ?? x.type)}</span><span class="muted">${esc(x.label ?? 'open')}${x.fallback ? ' (no decision)' : ''}</span></div>`).join('')}
    </section>` : ''}
    <section class="section stack"><h3 style="margin:0">Regulation eras</h3>
      <p class="muted" style="margin:0">Era ${era?.n ?? 1} began in season ${era?.since ?? 1}. ${era ? (era.next === c.season + 1 ? `<b>New regulations arrive next season</b>: research is open in the Factory.` : `The next change is expected for season ${era.next}.`) : ''}</p>
      ${era?.history.length ? `<table class="table"><thead><tr><th>Era</th><th>Seasons</th><th>Constructors' champions</th></tr></thead><tbody>
        ${[...era.history].reverse().map((e) => {
          const champs = c.champions.filter((x) => x.season >= e.from && x.season <= e.to).map((x) => x.team);
          const count = champs.reduce((m, t) => ({ ...m, [t]: (m[t] ?? 0) + 1 }), {});
          return `<tr><td>${e.n}</td><td>${e.from}–${e.to}</td><td class="name">${Object.entries(count).map(([t, n]) => `${teamDot(teamById(t))}${esc(tName(t))}${n > 1 ? ` ×${n}` : ''}`).join(' ') || '—'}</td></tr>`;
        }).join('')}</tbody></table>` : ''}
      <h3 style="margin:8px 0 0">Retired greats</h3>
      ${legends.length ? `<table class="table"><thead><tr><th>Driver</th><th class="r">Peak</th><th class="r">Titles</th><th class="r">Retired</th></tr></thead><tbody>
        ${legends.map((x) => `<tr><td class="name">${esc(x.name)} <span class="muted">${esc(x.nationality ?? '')}</span></td><td class="r num">${Math.round(x.peak)}</td><td class="r">${titlesBy[x.id] ?? 0}</td><td class="r muted">S${x.season}, age ${x.age}</td></tr>`).join('')}</tbody></table>`
    : '<p class="muted" style="margin:0">Drivers retire in their thirties; their careers are remembered here.</p>'}
    </section>
  </div>`;
}

// ------------------------------------------------------------------ Stats & records
function statsView() {
  const c = state.career;
  const season = ui.scope === 'season' ? ui.season : null;
  const rows = careerStats(c.results, { by: ui.by, season, champions: c.champions, archive: c.archive })
    .sort((a, b) => b.points - a.points || b.wins - a.wins);
  const me = c.playerTeamId;
  const name = (id) => (ui.by === 'driver' ? dName(id) : tName(id));
  const teamOf = (id) => (ui.by === 'driver' ? driverById(id)?.teamId : id);
  const rec = records(c.results, c.champions, c.archive);
  const recList = (title, arr, fmt = (v) => v) => `<div class="rec rec-${title.toLowerCase().replace(/[^a-z]+/g, '-')}"><div class="rec-h">${title}</div>
    ${arr.length ? arr.map((x, i) => `<div class="row between" style="font-size:14px"><span><b class="pos${i < 3 ? ` p${i + 1}` : ''}">${i + 1}.</b> ${esc(x.name ?? x.id)}</span><span class="num">${fmt(x.value)}</span></div>`).join('') : '<div class="muted">—</div>'}</div>`;
  return `<div class="row">
      <div class="seg"><button data-act="scope" data-arg="season" aria-pressed="${ui.scope === 'season'}">Season ${ui.season}</button><button data-act="scope" data-arg="all" aria-pressed="${ui.scope === 'all'}">All-time</button></div>
      <div class="seg"><button data-act="by" data-arg="driver" aria-pressed="${ui.by === 'driver'}">Drivers</button><button data-act="by" data-arg="team" aria-pressed="${ui.by === 'team'}">Teams</button></div>
    </div>
    ${ui.scope === 'season' ? seasonPicker() : ''}
    <section class="section"><div class="tablewrap"><table class="table"><thead><tr><th>${ui.by === 'driver' ? 'Driver' : 'Team'}</th><th class="r">Starts</th><th class="r">Wins</th><th class="r">Pod</th><th class="r">Poles</th><th class="r">FL</th><th class="r">DNF</th><th class="r">Avg</th><th class="r">Pts</th></tr></thead><tbody>
      ${rows.length ? rows.map((s) => `<tr class="${teamOf(s.id) === me ? 'me' : ''}"><td class="name">${teamDot(teamById(teamOf(s.id)))}${esc(name(s.id))}${s.titles ? ` <span class="badge tier-contender">${s.titles}× champion</span>` : ''}</td>
        <td class="r">${s.starts}</td><td class="r">${s.wins}</td><td class="r">${s.podiums}</td><td class="r">${s.poles}</td><td class="r">${s.fastestLaps}</td><td class="r">${s.dnfs}</td>
        <td class="r">${s.avgFinish == null ? '—' : s.avgFinish.toFixed(1)}</td><td class="r num">${s.points}</td></tr>`).join('') : '<tr><td colspan="9" class="muted">No races yet.</td></tr>'}
    </tbody></table></div></section>
    <div class="grid two">
      <section class="section stack"><h3>All-time records · drivers</h3>
        ${recList('Titles', rec.drivers.titles.map((x) => ({ ...x, name: dName(x.id) })))}
        ${recList('Wins', rec.drivers.wins.map((x) => ({ ...x, name: dName(x.id) })))}
        ${recList('Poles', rec.drivers.poles.map((x) => ({ ...x, name: dName(x.id) })))}
        ${recList('Points', rec.drivers.points.map((x) => ({ ...x, name: dName(x.id) })))}
      </section>
      <section class="section stack"><h3>Hall of champions</h3>
        ${c.champions.length ? `<table class="table"><thead><tr><th>Season</th><th>Driver</th><th>Constructor</th></tr></thead><tbody>${c.champions.map((x) => `<tr class="${x.team === me ? 'me' : ''}"><td>${x.season}</td>
          <td class="name">${esc(dName(x.driver))} <span class="muted">${x.driverPts}</span></td><td class="name">${teamDot(teamById(x.team))}${esc(tName(x.team))}</td></tr>`).join('')}</tbody></table>`
    : '<p class="muted" style="margin:0">Champions are crowned after the final round of each season.</p>'}
        ${recList('Constructor titles', rec.teams.titles.map((x) => ({ ...x, name: tName(x.id) })))}
        ${recList('Constructor wins', rec.teams.wins.map((x) => ({ ...x, name: tName(x.id) })))}
      </section>
    </div>`;
}

// ------------------------------------------------------------------ Saves & settings
function savesView() {
  const active = state.settings.slot;
  return `<section class="section stack">
    <h3>Save slots</h3>
    <p class="muted" style="margin:0;font-size:13px">Your career autosaves on this device after every decision, including mid-race. Export a slot to keep a backup or move it to another device.</p>
    ${state.slots.map((s) => `<div class="slot ${s.id === active ? 'active' : ''}">
      <div class="row between"><b>${esc(s.id.replace('slot', 'Slot '))}${s.id === active ? ' · playing' : ''}</b>
        <span class="muted" style="font-size:13px">${s.empty ? 'Empty' : `${esc(s.team)} · S${s.season} R${s.round}`}</span></div>
      <div class="row" style="gap:6px;flex-wrap:wrap">
        ${!s.empty && s.id !== active ? `<button class="btn small" data-act="load" data-arg="${s.id}">Load</button>` : ''}
        ${!s.empty ? `<button class="btn small ghost" data-act="export" data-arg="${s.id}">Export</button>` : ''}
        ${s.id !== active ? `<label class="btn small ghost">Import<input type="file" accept=".json,application/json" data-change="import" data-arg="${s.id}" hidden></label>` : ''}
        ${!s.empty ? `<button class="btn small ghost" data-act="del" data-arg="${s.id}">Delete</button>` : ''}
      </div></div>`).join('')}
    <button class="btn ghost block" data-act="newCareer">Back to career select</button>
  </section>
  <section class="section"><h3>Settings</h3>
    <div class="row between"><span>Appearance</span><div class="seg">${[['dark', 'Dark'], ['light', 'Light'], ['system', 'Auto']].map(([v, l]) => `<button data-act="theme" data-arg="${v}" aria-pressed="${state.settings.theme === v}">${l}</button>`).join('')}</div></div>
    <label class="toggle"><span>Pause on key race moments</span><input type="checkbox" data-change="autoPause" ${state.settings.autoPause ? 'checked' : ''}></label>
    <label class="toggle"><span>Engineers make race calls automatically</span><input type="checkbox" data-change="autoEngineer" ${state.settings.autoEngineer ? 'checked' : ''}></label>
    <div class="row between"><span>Tips for new players<br><span class="muted" style="font-size:13px">Short explanations on the weekend screens</span></span><button class="btn small ghost" data-act="coachReset">${state.settings.coachOff || Object.keys(state.settings.coachSeen ?? {}).length ? 'Show tips again' : 'Tips are on'}</button></div>
    <div class="row between"><span>Version</span><span class="muted">v${APP_VERSION} · ${updatedLabel()}</span></div>
  </section>`;
}

function flash(text, bad = false) { ui.message = { text, bad }; renderMain(); }

function download(name, text) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}


export const actions = {
  tab: (el) => { ui.tab = el.dataset.arg; ui.message = null; },
  season: (el) => { ui.season = Number(el.value); },
  scope: (el) => { ui.scope = el.dataset.arg; },
  by: (el) => { ui.by = el.dataset.arg; },
  theme: (el) => { state.settings.theme = el.dataset.arg; applyTheme(); },
  autoPause: (el) => { state.settings.autoPause = el.checked; },
  coachReset: () => { resetCoach(); ui.message = { text: 'Tips will show again on the weekend screens.' }; },
  autoEngineer: (el) => { state.settings.autoEngineer = el.checked; },
  load: (el) => {
    loadSlot(el.dataset.arg).then(() => { ui.season = null; location.hash = '#/home'; renderApp(); });
    return false;
  },
  export: (el) => {
    exportSlot(el.dataset.arg).then((x) => { if (x) { download(x.name, x.text); flash(`Exported ${x.name}`); } });
    return false;
  },
  import: (el) => {
    const file = el.files?.[0];
    if (!file) return false;
    const slot = el.dataset.arg;
    const occupied = !state.slots.find((s) => s.id === slot)?.empty;
    if (occupied && !confirm(`Replace the career in ${slot.replace('slot', 'Slot ')}?`)) return false;
    file.text().then((text) => importIntoSlot(slot, text))
      .then((c) => flash(`Imported into ${slot.replace('slot', 'Slot ')}: season ${c.season}, round ${c.round}.`))
      .catch((e) => flash(`Import failed: ${e.message}`, true));
    return false;
  },
  del: (el) => {
    const id = el.dataset.arg;
    const playing = id === state.settings.slot;
    if (!confirm(`Delete ${id.replace('slot', 'Slot ')}${playing ? ' (the career you are playing)' : ''}? This cannot be undone.`)) return false;
    deleteSlot(id).then(() => { if (playing) { location.hash = '#/home'; renderApp(); } else flash('Slot deleted.'); });
    return false;
  },
  newCareer: () => {
    closeCareer().then(refreshSlots).then(() => { location.hash = '#/home'; renderApp(); });
    return false;
  },
};
