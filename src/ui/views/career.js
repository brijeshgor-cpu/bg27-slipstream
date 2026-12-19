import { state, standings, teamById, driverById, getWorld, resetCareer } from '../store.js';
import { esc, teamDot } from '../components.js';
import { applyTheme, render as renderApp } from '../app.js';

export function render() {
  const st = standings();
  const me = state.career.playerTeamId;
  const results = state.career.results.filter((r) => r.season === state.career.season);
  const circuits = getWorld().circuits;
  return `<div class="stack">
    <div><div class="eyebrow">Career</div><h1>Season ${st.season}</h1></div>
    <div class="grid two">
      <section class="section"><h3>Drivers</h3><table class="table"><tbody>${st.drivers.map((d, i) => `<tr class="${d.teamId === me ? 'me' : ''}">
        <td style="width:30px"><span class="pos">${i + 1}</span></td><td class="name">${teamDot(teamById(d.teamId))}${esc(driverById(d.id).name)}</td><td class="r num">${d.pts}</td></tr>`).join('')}</tbody></table></section>
      <section class="section"><h3>Constructors</h3><table class="table"><tbody>${st.teams.map((t, i) => `<tr class="${t.id === me ? 'me' : ''}">
        <td style="width:30px"><span class="pos">${i + 1}</span></td><td class="name">${teamDot(teamById(t.id))}${esc(teamById(t.id).name)}</td><td class="r num">${t.pts}</td></tr>`).join('')}</tbody></table></section>
    </div>
    <section class="section"><h3>Results</h3>${results.length ? `<table class="table"><thead><tr><th>Rd</th><th>Grand Prix</th><th>Winner</th><th class="r">Your cars</th></tr></thead><tbody>
      ${results.map((r) => `<tr><td>${r.round}</td><td>${esc(circuits.find((c) => c.id === r.circuitId).name)}</td><td>${esc(driverById(r.rows[0].id).name)}</td>
        <td class="r">${r.rows.filter((x) => x.teamId === me).map((x) => (x.pos ? `P${x.pos}` : 'DNF')).join(' · ')}</td></tr>`).join('')}</tbody></table>` : '<p class="muted" style="margin:0">No races yet this season.</p>'}</section>
    <section class="section"><h3>Settings</h3>
      <div class="row between"><span>Appearance</span><div class="seg">${[['dark', 'Dark'], ['light', 'Light'], ['system', 'Auto']].map(([v, l]) => `<button data-act="theme" data-arg="${v}" aria-pressed="${state.settings.theme === v}">${l}</button>`).join('')}</div></div>
      <label class="toggle"><span>Pause on key race moments</span><input type="checkbox" data-change="autoPause" ${state.settings.autoPause ? 'checked' : ''}></label>
      <label class="toggle"><span>Engineers make race calls automatically</span><input type="checkbox" data-change="autoEngineer" ${state.settings.autoEngineer ? 'checked' : ''}></label>
      <hr class="divider"><button class="btn ghost" data-act="reset">Abandon career and start again</button>
      <p class="muted" style="font-size:13px;margin:10px 0 0">Multiple save slots, export and import arrive in Phase 3. Your career autosaves on this device.</p>
    </section>
  </div>`;
}
export const actions = {
  theme: (el) => { state.settings.theme = el.dataset.arg; applyTheme(); },
  autoPause: (el) => { state.settings.autoPause = el.checked; },
  autoEngineer: (el) => { state.settings.autoEngineer = el.checked; },
  reset: () => { if (confirm('Abandon this career? This cannot be undone.')) { resetCareer(); location.hash = '#/home'; renderApp(); } return false; },
};
